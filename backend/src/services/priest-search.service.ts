import crypto from 'node:crypto';
import { and, eq, ilike, or, gte, sql, inArray, SQL } from 'drizzle-orm';
import { db } from '@/db/index.js';
import { users, priestProfiles, priestServices, pujaCatalog, bookings } from '@/models/index.js';
import { PriestFilterParams } from '@/schemas/priest.schema.js';
import { availabilityService } from '@/services/availability.service.js';
import { generateQueryEmbedding, generateDocumentEmbedding } from '@/services/embedding.service.js';
import { searchSemanticServices } from '@/services/semantic-search.service.js';
import { rankPriests } from '@/services/priest-ranking.service.js';
import { queryUnderstandingService, SearchIntent, UnderstoodPreference } from '@/services/query-understanding.service.js';
import { geoService } from '@/services/geo.service.js';
import { resolveSearchLocation, ResolvedLocation } from '@/utils/location-resolver.js';
import { buildServiceEmbeddingText } from '@/utils/embedding-text.js';
import { getPagination } from '@/utils/pagination.js';
import { PriestViewModel, toPriestViewModel } from '@/views/priest.view.js';
import { logMemory } from '@/utils/memory-monitor.js';



function getConfiguredModelName(): string {
  if (process.env.EMBEDDING_PROVIDER === 'huggingface') {
    return process.env.HF_EMBEDDING_MODEL || 'intfloat/multilingual-e5-small';
  }
  return process.env.EMBEDDING_MODEL || 'intfloat/multilingual-e5-small';
}

/** Normalizes service names before exact comparison. */
function normalizeServiceName(value: string): string {
  return value
    .toLocaleLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Returns true when a priest offers the explicitly requested ceremony.
 * This is used as a relevance safeguard for semantic searches, not as a fuzzy match.
 */
function hasExactRequestedService(
  priest: PriestViewModel,
  intent: PriestFilterParams
): boolean {
  const activeServices = (priest.services || []).filter((service) => service.isActive);
  const requestedServiceName = intent.serviceName?.trim();

  return activeServices.some((service) => {
    const catalogMatches = Boolean(
      intent.catalogId && service.pujaCatalogId === intent.catalogId
    );
    const nameMatches = Boolean(
      requestedServiceName &&
      normalizeServiceName(service.serviceName) === normalizeServiceName(requestedServiceName)
    );

    return catalogMatches || nameMatches;
  });
}

/**
 * Minimum cosine similarity for semantic candidates. Tune this against real,
 * labelled search examples; 0.55 is a starting value, not a universal threshold.
 */
function getMinimumSemanticSimilarity(): number {
  const configured = Number(process.env.PRIEST_SEMANTIC_MIN_SIMILARITY ?? 0.55);
  if (!Number.isFinite(configured)) return 0.55;
  return Math.min(Math.max(configured, 0), 1);
}

export interface PriestSearchMeta {
  total: number;
  resultCount: number;
  searchIntent: SearchIntent;
  activeLocation: {
    area?: string | null;
    city?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
    validated: boolean;
  };
  locationSource: ResolvedLocation['source'];
  isLocationOverride: boolean;
  appliedFilters: {
    catalogId?: string;
    serviceName?: string;
    language?: string;
    maxPrice?: number;
    minExperience?: number;
    date?: string;
    pincode?: string;
    locality?: string;
    city?: string;
    semanticQuery?: string;
  };
  understoodPreferences: UnderstoodPreference[];
  resolvedLocation: ResolvedLocation;
  semanticQuery?: string;
  needsClarification: boolean;
  clarificationPrompt?: string;
  clarificationOptions?: Array<{ label: string; field: string; value: string }>;
  emptyResultInfo?: {
    reason: string;
    message: string;
    didFallbackToSavedAddress: false;
  };
}

export interface PriestSearchResult {
  priests: PriestViewModel[];
  meta: PriestSearchMeta;
}

/**
 * Generates and stores the 384-d semantic embedding for a priest_services row.
 * Non-fatal if the local embedding model is unavailable at write time.
 */
export async function syncServiceEmbedding(serviceId: string): Promise<void> {
  try {
    const [row] = await db
      .select({ service: priestServices, catalog: pujaCatalog })
      .from(priestServices)
      .leftJoin(pujaCatalog, eq(priestServices.pujaCatalogId, pujaCatalog.id))
      .where(eq(priestServices.id, serviceId))
      .limit(1);

    if (!row) return;
    const text = buildServiceEmbeddingText(row.service, row.catalog);
    if (!text) return;

    const modelName = getConfiguredModelName();
    const contentHash = crypto.createHash('sha256').update(text).digest('hex');
    if (
      row.service.embedding &&
      row.service.embeddingModel === modelName &&
      row.service.embeddingContentHash === contentHash
    ) {
      return;
    }

    const vector = await generateDocumentEmbedding(text);
    await db
      .update(priestServices)
      .set({
        embedding: vector,
        embeddingModel: modelName,
        embeddingContentHash: contentHash,
      })
      .where(eq(priestServices.id, serviceId));
  } catch (err) {
    console.warn(
      `[PriestSearchService] Non-fatal embedding sync skipped for service ${serviceId}:`,
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * [SERVICE] Priest Search Service
 * Single orchestration pipeline for structured filtering, multilingual query understanding,
 * location resolution, pgvector semantic retrieval, availability checking, and ranking.
 */
export class PriestSearchService {
  private async buildBaseConditions(
    intent: PriestFilterParams,
    resolvedLocation: ResolvedLocation
  ): Promise<{ baseConditions: SQL[]; filterConditions: SQL[] }> {
    const baseConditions: SQL[] = [];

    if (intent.status && intent.status !== 'ALL') {
      baseConditions.push(eq(priestProfiles.approvalStatus, intent.status));
    } else if (!intent.status) {
      baseConditions.push(eq(priestProfiles.approvalStatus, 'APPROVED'));
    }

    if (intent.accountStatus && intent.accountStatus !== 'ALL') {
      baseConditions.push(eq(users.accountStatus, intent.accountStatus));
    } else if (!intent.accountStatus) {
      baseConditions.push(eq(users.accountStatus, 'ACTIVE'));
    }

    // Location conditions (from explicit search or resolved saved address)
    const locationConditions: SQL[] = [];
    const activePin = intent.pincode || resolvedLocation.pincode || undefined;
    const activeLocality = intent.locality || intent.serviceArea || resolvedLocation.area || undefined;

    if (activePin && activePin.trim()) {
      const cleanPin = activePin.trim().replace(/\D/g, '');
      if (cleanPin.length === 6) {
        locationConditions.push(
          eq(priestProfiles.pincode, cleanPin),
          sql`REPLACE(COALESCE(${priestProfiles.pincode}, ''), ' ', '') = ${cleanPin}`,
          sql`${priestProfiles.serviceAreas}::text ILIKE ${'%' + cleanPin + '%'}`
        );

        try {
          const geoRes = await geoService.lookupPincode(cleanPin);
          if (geoRes?.locations?.length) {
            for (const loc of geoRes.locations) {
              if (loc.locality?.trim()) {
                locationConditions.push(
                  sql`${priestProfiles.serviceAreas}::text ILIKE ${'%' + loc.locality.trim() + '%'}`
                );
              }
            }
          }
        } catch {
          // Graceful fallback on postal lookup timeout
        }
      }
    }

    if (activeLocality && activeLocality.trim()) {
      const cleanLoc = activeLocality.trim();
      locationConditions.push(
        sql`${priestProfiles.serviceAreas}::text ILIKE ${'%' + cleanLoc + '%'}`,
        ilike(priestProfiles.city, `%${cleanLoc}%`)
      );
    }

    const filterConditions: SQL[] = [...baseConditions];

    if (locationConditions.length > 0) {
      filterConditions.push(or(...locationConditions)!);
    }

    const activeCity = intent.city || (resolvedLocation.source === 'explicit_search' ? resolvedLocation.city : undefined);
    if (activeCity && activeCity.trim()) {
      filterConditions.push(ilike(priestProfiles.city, `%${activeCity.trim()}%`));
    }

    // Language & minExperience are soft ranking preferences by default;
    // only exclude in SQL when caller explicitly marks them strict.
    const activeLang = intent.preferredLanguage || intent.language;
    if (intent.strictLanguage && activeLang && activeLang.trim() && activeLang.toLowerCase() !== 'all') {
      filterConditions.push(sql`${priestProfiles.languages}::text ILIKE ${'%' + activeLang.trim() + '%'}`);
    }

    if (intent.strictExperience && intent.minExperience !== undefined && Number(intent.minExperience) > 0) {
      filterConditions.push(gte(priestProfiles.experienceYears, Number(intent.minExperience)));
    }

    return { baseConditions, filterConditions };
  }

  private async fetchFormattedPriests(
    whereConditions: SQL[],
    includePrivate: boolean
  ): Promise<PriestViewModel[]> {
    const records = await db
      .select({
        id: priestProfiles.id,
        userId: users.id,
        fullName: users.name,
        displayName: users.name,
        phoneNumber: users.phoneNumber,
        email: users.email,
        approvalStatus: priestProfiles.approvalStatus,
        accountStatus: users.accountStatus,
        banReason: users.banReason,
        experienceYears: priestProfiles.experienceYears,
        bio: priestProfiles.bio,
        languages: priestProfiles.languages,
        serviceAreas: priestProfiles.serviceAreas,
        city: priestProfiles.city,
        state: priestProfiles.state,
        pincode: priestProfiles.pincode,
        profileImageUrl: sql<string | null>`NULLIF(${priestProfiles.profileImageUrl}, '')`,
        avatarUrl: sql<string | null>`COALESCE(NULLIF(${users.avatarUrl}, ''), NULLIF(${priestProfiles.profileImageUrl}, ''))`,
        rating: priestProfiles.rating,
        reviewCount: priestProfiles.reviewCount,
        completedPujas: sql<number>`COALESCE((
          SELECT COUNT(*)::int
          FROM ${bookings}
          WHERE ${bookings.priestId} = ${priestProfiles.id}
            AND ${bookings.status} = 'COMPLETED'
        ), 0)`.mapWith(Number),
        defaultStartTime: priestProfiles.defaultStartTime,
        defaultEndTime: priestProfiles.defaultEndTime,
        createdAt: priestProfiles.createdAt,
      })
      .from(priestProfiles)
      .innerJoin(users, eq(priestProfiles.userId, users.id))
      .where(and(...whereConditions));

    if (records.length === 0) return [];

    const profileIds = records.map((r) => r.id);
    const services = await db
      .select({
        id: priestServices.id,
        priestId: priestServices.priestId,
        serviceName: priestServices.serviceName,
        pujaCatalogId: priestServices.pujaCatalogId,
        category: priestServices.category,
        samagriList: priestServices.samagriList,
        price: priestServices.price,
        isCustom: priestServices.isCustom,
        isActive: priestServices.isActive,
        durationMinutes: pujaCatalog.durationMinutes,
        createdAt: priestServices.createdAt,
        updatedAt: priestServices.updatedAt,
      })
      .from(priestServices)
      .leftJoin(pujaCatalog, eq(priestServices.pujaCatalogId, pujaCatalog.id))
      .where(and(inArray(priestServices.priestId, profileIds), eq(priestServices.isActive, true)));

    const servicesByPriest = new Map<string, typeof services>();
    for (const s of services) {
      const list = servicesByPriest.get(s.priestId) || [];
      list.push(s);
      servicesByPriest.set(s.priestId, list);
    }

    return records.map((p) => {
      const vm = toPriestViewModel(p, servicesByPriest.get(p.id) || []);
      if (!includePrivate) {
        delete (vm as any).phoneNumber;
        delete (vm as any).email;
        delete (vm as any).banReason;
        delete (vm as any).rejectionReason;
      }
      return vm;
    });
  }

  async searchPriestsWithMeta(
    rawParams: PriestFilterParams & { page?: number; limit?: number; selectedAddressId?: string } = {},
    caller?: { userId?: string; isAdmin?: boolean }
  ): Promise<PriestSearchResult> {
    const { merged, searchIntent } = await queryUnderstandingService.resolveFilterParams(rawParams);

    const resolvedLocation = await resolveSearchLocation({
      explicitPincode: merged.pincode,
      explicitArea: merged.locality || merged.serviceArea,
      explicitCity: merged.city,
      selectedAddressId: rawParams.selectedAddressId,
      userId: caller?.userId,
    });

    const activeLocation = {
      area: resolvedLocation.area ?? null,
      city: resolvedLocation.city ?? null,
      district: resolvedLocation.district ?? null,
      state: resolvedLocation.state ?? null,
      pincode: resolvedLocation.pincode ?? null,
      validated: resolvedLocation.validated,
    };

    const appliedFilters = {
      catalogId: merged.catalogId,
      serviceName: merged.serviceName,
      language: merged.preferredLanguage || merged.language,
      maxPrice: merged.maxPrice,
      minExperience: merged.minExperience,
      date: merged.date,
      pincode: merged.pincode || resolvedLocation.pincode || undefined,
      locality: merged.locality || resolvedLocation.area || undefined,
      city: merged.city || resolvedLocation.city || undefined,
      semanticQuery: merged.semanticQuery,
    };

    if (searchIntent.needsClarification) {
      return {
        priests: [],
        meta: {
          total: 0,
          resultCount: 0,
          searchIntent,
          activeLocation,
          locationSource: resolvedLocation.source,
          isLocationOverride: resolvedLocation.isOverride,
          appliedFilters,
          understoodPreferences: searchIntent.understoodPreferences,
          resolvedLocation,
          semanticQuery: merged.semanticQuery,
          needsClarification: true,
          clarificationPrompt: searchIntent.clarificationPrompt,
          clarificationOptions: searchIntent.clarificationOptions,
          emptyResultInfo: {
            reason: 'clarification_needed',
            message: searchIntent.clarificationPrompt || 'Please clarify your search preferences.',
            didFallbackToSavedAddress: false,
          },
        },
      };
    }

    // Apply resolved saved-address location if no explicit location was supplied
    const effectiveIntent: PriestFilterParams = {
      ...merged,
      pincode: merged.pincode || resolvedLocation.pincode || undefined,
      locality: merged.locality || resolvedLocation.area || undefined,
    };

    const includePrivate = Boolean(caller?.isAdmin);
    const { filterConditions } = await this.buildBaseConditions(effectiveIntent, resolvedLocation);

    // SQL ceremony / keyword conditions
    const sqlConditions: SQL[] = [...filterConditions];

    if (effectiveIntent.catalogId?.trim()) {


      const catId = effectiveIntent.catalogId.trim();

      sqlConditions.push(
        sql`EXISTS (
      SELECT 1
      FROM ${priestServices}
      WHERE ${priestServices.priestId} = ${priestProfiles.id}
        AND ${priestServices.pujaCatalogId} = ${catId}::uuid
        AND ${priestServices.isActive} = true
    )`
      );
    }


    if (
      effectiveIntent.serviceName?.trim() &&
      !effectiveIntent.catalogId?.trim()
    ) {
      const sName = effectiveIntent.serviceName.trim();

      sqlConditions.push(
        sql`EXISTS (
      SELECT 1
      FROM ${priestServices}
      WHERE ${priestServices.priestId} = ${priestProfiles.id}
        AND LOWER(TRIM(${priestServices.serviceName})) = LOWER(TRIM(${sName}))
        AND ${priestServices.isActive} = true
    )`
      );
    }


    if (effectiveIntent.searchQuery?.trim()) {
      const rawTerm = effectiveIntent.searchQuery.trim();
      const term = `%${rawTerm}%`;
      sqlConditions.push(
        or(
          ilike(users.name, term),
          ilike(priestProfiles.bio, term),
          ilike(priestProfiles.city, term),
          sql`${priestProfiles.serviceAreas}::text ILIKE ${term}`,
          sql`EXISTS (
            SELECT 1 FROM ${priestServices}
            WHERE ${priestServices.priestId} = ${priestProfiles.id}
              AND (
                ${priestServices.serviceName} ILIKE ${term}
                OR ${rawTerm} ILIKE ('%' || ${priestServices.serviceName} || '%')
              )
              AND ${priestServices.isActive} = true
          )`
        )!
      );
    }

    // Run SQL candidate query and Semantic vector search in parallel.
    // If semantic search fails, retain the normal SQL results as a graceful fallback.
    const semanticText = effectiveIntent.semanticQuery?.trim();
    let semanticSearchFailed = false;
    const [sqlPriests, semanticMatches] = await Promise.all([
      this.fetchFormattedPriests(sqlConditions, includePrivate),
      semanticText
        ? (async () => {
          logMemory('semantic_search_before');
          try {
            const vec = await generateQueryEmbedding(semanticText);
            const matches = await searchSemanticServices(vec);
            logMemory('semantic_search_after', { matchCount: matches.length });
            return matches;
          } catch (err) {
            semanticSearchFailed = true;
            console.warn(
              '[PriestSearchService] Semantic search degraded to SQL:',
              err instanceof Error ? err.message : 'unavailable'
            );
            logMemory('semantic_search_degraded');
            return [];
          }
        })()
        : Promise.resolve([]),
    ]);

    const candidates = [...sqlPriests];

    // Attach semantic relevance to each priest returned by vector search.
    if (semanticMatches.length > 0) {
      const relevanceByPriest = new Map<
        string,
        { similarity: number; matchedServices: Set<string> }
      >();

      for (const match of semanticMatches) {
        const entry = relevanceByPriest.get(match.priestId) || {
          similarity: 0,
          matchedServices: new Set<string>(),
        };

        if (match.similarity > entry.similarity) {
          entry.similarity = match.similarity;
        }

        entry.matchedServices.add(match.serviceName);
        relevanceByPriest.set(match.priestId, entry);
      }

      const existingIds = new Set(candidates.map((priest) => priest.id));
      const missingPriestIds = Array.from(
        new Set(
          semanticMatches
            .map((match) => match.priestId)
            .filter((id) => !existingIds.has(id))
        )
      );

      if (missingPriestIds.length > 0) {
        // Keep the existing hydration conditions here; the broader D3 filter audit
        // is separate from this D1 semantic-ranking correction.
        const extraPriests = await this.fetchFormattedPriests(
          [...filterConditions, inArray(priestProfiles.id, missingPriestIds)],
          includePrivate
        );
        candidates.push(...extraPriests);
      }

      for (const priest of candidates) {
        const relevance = relevanceByPriest.get(priest.id);
        if (relevance) {
          priest.semanticRelevance = {
            similarity: Number(relevance.similarity.toFixed(3)),
            matchedServices: Array.from(relevance.matchedServices),
          };
        }
      }
    }

    // D1: For a successful semantic search, remove unrelated SQL-only candidates.
    // Exact ceremony matches are retained even when their vector score is low.
    // If semantic search itself failed, preserve SQL results as the fallback.
    if (semanticText && !semanticSearchFailed) {
      const minimumSimilarity = getMinimumSemanticSimilarity();
      const relevantCandidates = candidates.filter((priest) => {
        const exactServiceMatch = hasExactRequestedService(priest, effectiveIntent);
        const similarity = priest.semanticRelevance?.similarity ?? 0;
        return exactServiceMatch || similarity >= minimumSimilarity;
      });

      candidates.length = 0;
      candidates.push(...relevantCandidates);
    }

    // Availability filtering on requested date
    if (effectiveIntent.date) {
      const requestedDate = effectiveIntent.date;
      await Promise.all(
        candidates.map(async (priest) => {
          try {

            const matchingService = (priest.services || []).find((service) => {
              if (!service.isActive) return false;

              if (effectiveIntent.catalogId?.trim()) {
                return service.pujaCatalogId === effectiveIntent.catalogId;
              }

              if (effectiveIntent.serviceName?.trim()) {
                const target = normalizeServiceName(effectiveIntent.serviceName);

                // First check for an exact service-name match.
                if (normalizeServiceName(service.serviceName) === target) {
                  return true;
                }

                // Otherwise, check services identified by semantic search.
                const semanticServiceNames = new Set(
                  (priest.semanticRelevance?.matchedServices || []).map(
                    normalizeServiceName
                  )
                );

                return semanticServiceNames.has(
                  normalizeServiceName(service.serviceName)
                );
              }

              return false;
            });

            const duration = matchingService?.durationMinutes || 60;
            const slots = await availabilityService.getDaySlots(priest.id, requestedDate, duration);
            priest.isAvailableOnDate = slots.some((slot) => slot.status === 'AVAILABLE');
          } catch {
            priest.isAvailableOnDate = false;
          }
        })
      );
    }

    const ranked = rankPriests(candidates, effectiveIntent);
    const total = ranked.length;

    const paginated =
      rawParams.page || rawParams.limit
        ? (() => {
          const { limit, offset } = getPagination(rawParams);
          return ranked.slice(offset, offset + limit);
        })()
        : ranked;

    const emptyResultInfo =
      paginated.length === 0
        ? {
          reason:
            resolvedLocation.source === 'explicit_search'
              ? 'no_priests_in_explicit_location'
              : 'no_matching_priests',
          message:
            resolvedLocation.source === 'explicit_search'
              ? `No verified priests matched your criteria in ${activeLocation.pincode || activeLocation.area || activeLocation.city
              }. Saved home address was not used as a fallback.`
              : 'No verified priests matched your active filters.',
          didFallbackToSavedAddress: false as const,
        }
        : undefined;

    return {
      priests: paginated,
      meta: {
        total,
        resultCount: paginated.length,
        searchIntent,
        activeLocation,
        locationSource: resolvedLocation.source,
        isLocationOverride: resolvedLocation.isOverride,
        appliedFilters,
        understoodPreferences: searchIntent.understoodPreferences,
        resolvedLocation,
        semanticQuery: effectiveIntent.semanticQuery,
        needsClarification: false,
        emptyResultInfo,
      },
    };
  }

  async searchPriests(
    rawParams: PriestFilterParams & { page?: number; limit?: number; selectedAddressId?: string } = {},
    caller?: { userId?: string; isAdmin?: boolean }
  ): Promise<PriestViewModel[]> {
    const result = await this.searchPriestsWithMeta(rawParams, caller);
    return result.priests;
  }
}

export const priestSearchService = new PriestSearchService();

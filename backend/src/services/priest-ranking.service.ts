import { PriestFilterParams } from '../schemas/priest.schema.js';
import { ScoreBreakdownItem } from '../views/priest.view.js';

export interface RankablePriest {
  id: string;
  pincode?: string | null;
  city?: string;
  serviceAreas?: string[];
  languages?: string[];
  rating?: string | number | null;
  reviewCount?: number | null;
  experienceYears?: number | null;
  isAvailableOnDate?: boolean;
  semanticRelevance?: {
    similarity: number;
    matchedServices: string[];
  };
  services?: Array<{
    pujaCatalogId?: string | null;
    serviceName: string;
    price: number;
    isActive: boolean;
  }>;
}

export type RankedPriest<T extends RankablePriest> = T & {
  matchScore: number;
  scoreBreakdown: ScoreBreakdownItem[];
};

/**
 * The starting threshold for considering a semantic result relevant.
 * Keep this value aligned with PRIEST_SEMANTIC_MIN_SIMILARITY in
 * priest-search.service.ts.
 */
function getMinimumSemanticSimilarity(): number {
  const configured = Number(
    process.env.PRIEST_SEMANTIC_MIN_SIMILARITY ?? 0.55
  );

  if (!Number.isFinite(configured)) return 0.55;
  return Math.min(Math.max(configured, 0), 1);
}

/** Normalize service names for exact comparison. */
function normalizeServiceName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Returns true when the priest has the exact requested active service.
 * Catalog ID is preferred when it is available.
 */
function hasExactServiceMatch(
  priest: RankablePriest,
  preferences: PriestFilterParams
): boolean {
  const activeServices = (priest.services || []).filter(
    (service) => service.isActive
  );

  if (preferences.catalogId) {
    return activeServices.some(
      (service) => service.pujaCatalogId === preferences.catalogId
    );
  }

  if (preferences.serviceName?.trim()) {
    const target = normalizeServiceName(preferences.serviceName);

    return activeServices.some(
      (service) => normalizeServiceName(service.serviceName) === target
    );
  }

  return false;
}

/**
 * Checks whether a priest meets all mandatory eligibility requirements:
 * - Requested ceremony (structured match or relevant semantic match)
 * - Budget (maxPrice / minPrice)
 * - Requested date availability
 * - Minimum rating
 * - Optional strict language / strict experience
 */
export function checkPriestEligibility(
  priest: RankablePriest,
  preferences: PriestFilterParams = {}
): boolean {
  const activeServices = (priest.services || []).filter(
    (service) => service.isActive
  );

  // 1. Mandatory ceremony check.


  let matchingServices = activeServices;

  if (preferences.catalogId?.trim()) {
    // A catalog ID is authoritative. Do not fall back to a name match.
    matchingServices = activeServices.filter(
      (service) => service.pujaCatalogId === preferences.catalogId
    );

    if (matchingServices.length === 0) return false;
  } else if (preferences.serviceName?.trim()) {
    const target = normalizeServiceName(preferences.serviceName);

    // First try an exact normalized service-name match.
    matchingServices = activeServices.filter(
      (service) =>
        normalizeServiceName(service.serviceName) === target
    );

    // If there is no exact match, allow a semantic match only when
    // the semantic search actually returned this priest's service name.
    if (
      matchingServices.length === 0 &&
      preferences.semanticQuery?.trim()
    ) {
      const semanticServiceNames = new Set(
        (priest.semanticRelevance?.matchedServices || []).map(
          normalizeServiceName
        )
      );

      matchingServices = activeServices.filter(
        (service) =>
          semanticServiceNames.has(
            normalizeServiceName(service.serviceName)
          )
      );

      const similarity =
        priest.semanticRelevance?.similarity ?? 0;

      if (
        matchingServices.length === 0 ||
        similarity < getMinimumSemanticSimilarity()
      ) {
        return false;
      }
    } else if (matchingServices.length === 0) {
      return false;
    }
  }

  // 2. Mandatory budget checks.
  if (
    preferences.maxPrice !== undefined &&
    matchingServices.length > 0
  ) {
    const hasAffordableService = matchingServices.some(
      (service) => Number(service.price) <= Number(preferences.maxPrice)
    );
    if (!hasAffordableService) return false;
  }

  if (
    preferences.minPrice !== undefined &&
    matchingServices.length > 0
  ) {
    const hasMinimumPriceService = matchingServices.some(
      (service) => Number(service.price) >= Number(preferences.minPrice)
    );
    if (!hasMinimumPriceService) return false;
  }

  // 3. Minimum rating check.
  if (
    preferences.minRating !== undefined &&
    Number(preferences.minRating) > 0
  ) {
    const ratingValue = Number(priest.rating ?? 0);

    if (
      !Number.isFinite(ratingValue) ||
      ratingValue < Number(preferences.minRating)
    ) {
      return false;
    }
  }

  // 4. Mandatory date availability check.
  if (preferences.date && priest.isAvailableOnDate !== true) {
    return false;
  }

  // 5. Strict language check, only when explicitly requested.
  if (preferences.strictLanguage) {
    const languageQuery = (
      preferences.preferredLanguage ||
      preferences.language ||
      ''
    ).trim();

    if (languageQuery && languageQuery.toLowerCase() !== 'all') {
      const languages = Array.isArray(priest.languages)
        ? priest.languages
        : [];

      if (
        !languages.some(
          (language) =>
            language.toLowerCase() === languageQuery.toLowerCase()
        )
      ) {
        return false;
      }
    }
  }

  // 6. Strict experience check, only when explicitly requested.
  if (
    preferences.strictExperience &&
    preferences.minExperience !== undefined &&
    Number(preferences.minExperience) > 0
  ) {
    const experience = Number(priest.experienceYears ?? 0);

    if (
      !Number.isFinite(experience) ||
      experience < Number(preferences.minExperience)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Calculates a weighted preference score (0-100) and its explanation.
 *
 * Existing weights are retained:
 * Location 30%, Rating 25%, Language 20%, Experience 15%, Reviews 10%.
 *
 * Semantic relevance is shown separately in the breakdown. During semantic
 * searches it is used as a ranking priority in rankPriests(), rather than
 * being added to this weighted score and double-counting the same signal.
 */
export function calculatePriestScoreWithBreakdown(
  priest: RankablePriest,
  preferences: PriestFilterParams = {}
): { matchScore: number; scoreBreakdown: ScoreBreakdownItem[] } {
  // 1. Location score (30%).
  let locationScore = 0;
  let locationStatus: ScoreBreakdownItem['status'] = 'not_specified';
  let locationReason = 'No location preference specified';

  const areaQuery = (
    preferences.serviceArea ||
    preferences.locality ||
    preferences.city ||
    ''
  ).trim();

  const hasLocationPreference = Boolean(
    preferences.pincode || areaQuery
  );

  if (
    preferences.pincode &&
    priest.pincode === preferences.pincode
  ) {
    locationScore = 100;
    locationStatus = 'matched';
    locationReason = `Exact pincode match (${priest.pincode})`;
  } else if (
    areaQuery &&
    (
      (priest.city || '').toLowerCase().includes(areaQuery.toLowerCase()) ||
      (Array.isArray(priest.serviceAreas)
        ? priest.serviceAreas
        : []
      ).some((area) =>
        area.toLowerCase().includes(areaQuery.toLowerCase())
      )
    )
  ) {
    locationScore = 60;
    locationStatus = 'partial';
    locationReason = `Serves ${areaQuery}`;
  } else if (hasLocationPreference) {
    locationStatus = 'unmatched';
    locationReason = 'Outside requested area';
  }

  // 2. Rating score (25%).
  const rawRating = Number(priest.rating ?? 0);
  const safeRating = Number.isFinite(rawRating)
    ? Math.min(Math.max(rawRating, 0), 5)
    : 0;

  const ratingScore = Math.round((safeRating / 5) * 100);
  const ratingStatus: ScoreBreakdownItem['status'] =
    safeRating === 0
      ? 'unmatched'
      : safeRating >= 4
        ? 'matched'
        : 'partial';

  const ratingReason =
    safeRating > 0
      ? `${safeRating.toFixed(1)}★ average rating`
      : 'No ratings yet';

  // 3. Language score (20%).
  let languageScore = 0;
  let languageStatus: ScoreBreakdownItem['status'] = 'not_specified';

  const languageQuery = (
    preferences.preferredLanguage ||
    preferences.language ||
    ''
  ).trim();

  const languages = Array.isArray(priest.languages)
    ? priest.languages
    : [];

  const matchedLanguage = languageQuery
    ? languages.find(
      (language) =>
        language.toLowerCase() === languageQuery.toLowerCase()
    )
    : undefined;

  let languageReason = 'No language preference specified';

  if (matchedLanguage) {
    languageScore = 100;
    languageStatus = 'matched';
    languageReason = `Speaks ${matchedLanguage}`;
  } else if (languageQuery) {
    languageStatus = 'unmatched';
    languageReason = `Does not list ${languageQuery}`;
  }

  // 4. Experience score (15%, saturates at 20 years).
  const rawExperience = Number(priest.experienceYears ?? 0);
  const safeExperience = Number.isFinite(rawExperience)
    ? Math.max(rawExperience, 0)
    : 0;

  const experienceScore = Math.round(
    Math.min(safeExperience / 20, 1) * 100
  );

  const requestedMinimumExperience = Number(
    preferences.minExperience ?? 0
  );

  const experienceStatus: ScoreBreakdownItem['status'] =
    safeExperience === 0
      ? 'unmatched'
      : requestedMinimumExperience > 0
        ? safeExperience >= requestedMinimumExperience
          ? 'matched'
          : 'partial'
        : safeExperience >= 3
          ? 'matched'
          : 'partial';

  const experienceReason =
    safeExperience > 0
      ? `${safeExperience} years of experience`
      : 'Experience not listed';

  // 5. Reviews score (10%, log-scaled and saturated at 50 reviews).
  const rawReviews = Number(priest.reviewCount ?? 0);
  const safeReviews = Number.isFinite(rawReviews)
    ? Math.max(rawReviews, 0)
    : 0;

  const reviewScore = Math.round(
    Math.min(
      Math.log10(safeReviews + 1) / Math.log10(51),
      1
    ) * 100
  );

  const reviewStatus: ScoreBreakdownItem['status'] =
    safeReviews === 0
      ? 'unmatched'
      : safeReviews >= 10
        ? 'matched'
        : 'partial';

  const reviewReason =
    safeReviews > 0
      ? `${safeReviews} ${safeReviews === 1 ? 'review' : 'reviews'
      }`
      : 'No reviews yet';

  const exactRating = (safeRating / 5) * 100;
  const exactExperience = Math.min(safeExperience / 20, 1) * 100;
  const exactReviews = Math.min(
    Math.log10(safeReviews + 1) / Math.log10(51),
    1
  ) * 100;

  // D2: Only include location and language in the weighted average when
  // the user actually supplied those preferences. This prevents an absent
  // preference from contributing a zero and unfairly lowering the score.
  // The original weights are retained for every applicable factor, then
  // normalized by the sum of applicable weights so the final score stays 0-100.
  let weightedTotal = 0;
  let applicableWeight = 0;

  if (hasLocationPreference) {
    weightedTotal += locationScore * 0.30;
    applicableWeight += 0.30;
  }

  weightedTotal += exactRating * 0.25;
  applicableWeight += 0.25;

  if (languageQuery && languageQuery.toLowerCase() !== 'all') {
    weightedTotal += languageScore * 0.20;
    applicableWeight += 0.20;
  }

  weightedTotal += exactExperience * 0.15;
  applicableWeight += 0.15;

  weightedTotal += exactReviews * 0.10;
  applicableWeight += 0.10;

  const weighted =
    applicableWeight > 0 ? weightedTotal / applicableWeight : 0;

  const breakdown: ScoreBreakdownItem[] = [
    {
      key: 'location',
      label: 'Location',
      score: locationScore,
      status: locationStatus,
      reason: locationReason,
    },
    {
      key: 'rating',
      label: 'Rating',
      score: ratingScore,
      status: ratingStatus,
      reason: ratingReason,
    },
    {
      key: 'language',
      label: 'Language',
      score: languageScore,
      status: languageStatus,
      reason: languageReason,
    },
    {
      key: 'experience',
      label: 'Experience',
      score: experienceScore,
      status: experienceStatus,
      reason: experienceReason,
    },
    {
      key: 'reviews',
      label: 'Reviews',
      score: reviewScore,
      status: reviewStatus,
      reason: reviewReason,
    },
  ];

  // Display semantic relevance as a separate score in the breakdown.
  if (preferences.semanticQuery?.trim()) {
    const similarity = priest.semanticRelevance?.similarity ?? 0;
    const semanticScore = Math.round(
      Math.min(Math.max(similarity, 0), 1) * 100
    );

    const semanticStatus: ScoreBreakdownItem['status'] =
      semanticScore >= 70
        ? 'matched'
        : semanticScore >= 45
          ? 'partial'
          : 'unmatched';

    const matchedNames = priest.semanticRelevance
      ?.matchedServices?.slice(0, 2)
      .join(', ');

    breakdown.unshift({
      key: 'semantic',
      label: 'Ritual Match',
      score: semanticScore,
      status: semanticStatus,
      reason: matchedNames
        ? `Semantic match: ${matchedNames}`
        : 'No close semantic ritual match',
    });
  }

  return {
    matchScore: Math.round(weighted),
    scoreBreakdown: breakdown,
  };
}

/** Convenience wrapper returning only the 0-100 matchScore. */
export function calculatePriestScore(
  priest: RankablePriest,
  preferences: PriestFilterParams = {}
): number {
  return calculatePriestScoreWithBreakdown(
    priest,
    preferences
  ).matchScore;
}

/**
 * Filters eligible priests, calculates their weighted scores, and sorts them.
 *
 * For semantic searches the order is:
 * 1. Exact requested ceremony match.
 * 2. Higher semantic similarity.
 * 3. Higher weighted preference score.
 * 4. Higher rating, more reviews, then stable ID order.
 *
 * For ordinary structured searches the original weighted-score ordering
 * is retained.
 */
export function rankPriests<T extends RankablePriest>(
  priests: T[],
  preferences: PriestFilterParams = {}
): RankedPriest<T>[] {
  const isSemanticSearch = Boolean(
    preferences.semanticQuery?.trim()
  );

  return priests
    .filter((priest) =>
      checkPriestEligibility(priest, preferences)
    )
    .map((priest) => {
      const { matchScore, scoreBreakdown } =
        calculatePriestScoreWithBreakdown(
          priest,
          preferences
        );

      return {
        ...priest,
        matchScore,
        scoreBreakdown,
      };
    })
    .sort((a, b) => {
      if (isSemanticSearch) {
        const exactA = hasExactServiceMatch(a, preferences);
        const exactB = hasExactServiceMatch(b, preferences);

        if (exactA !== exactB) {
          return exactA ? -1 : 1;
        }

        const semanticA =
          a.semanticRelevance?.similarity ?? 0;
        const semanticB =
          b.semanticRelevance?.similarity ?? 0;

        const semanticDifference = semanticB - semanticA;

        if (Math.abs(semanticDifference) > 0.001) {
          return semanticDifference;
        }
      }

      if (b.matchScore !== a.matchScore) {
        return b.matchScore - a.matchScore;
      }

      const ratingDifference =
        (Number(b.rating ?? 0) || 0) -
        (Number(a.rating ?? 0) || 0);

      if (ratingDifference !== 0) {
        return ratingDifference;
      }

      const reviewDifference =
        (Number(b.reviewCount ?? 0) || 0) -
        (Number(a.reviewCount ?? 0) || 0);

      if (reviewDifference !== 0) {
        return reviewDifference;
      }

      return a.id.localeCompare(b.id);
    });
}

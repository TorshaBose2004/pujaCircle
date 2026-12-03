import { z } from 'zod';

/**
 * [SCHEMA] Priest Validation Schemas
 * Strict validation bounds for priest profiles, services, and availability exceptions.
 */
export const updatePriestProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100).optional(),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(100).optional(),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  experienceYears: z.coerce.number().int().min(0).max(80).optional(),
  bio: z.string().trim().max(1000).optional(),
  languages: z.array(z.string().trim().max(50)).optional(),
  serviceAreas: z.array(z.string().trim().max(100)).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be a 6-digit number').optional().or(z.literal('')),
  profileImageUrl: z.string().nullable().optional().or(z.literal('')),
  defaultStartTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, 'Time must be in HH:mm 24hr format').optional(),
  defaultEndTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, 'Time must be in HH:mm 24hr format').optional(),
});

export const createPriestServiceSchema = z.object({
  serviceName: z.string().trim().max(255).optional(),
  pujaCatalogId: z.string().uuid('Invalid catalog ID format').optional(),
  category: z.string().trim().max(100).default('General'),
  samagriList: z.array(z.string().trim().max(255)).default([]),
  price: z.coerce.number().int().positive('Price must be greater than zero'),
  isCustom: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const updatePriestServiceSchema = createPriestServiceSchema.partial();


export const priestFilterParamsSchema = z.object({
  pincode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be a 6-digit number').optional().or(z.literal('')),
  locality: z.string().optional(),
  city: z.string().optional(),
  catalogId: z.string().uuid('Invalid catalog ID format').optional().or(z.literal('')),
  serviceName: z.string().optional(),
  ritualSlug: z.string().optional(),
  language: z.string().optional(),
  searchQuery: z.string().optional(),
  date: z.string().optional(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'ALL']).optional(),
  accountStatus: z.enum(['ACTIVE', 'BANNED', 'ALL']).optional(),
  minPrice: z.coerce.number().optional(),
  maxPrice: z.coerce.number().optional(),
  minExperience: z.coerce.number().optional(),
  minRating: z.coerce.number().optional(),
});

export const updatePriestAvailabilityExceptionSchema = z.object({
  exceptionType: z.enum(['BLOCK', 'CUSTOM_HOURS']).optional(),
  startAt: z.string().optional(),
  endAt: z.string().optional(),
  reason: z.string().trim().max(255).optional(),
});

export const priestWorkingHoursSchema = z.object({
  defaultStartTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, 'Time must be in HH:mm 24hr format').optional(),
  defaultEndTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, 'Time must be in HH:mm 24hr format').optional(),
});

export type UpdatePriestProfileInput = z.infer<typeof updatePriestProfileSchema>;
export type CreatePriestServiceInput = z.infer<typeof createPriestServiceSchema>;
export type UpdatePriestServiceInput = z.infer<typeof updatePriestServiceSchema>;
export type PriestFilterParams = z.infer<typeof priestFilterParamsSchema>;
export type UpdatePriestAvailabilityExceptionInput = z.infer<typeof updatePriestAvailabilityExceptionSchema>;
export type PriestWorkingHoursInput = z.infer<typeof priestWorkingHoursSchema>;

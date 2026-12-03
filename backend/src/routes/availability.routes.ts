import { Router } from 'express';
import { availabilityController } from '@/controllers/availability.controller.js';
import { requireAuth } from '@/middlewares/auth.middleware.js';
import { requireApprovedPriest } from '@/middlewares/role.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import {
  markDayOffSchema,
  blockHoursSchema,
  calendarQuerySchema,
  slotsQuerySchema,
} from '@/schemas/availability.schema.js';

const router = Router();

/**
 * [ROUTES] Priest Availability & Calendar Endpoints
 */

// POST /day-off: Mark full day off
router.post(
  '/day-off',
  requireAuth,
  requireApprovedPriest,
  validate(markDayOffSchema),
  availabilityController.markFullDayOff
);

// POST /block-hours: Block specific hours
router.post(
  '/block-hours',
  requireAuth,
  requireApprovedPriest,
  validate(blockHoursSchema),
  availabilityController.blockHours
);

// GET /calendar: Get 3-month availability grid
router.get(
  '/calendar',
  validate(calendarQuerySchema, 'query'),
  availabilityController.getCalendar
);

// GET /slots: Get available slots for a priest on a date
router.get(
  '/slots',
  validate(slotsQuerySchema, 'query'),
  availabilityController.getSlots
);

export const availabilityRoutes = router;

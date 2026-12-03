import { Router } from 'express';
import { validate } from '@/middlewares/validate.middleware.js';
import { pincodeParamSchema } from '@/schemas/common.schema.js';
import { geoController } from '@/controllers/geo.controller.js';

const router = Router();

/**
 * [ROUTE] GET /api/v1/geo/pincode/:pincode
 * Real postal pincode directory lookup. Delegates to geoController.
 */
router.get('/pincode/:pincode', validate(pincodeParamSchema, 'params'), geoController.lookupPincode);

export const geoRoutes = router;

import { Request, Response, NextFunction } from 'express';
import { geoService } from '@/services/geo.service.js';
import { sendSuccess } from '@/views/response.view.js';

export class GeoController {
  // GET /api/v1/geo/pincode/:pincode
  async lookupPincode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await geoService.lookupPincode(req.params.pincode);
      sendSuccess(res, 'PIN code resolved successfully.', result);
    } catch (error) {
      next(error);
    }
  }
}

export const geoController = new GeoController();

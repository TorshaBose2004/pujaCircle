import { AxiosRequestConfig } from 'axios';
import { apiGet } from '@/api/client';
import { PincodeLookupResponse } from '@/types/address.types';
import { logAppError } from '@/lib/errorHandler';

export const geoApi = {
  lookupPincode: async (
    pincode: string,
    config?: AxiosRequestConfig
  ): Promise<PincodeLookupResponse> => {
    const cleanPin = (pincode || '').trim().replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      return { pincode: cleanPin, locations: [] };
    }

    try {
      const res = await apiGet<PincodeLookupResponse>(`/geo/pincode/${cleanPin}`, config);
      return res.data || { pincode: cleanPin, locations: [] };
    } catch (error: any) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') {
        throw error;
      }
      logAppError('geoApi.lookupPincode', error, { cleanPin });
      return { pincode: cleanPin, locations: [] };
    }
  },
};

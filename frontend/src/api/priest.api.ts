import {
  Priest,
  PriestFilterParams,
  Ritual,
  PriestService,
} from '@/types/priest.types';
import { PincodeLookupResponse } from '@/types/address.types';
import { apiClient } from '@/api/client';
import { catalogApi } from '@/api/catalog.api';
import { geoApi } from '@/api/geo.api';
import { userApi } from '@/api/user.api';
import { logAppError, getUserFriendlyErrorMessage } from '@/lib/errorHandler';
import { CalculatedSlot } from '@/lib/availabilityUtils';

// Frontend API service for Purohit profiles, rituals, services, and availability slots
export const priestApi = {
  // Public Approved Priests listing
  getPriests: async (
    params?: PriestFilterParams,
    options?: { signal?: AbortSignal }
  ): Promise<Priest[]> => {
    try {
      const res = await apiClient.get('/priests', { params, signal: options?.signal });
      return (res as any).data || res;
    } catch (error: any) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') {
        throw error;
      }
      logAppError('priestApi.getPriests', error, { params });
      return [];
    }
  },

  getPriestById: async (id: string): Promise<Priest | undefined> => {
    try {
      const res = await apiClient.get(`/priests/${id}`);
      return (res as any).data || res;
    } catch (error) {
      logAppError('priestApi.getPriestById', error, { id });
      return undefined;
    }
  },

  getMyPriestProfile: async (): Promise<Priest | undefined> => {
    try {
      const res = await apiClient.get('/priests/me/profile');
      return (res as any).data || res;
    } catch (error) {
      logAppError('priestApi.getMyPriestProfile', error);
      return undefined;
    }
  },

  updatePriestProfile: async (id: string, updates: Partial<Priest>) => {
    try {
      const endpoint = id ? `/priests/${id}` : '/priests/me/profile';
      const res = await apiClient.put(endpoint, updates);
      return res as any;
    } catch (error) {
      logAppError('priestApi.updatePriestProfile', error, { id });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to update priest profile. Please try again.'),
      };
    }
  },

  changePassword: async (data: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ success: boolean; message: string }> => {
    return userApi.changePassword(data);
  },

  // Services & Pricing Catalog
  getPriestServices: async (priestId?: string): Promise<PriestService[]> => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/services` : '/priests/me/services';
      const res = await apiClient.get(endpoint);
      return (res as any).data || res;
    } catch (error) {
      logAppError('priestApi.getPriestServices', error, { priestId });
      return [];
    }
  },

  getMyServices: async (): Promise<PriestService[]> => {
    return priestApi.getPriestServices();
  },

  createPriestService: async (
    priestId: string | undefined,
    data: { serviceName?: string; price: number; pujaCatalogId?: string }
  ) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/services` : '/priests/me/services';
      const res = await apiClient.post(endpoint, data);
      return res as any;
    } catch (error) {
      logAppError('priestApi.createPriestService', error, { priestId, data });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to create service. Please check the values and try again.'),
      };
    }
  },

  updatePriestService: async (
    serviceId: string,
    priestId: string | undefined,
    data: { serviceName?: string; price?: number; isActive?: boolean }
  ) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/services/${serviceId}` : `/priests/me/services/${serviceId}`;
      const res = await apiClient.put(endpoint, data);
      return res as any;
    } catch (error) {
      logAppError('priestApi.updatePriestService', error, { serviceId, priestId });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to update service.'),
      };
    }
  },

  deletePriestService: async (serviceId: string, priestId?: string) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/services/${serviceId}` : `/priests/me/services/${serviceId}`;
      const res = await apiClient.delete(endpoint);
      return res as any;
    } catch (error) {
      logAppError('priestApi.deletePriestService', error, { serviceId, priestId });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to remove service.'),
      };
    }
  },

  togglePriestService: async (serviceId: string, priestId?: string) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/services/${serviceId}/toggle` : `/priests/me/services/${serviceId}/toggle`;
      const res = await apiClient.patch(endpoint);
      return res as any;
    } catch (error) {
      logAppError('priestApi.togglePriestService', error, { serviceId, priestId });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to toggle service status.'),
      };
    }
  },

  // Date-Based Muhurat Availability Computations
  getAvailableSlotsForDate: async (priestId: string, date: string, durationMinutes: number = 120): Promise<CalculatedSlot[]> => {
    try {
      const res = await apiClient.get('/availability/slots', {
        params: { priestId, date, duration: durationMinutes },
      });
      return (res as any).data || res || [];
    } catch (error) {
      logAppError('priestApi.getAvailableSlotsForDate', error, { priestId, date });
      return [];
    }
  },

  // Availability Exceptions (Full-Day Leaves & Partial Blackouts)
  getPriestExceptions: async (priestId?: string, query?: { date?: string; startDate?: string; endDate?: string }): Promise<any[]> => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/exceptions` : '/priests/me/exceptions';
      const res = await apiClient.get(endpoint, { params: query });
      return (res as any).data || res || [];
    } catch (error) {
      logAppError('priestApi.getPriestExceptions', error, { priestId, query });
      return [];
    }
  },

  getMyExceptions: async (query?: { date?: string; startDate?: string; endDate?: string }): Promise<any[]> => {
    return priestApi.getPriestExceptions(undefined, query);
  },

  markFullDayOff: async (
    payload: { date: string; reason?: string; priestId?: string }
  ) => {
    try {
      const res = await apiClient.post('/availability/day-off', {
        date: payload.date,
        reason: payload.reason || 'Full Day Off / Leave',
      });
      return res as any;
    } catch (error) {
      logAppError('priestApi.markFullDayOff', error, { payload });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to mark day off.'),
      };
    }
  },

  blockHours: async (
    payload: {
      date: string;
      startTime: string;
      endTime: string;
      reason?: string;
      priestId?: string;
      exceptionType?: 'BLOCK' | 'CUSTOM_HOURS';
    }
  ) => {
    try {
      const res = await apiClient.post('/availability/block-hours', {
        date: payload.date,
        startTime: payload.startTime,
        endTime: payload.endTime,
        reason: payload.reason || (payload.exceptionType === 'CUSTOM_HOURS' ? 'Specific Working Hours' : 'Blocked Hours'),
        exceptionType: payload.exceptionType || 'BLOCK',
      });
      return res as any;
    } catch (error) {
      logAppError('priestApi.blockHours', error, { payload });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to configure hours.'),
      };
    }
  },

  deletePriestException: async (exceptionId: string, priestId?: string) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/exceptions/${exceptionId}` : `/priests/me/exceptions/${exceptionId}`;
      const res = await apiClient.delete(endpoint);
      return res as any;
    } catch (error) {
      logAppError('priestApi.deletePriestException', error, { exceptionId, priestId });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Could not update your schedule. Please try again.'),
      };
    }
  },

  // Default Working Hours
  getWorkingHours: async (priestId?: string) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/working-hours` : '/priests/me/working-hours';
      const res = await apiClient.get(endpoint);
      return (res as any).data || res;
    } catch (error) {
      logAppError('priestApi.getWorkingHours', error, { priestId });
      return null;
    }
  },

  updateWorkingHours: async (
    priestId: string | undefined,
    data: { defaultStartTime?: string; defaultEndTime?: string }
  ) => {
    try {
      const endpoint = priestId ? `/priests/${priestId}/working-hours` : '/priests/me/working-hours';
      const res = await apiClient.put(endpoint, data);
      return res as any;
    } catch (error) {
      logAppError('priestApi.updateWorkingHours', error, { priestId, data });
      return {
        success: false,
        message: getUserFriendlyErrorMessage(error, 'Failed to update working hours.'),
      };
    }
  },

  getRituals: async (): Promise<Ritual[]> => {
    return (await catalogApi.getCatalog()) as unknown as Ritual[];
  },

  lookupPincode: async (pincode: string): Promise<PincodeLookupResponse> => {
    return geoApi.lookupPincode(pincode);
  },
};

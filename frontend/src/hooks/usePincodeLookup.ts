import { useState, useRef, useCallback, useEffect } from 'react';
import { geoApi } from '@/api/geo.api';
import { PincodeLocation } from '@/types/address.types';

export function usePincodeLookup() {
  const [locations, setLocations] = useState<PincodeLocation[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const lookup = useCallback(async (pin: string): Promise<PincodeLocation[]> => {
    const cleanPin = (pin || '').trim().replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setLocations([]);
      return [];
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsSearching(true);
    try {
      const res = await geoApi.lookupPincode(cleanPin, { signal: controller.signal });
      if (controller.signal.aborted) return [];
      const found = res.locations || [];
      setLocations(found);
      return found;
    } catch (error: any) {
      if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') {
        return [];
      }
      setLocations([]);
      return [];
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setLocations([]);
    setIsSearching(false);
  }, []);

  return { locations, isSearching, lookup, reset };
}

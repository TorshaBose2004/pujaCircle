import { stripPinPrefix } from '@/utils/format.util.js';

// Presentation ViewModel for verified Purohit priest profiles
export interface PriestViewModel {
  id: string;
  userId: string;
  fullName: string;
  displayName: string;
  phoneNumber: string;
  email?: string | null;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  accountStatus: 'ACTIVE' | 'BANNED';
  banReason?: string | null;
  experienceYears: number;
  bio: string;
  languages: string[];
  serviceAreas: string[];
  city: string;
  state: string;
  pincode?: string | null;
  profileImageUrl?: string | null;
  avatarUrl?: string | null;
  rating: number;
  reviewCount: number;
  completedPujas?: number;
  defaultStartTime?: string | null;
  defaultEndTime?: string | null;
  createdAt: string;
  isPhoneVerified?: boolean;
  services?: PriestServiceViewModel[];
}

// Presentation ViewModel for priest ritual service offerings
export interface PriestServiceViewModel {
  id: string;
  priestId: string;
  serviceName: string;
  price: number;
  category: string;
  samagriList: string[];
  isActive: boolean;
  isCustom: boolean;
  pujaCatalogId?: string | null;
  durationMinutes?: number | null;
}

export function toPriestViewModel(p: any, services?: any[]): PriestViewModel {
  const cleanedAreas = (p.serviceAreas || [])
    .map((a: string) => stripPinPrefix(a))
    .filter(Boolean);

  const formatted: PriestViewModel = {
    ...p,
    serviceAreas: Array.from(new Set(cleanedAreas)),
    isPhoneVerified: true,
    rating: Number(p.rating || 0),
    completedPujas: Number(p.completedPujas || 0),
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
  };

  if (services) {
    formatted.services = services.map((s) => ({
      id: s.id,
      priestId: s.priestId,
      serviceName: s.serviceName,
      price: s.price,
      category: s.category,
      samagriList: s.samagriList,
      isActive: s.isActive,
      isCustom: s.isCustom,
      pujaCatalogId: s.pujaCatalogId,
      durationMinutes: s.durationMinutes,
    }));
  }

  return formatted;
}

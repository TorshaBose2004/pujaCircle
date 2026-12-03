// Presentation ViewModel for ceremony bookings
export interface BookingViewModel {
  id: string;
  bookingReference: string;
  userId?: string | null;
  priestId?: string | null;
  serviceName: string;
  servicePrice: number;
  totalPrice: number;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  paymentStatus: 'PENDING' | 'PAID_OFFLINE';
  specialInstructions?: string | null;
  completionCode?: string | null;
  rejectionReason?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: 'USER' | 'PRIEST' | 'ADMIN' | null;
  rating?: number | null;
  review?: string | null;
  createdAt: string;
  updatedAt?: string;
  scheduledDate?: Date | string;
  cancelledAt?: Date | string | null;
  completedAt?: Date | string | null;
  priest?: {
    id?: string;
    displayName: string;
    fullName?: string;
    phoneNumber?: string;
    email?: string;
    profileImageUrl?: string;
    avatarUrl?: string;
  };
  slot: { startTime: string; endTime: string };
  ritual?: any;
  venueAddressSnapshot?: any;
  address?: any;
  user?: {
    id?: string;
    name?: string;
    phoneNumber?: string;
    email?: string;
  };
  userName?: string;
  userPhone?: string;
}

export function toBookingViewModel(b: any): BookingViewModel {
  return {
    id: b.id,
    bookingReference: b.bookingReference,
    userId: b.userId,
    priestId: b.priestId,
    serviceName: b.serviceName,
    servicePrice: b.servicePrice,
    totalPrice: b.totalPrice,
    bookingDate: b.bookingDate,
    startTime: b.startTime,
    endTime: b.endTime,
    status: b.status,
    paymentStatus: b.paymentStatus,
    specialInstructions: b.specialInstructions,
    completionCode: b.completionCode,
    rejectionReason: b.rejectionReason,
    cancellationReason: b.cancellationReason,
    cancelledBy: b.cancelledBy,
    rating: b.rating,
    review: b.review,
    scheduledDate: b.scheduledDate,
    cancelledAt: b.cancelledAt,
    completedAt: b.completedAt,
    createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: b.updatedAt ? new Date(b.updatedAt).toISOString() : undefined,
    priest: b.priestProfile
      ? {
          id: b.priestProfile.id,
          displayName: b.priestProfile.user?.name || 'Assigned Purohit',
          fullName: b.priestProfile.user?.name || 'Assigned Purohit',
          phoneNumber: b.priestProfile.user?.phoneNumber,
          email: b.priestProfile.user?.email || undefined,
          profileImageUrl: b.priestProfile.profileImageUrl || b.priestProfile.user?.avatarUrl || '',
          avatarUrl: b.priestProfile.profileImageUrl || b.priestProfile.user?.avatarUrl || '',
        }
      : undefined,
    ritual: b.catalog || undefined,
    slot: {
      startTime: b.startTime,
      endTime: b.endTime,
    },
    venueAddressSnapshot: b.address || undefined,
    address: b.address || undefined,
    userName: b.user?.name,
    userPhone: b.user?.phoneNumber,
    user: b.user
      ? {
          id: b.user.id,
          name: b.user.name,
          phoneNumber: b.user.phoneNumber,
          email: b.user.email || undefined,
        }
      : undefined,
  };
}

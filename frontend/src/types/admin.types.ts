export interface AdminDashboardStats {
  pendingPriests: number;
  approvedPriests: number;
  totalPriests: number;
  totalUsers: number;
  activeUsers: number;
  totalBookings: number;
  confirmedBookings: number;
  completedBookings: number;
}

export interface AdminUserBookingSummary {
  id: string;
  bookingReference?: string;
  serviceName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  priest?: {
    displayName?: string;
    fullName?: string;
  };
  priestName?: string;
}

export interface AdminUserAddressSummary {
  id: string;
  houseNo: string;
  street?: string | null;
  locality?: string | null;
  villageTown?: string | null;
  city: string;
  district?: string | null;
  state: string;
  pincode: string;
  isDefault?: boolean;
}

export interface AdminUserDetails {
  id: string;
  name: string;
  email?: string;
  phoneNumber: string;
  avatarUrl?: string;
  accountStatus: 'ACTIVE' | 'BANNED';
  status: 'ACTIVE' | 'BANNED' | 'SUSPENDED';
  banReason?: string;
  createdAt?: string;
  addresses?: AdminUserAddressSummary[];
  bookings?: AdminUserBookingSummary[];
  bookingCount?: number;
}

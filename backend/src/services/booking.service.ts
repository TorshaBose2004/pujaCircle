import { randomInt } from 'crypto';
import { eq, and, or, desc, inArray, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '@/db/index.js';
import { bookings, priestProfiles, priestServices, pujaCatalog, addresses, users } from '@/models/index.js';
import { CreateBookingInput, RatingInput } from '@/schemas/booking.schema.js';
import { AppError } from '@/utils/AppError.js';
import { availabilityService, parseISTDateTime, toISTDateString, toISTTimeString } from '@/services/availability.service.js';
import { resolvePriestProfileId, areDistrictsEquivalent } from '@/services/priest.service.js';
import { BookingViewModel } from '@/views/booking.view.js';
import { getPagination } from '@/utils/pagination.js';
import { brevoEmailService } from '@/services/email.service.js';

function addMinutesToTime(time: string, minutes: number): string {
  const [h = '9', m = '0'] = time.split(':');
  const totalMinutes = parseInt(h, 10) * 60 + parseInt(m, 10) + minutes;
  const hours = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export interface BookingFilterOptions {
  userId?: string;
  priestId?: string;
  page?: number;
  limit?: number;
}

type RawBookingRecord = typeof bookings.$inferSelect & {
  user?: typeof users.$inferSelect | null;
  priestProfile?: (typeof priestProfiles.$inferSelect & {
    user?: typeof users.$inferSelect | null;
  }) | null;
  catalog?: typeof pujaCatalog.$inferSelect | null;
  address?: typeof addresses.$inferSelect | null;
  priestService?: typeof priestServices.$inferSelect | null;
};

// Service managing ceremony reservations, status transitions, completion verification, and devotee reviews
export class BookingService {
  // Format raw database record and joins into consistent BookingViewModel
  private formatBookingResponse(b: RawBookingRecord): BookingViewModel {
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

  // Query bookings with optional devotee and priest filters
  async getBookings(filters: BookingFilterOptions): Promise<BookingViewModel[]> {
    let resolvedPriestId = filters.priestId;
    if (filters.priestId) {
      resolvedPriestId = (await resolvePriestProfileId(filters.priestId)) || filters.priestId;
    }

    const conditions = [];
    if (filters.userId) {
      conditions.push(eq(bookings.userId, filters.userId));
    }
    if (resolvedPriestId) {
      conditions.push(eq(bookings.priestId, resolvedPriestId));
    }

    const whereClause =
      conditions.length === 0
        ? undefined
        : conditions.length === 1
          ? conditions[0]
          : and(...conditions);

    const pagination = getPagination({ page: filters.page ?? 1, limit: filters.limit ?? 50 });

    const rawBookings = await db.query.bookings.findMany({
      where: whereClause,
      orderBy: [desc(bookings.createdAt)],
      limit: pagination?.limit,
      offset: pagination?.offset,
      with: {
        user: true,
        priestProfile: {
          with: {
            user: true,
          },
        },
        priestService: true,
        catalog: true,
        address: true,
      },
    });

    return rawBookings.map((b) => this.formatBookingResponse(b));
  }

  // Retrieve single booking details by UUID
  async getBookingById(id: string): Promise<BookingViewModel> {
    const booking = await db.query.bookings.findFirst({
      where: eq(bookings.id, id),
      with: {
        user: true,
        priestProfile: {
          with: {
            user: true,
          },
        },
        priestService: true,
        catalog: true,
        address: true,
      },
    });

    if (!booking) {
      throw new AppError(404, `Booking with ID ${id} not found.`);
    }

    return this.formatBookingResponse(booking);
  }

  // Submit a new ceremony reservation request in PENDING state
  async createBooking(userId: string, data: CreateBookingInput): Promise<BookingViewModel> {
    const resolvedPriestId = await resolvePriestProfileId(data.priestId);
    if (!resolvedPriestId) {
      throw new AppError(404, 'Priest profile not found.');
    }

    // Validate venue address belongs to the requesting devotee
    const [addr] = await db
      .select({
        id: addresses.id,
        pincode: addresses.pincode,
        locality: addresses.locality,
        villageTown: addresses.villageTown,
        city: addresses.city,
        district: addresses.district,
      })
      .from(addresses)
      .where(and(eq(addresses.id, data.addressId), eq(addresses.userId, userId)))
      .limit(1);

    if (!addr) {
      throw new AppError(404, 'Ceremony venue address not found.');
    }

    // Verify priest is approved & active, and serves the venue address pincode or locality
    const [priestProfile] = await db
      .select({
        id: priestProfiles.id,
        pincode: priestProfiles.pincode,
        city: priestProfiles.city,
        serviceAreas: priestProfiles.serviceAreas,
        approvalStatus: priestProfiles.approvalStatus,
        accountStatus: users.accountStatus,
      })
      .from(priestProfiles)
      .innerJoin(users, eq(priestProfiles.userId, users.id))
      .where(eq(priestProfiles.id, resolvedPriestId))
      .limit(1);

    if (!priestProfile || priestProfile.approvalStatus !== 'APPROVED' || priestProfile.accountStatus !== 'ACTIVE') {
      throw new AppError(400, 'Selected Purohit is not currently available for bookings.');
    }

    if (addr.pincode) {
      const cleanVenuePin = addr.pincode.trim().replace(/\D/g, '');
      const priestHomePin = (priestProfile.pincode || '').trim().replace(/\D/g, '');
      const rawAreas: string[] = priestProfile.serviceAreas || [];
      const cleanAreas = rawAreas.map((a) =>
        String(a).replace(/^\d{6}\s*[-–—:]\s*/, '').trim().toLowerCase()
      ).filter(Boolean);
      const rawAreasStr = JSON.stringify(rawAreas).toLowerCase();

      // 1. Same home PIN
      const samePin = Boolean(priestHomePin && priestHomePin === cleanVenuePin);

      // 2. Direct pincode match in raw areas (legacy data support)
      const pinInAreas = cleanVenuePin ? rawAreasStr.includes(cleanVenuePin) : false;

      // 3. Place name match with venue address
      const venueTokens = [addr.locality, addr.villageTown, addr.city, addr.district]
        .filter(Boolean)
        .map((t) => t!.toLowerCase().trim());

      const placeMatch = cleanAreas.some((area) =>
        venueTokens.some((token) => token.includes(area) || area.includes(token))
      );

      // 4. District locker check
      const districtMatch = Boolean(
        (addr.district && priestProfile.city && areDistrictsEquivalent(addr.district, priestProfile.city)) ||
        (addr.city && priestProfile.city && areDistrictsEquivalent(addr.city, priestProfile.city))
      );

      const servesVenue = samePin || pinInAreas || placeMatch || districtMatch;

      if (!servesVenue && (rawAreas.length || priestHomePin)) {
        throw new AppError(
          400,
          `The selected Purohit does not provide puja services in ${addr.locality || addr.city || addr.pincode}. Please select a venue address within the Purohit's service localities.`
        );
      }
    }

    // Generate collision-resistant unique booking reference e.g. PC-2026-X8K9M2
    const bookingReference = `PC-${new Date().getFullYear()}-${nanoid(6).toUpperCase()}`;

    // Lock authoritative price snapshot from DB (never trust client-supplied price)
    if (!data.priestServiceId) {
      throw new AppError(400, 'A valid priest service offering must be selected.');
    }

    const [service] = await db
      .select()
      .from(priestServices)
      .where(
        and(
          eq(priestServices.id, data.priestServiceId),
          eq(priestServices.priestId, resolvedPriestId),
          eq(priestServices.isActive, true)
        )
      )
      .limit(1);

    if (!service) {
      throw new AppError(404, 'Selected priest service offering was not found or is currently inactive.');
    }

    const servicePrice = service.price;
    const totalPrice = service.price;
    let serviceName = service.serviceName;
    const resolvedPujaCatalogId = data.pujaCatalogId || service.pujaCatalogId || undefined;

    // If endTime missing: calculate endTime = startTime + pujaCatalog.durationMinutes
    const startTime = data.startTime || '09:00';
    let endTime = data.endTime;

    if (!endTime) {
      let durationMinutes = 120;
      if (resolvedPujaCatalogId) {
        const [catalog] = await db
          .select({ durationMinutes: pujaCatalog.durationMinutes, name: pujaCatalog.name })
          .from(pujaCatalog)
          .where(eq(pujaCatalog.id, resolvedPujaCatalogId))
          .limit(1);

        if (catalog?.durationMinutes) {
          durationMinutes = catalog.durationMinutes;
        }
        if (!serviceName || serviceName === 'Puja Ceremony') {
          serviceName = catalog?.name || serviceName;
        }
      }
      endTime = addMinutesToTime(startTime, durationMinutes);
    }

    // Verify booking date and slot time have not passed in Asia/Kolkata (IST)
    const now = new Date();
    const currentISTDate = toISTDateString(now);
    const currentISTTime = toISTTimeString(now);

    if (data.bookingDate < currentISTDate) {
      throw new AppError(400, 'Cannot book a ceremony for a past date. Please select tomorrow or an upcoming date.');
    }

    if (data.bookingDate === currentISTDate && startTime <= currentISTTime) {
      throw new AppError(
        400,
        `The selected Muhurat time (${startTime}) has already passed for today. Please schedule for tomorrow from priest starting hours.`
      );
    }

    // Verify minimum 12-hour advance booking notice window (Purohits require notice to check existing commitments and assemble sacred samagri)
    const [bookingYear, bookingMonth, bookingDay] = data.bookingDate.split('-').map(Number);
    const [startHour, startMin] = startTime.split(':').map(Number);
    // Convert target slot start time in Asia/Kolkata (IST = UTC + 5h30m) to UTC epoch milliseconds
    const slotTimestampIST = Date.UTC(bookingYear, bookingMonth - 1, bookingDay, startHour, startMin) - (5.5 * 60 * 60 * 1000);
    const advanceMinutes = Math.floor((slotTimestampIST - now.getTime()) / (60 * 1000));

    const MIN_ADVANCE_NOTICE_MINUTES = 12 * 60; // 12 hours minimum advance notice
    if (advanceMinutes < MIN_ADVANCE_NOTICE_MINUTES) {
      throw new AppError(
        400,
        'Ceremonies require at least 12 hours advance booking notice so the Purohit can review existing commitments, verify schedule availability, and prepare authentic sacred samagri. Please choose a slot at least 12 hours in advance.'
      );
    }

    // Verify no overlap via availabilityService.checkBookingOverlap
    const hasOverlap = await availabilityService.checkBookingOverlap(
      resolvedPriestId,
      data.bookingDate,
      startTime,
      endTime
    );
    if (hasOverlap) {
      throw new AppError(409, 'The priest already has a confirmed ceremony booking during this time slot.');
    }

    // Verify slot falls within priest available hours and no blackout/leave conflicts
    const slotCheck = await availabilityService.isTimeSlotAvailable(
      resolvedPriestId,
      data.bookingDate,
      startTime,
      endTime
    );
    if (!slotCheck.available) {
      throw new AppError(400, slotCheck.reason || 'The priest is not available during this time slot.');
    }

    // Prevent accidental duplicate bookings by the same devotee for the same priest and time slot
    const [existingDuplicate] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.priestId, resolvedPriestId),
          eq(bookings.bookingDate, data.bookingDate),
          eq(bookings.startTime, startTime),
          or(eq(bookings.status, 'PENDING'), eq(bookings.status, 'CONFIRMED'))
        )
      )
      .limit(1);

    if (existingDuplicate) {
      throw new AppError(409, 'You already have an active booking for this ceremony with this priest at this date and time.');
    }

    let scheduledDate = parseISTDateTime(data.bookingDate, startTime.length === 5 ? startTime : '09:00');
    if (isNaN(scheduledDate.getTime())) {
      scheduledDate = new Date();
    }

    const [newBooking] = await db
      .insert(bookings)
      .values({
        bookingReference,
        userId,
        priestId: resolvedPriestId,
        priestServiceId: data.priestServiceId || null,
        pujaCatalogId: resolvedPujaCatalogId || null,
        addressId: data.addressId,
        serviceName,
        servicePrice,
        totalPrice,
        bookingDate: data.bookingDate,
        startTime,
        endTime,
        scheduledDate,
        status: 'PENDING',
        paymentMethod: 'OFFLINE_CASH',
        paymentStatus: 'PENDING',
        specialInstructions: data.specialInstructions || data.notes || (data as any).userNotes || null,
      })
      .returning();

    const createdBooking = await this.getBookingById(newBooking.id);

    // Dispatch Brevo transactional emails to Devotee & Purohit asynchronously
    if (createdBooking.user?.email || createdBooking.priest?.email) {
      brevoEmailService
        .sendBookingRequestedEmail({
          devoteeEmail: createdBooking.user?.email || '',
          devoteeName: createdBooking.user?.name || 'Devotee',
          priestEmail: createdBooking.priest?.email || '',
          priestName: createdBooking.priest?.displayName || 'Purohit',
          bookingReference: createdBooking.bookingReference,
          serviceName: createdBooking.serviceName,
          bookingDate: createdBooking.bookingDate,
          startTime: createdBooking.startTime,
          totalPrice: createdBooking.totalPrice,
          venueAddress:
            createdBooking.venueAddressSnapshot?.locality ||
            createdBooking.venueAddressSnapshot?.city ||
            'Selected Sanctum',
        })
        .catch(() => {});
    }

    return createdBooking;
  }

  // Priest accepts a pending ceremony booking (status -> CONFIRMED)
  async acceptBooking(bookingId: string, priestId: string): Promise<BookingViewModel> {
    const resolvedPriestId = (await resolvePriestProfileId(priestId)) || priestId;

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new AppError(404, `Booking with ID ${bookingId} not found.`);
    }

    if (booking.priestId !== resolvedPriestId) {
      throw new AppError(403, 'You are not authorized to accept this ceremony booking.');
    }

    if (booking.status !== 'PENDING') {
      throw new AppError(400, `Cannot accept booking. Current status is ${booking.status}.`);
    }

    // Cryptographically secure 4-digit completion code
    const completionCode = randomInt(1000, 9999).toString();

    await db.transaction(async (tx) => {
      const hasOverlap = await availabilityService.checkBookingOverlap(
        resolvedPriestId,
        booking.bookingDate,
        booking.startTime,
        booking.endTime
      );
      if (hasOverlap) {
        throw new AppError(409, 'Cannot accept booking: you already have a confirmed ceremony during this time slot.');
      }

      const [updated] = await tx
        .update(bookings)
        .set({
          status: 'CONFIRMED',
          completionCode,
          updatedAt: new Date(),
        })
        .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'PENDING')))
        .returning({ id: bookings.id });

      if (!updated) {
        throw new AppError(409, 'Booking status changed concurrently. Please refresh and try again.');
      }
    });

    const confirmedBooking = await this.getBookingById(bookingId);

    // Dispatch Brevo confirmation email with 4-digit code to Devotee
    if (confirmedBooking.user?.email) {
      brevoEmailService
        .sendBookingConfirmedEmail({
          devoteeEmail: confirmedBooking.user.email,
          devoteeName: confirmedBooking.user.name || 'Devotee',
          priestName: confirmedBooking.priest?.displayName || 'Purohit',
          bookingReference: confirmedBooking.bookingReference,
          serviceName: confirmedBooking.serviceName,
          bookingDate: confirmedBooking.bookingDate,
          startTime: confirmedBooking.startTime,
          totalPrice: confirmedBooking.totalPrice,
          completionCode,
          venueAddress:
            confirmedBooking.venueAddressSnapshot?.locality ||
            confirmedBooking.venueAddressSnapshot?.city ||
            'Selected Sanctum',
        })
        .catch(() => {});
    }

    return confirmedBooking;
  }

  // Priest declines a pending ceremony booking (status -> REJECTED)
  async rejectBooking(bookingId: string, priestId: string, reason?: string): Promise<BookingViewModel> {
    const resolvedPriestId = (await resolvePriestProfileId(priestId)) || priestId;

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new AppError(404, `Booking with ID ${bookingId} not found.`);
    }

    if (booking.priestId !== resolvedPriestId) {
      throw new AppError(403, 'You are not authorized to decline this ceremony booking.');
    }

    if (booking.status !== 'PENDING') {
      throw new AppError(400, `Cannot reject booking. Current status is ${booking.status}.`);
    }

    const finalReason = reason || 'Declined by priest due to schedule constraints';

    const [updated] = await db
      .update(bookings)
      .set({
        status: 'REJECTED',
        rejectionReason: finalReason,
        updatedAt: new Date(),
      })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'PENDING')))
      .returning({ id: bookings.id });

    if (!updated) {
      throw new AppError(409, 'Booking status changed concurrently. Please refresh and try again.');
    }

    const rejectedBooking = await this.getBookingById(bookingId);

    // Dispatch Brevo rejection email to Devotee
    if (rejectedBooking.user?.email) {
      brevoEmailService
        .sendBookingRejectedEmail({
          devoteeEmail: rejectedBooking.user.email,
          devoteeName: rejectedBooking.user.name || 'Devotee',
          priestName: rejectedBooking.priest?.displayName || 'Purohit',
          bookingReference: rejectedBooking.bookingReference,
          serviceName: rejectedBooking.serviceName,
          bookingDate: rejectedBooking.bookingDate,
          reason: finalReason,
        })
        .catch(() => {});
    }

    return rejectedBooking;
  }

  // Devotee or Priest cancels a pending or confirmed booking (status -> CANCELLED)
  async cancelBooking(bookingId: string, actorId: string, reason?: string): Promise<BookingViewModel> {
    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new AppError(404, `Booking with ID ${bookingId} not found.`);
    }

    const resolvedPriestId = (await resolvePriestProfileId(actorId)) || actorId;
    const isDevotee = booking.userId === actorId;
    const isPriest = booking.priestId === resolvedPriestId;

    if (!isDevotee && !isPriest) {
      throw new AppError(403, 'You are not authorized to cancel this ceremony booking.');
    }

    if (!['PENDING', 'CONFIRMED'].includes(booking.status)) {
      throw new AppError(400, `Cannot cancel booking. Current status is ${booking.status}. Only PENDING or CONFIRMED bookings may be cancelled.`);
    }

    const now = new Date();
    const finalReason = reason || (isDevotee ? 'Cancelled by devotee' : 'Cancelled by priest');

    const [updated] = await db
      .update(bookings)
      .set({
        status: 'CANCELLED',
        cancelledBy: isDevotee ? 'USER' : 'PRIEST',
        cancellationReason: finalReason,
        cancelledAt: now,
        updatedAt: now,
      })
      .where(and(eq(bookings.id, bookingId), inArray(bookings.status, ['PENDING', 'CONFIRMED'])))
      .returning({ id: bookings.id });

    if (!updated) {
      throw new AppError(409, 'Booking status changed concurrently. Please refresh and try again.');
    }

    const cancelledBooking = await this.getBookingById(bookingId);

    // Notify the other party about the cancellation
    const notifyEmail = isDevotee ? cancelledBooking.priest?.email : cancelledBooking.user?.email;
    const notifyName = isDevotee ? cancelledBooking.priest?.displayName : cancelledBooking.user?.name;
    const actorName = isDevotee ? cancelledBooking.user?.name || 'Devotee' : cancelledBooking.priest?.displayName || 'Purohit';

    if (notifyEmail) {
      brevoEmailService
        .sendBookingCancelledEmail({
          recipientEmail: notifyEmail,
          recipientName: notifyName || 'User',
          cancelledByName: actorName,
          bookingReference: cancelledBooking.bookingReference,
          serviceName: cancelledBooking.serviceName,
          bookingDate: cancelledBooking.bookingDate,
          reason: finalReason,
        })
        .catch(() => {});
    }

    return cancelledBooking;
  }

  // Priest marks ceremony completed after verifying 4-digit devotee completionCode
  async completeBooking(
    bookingId: string,
    priestId: string,
    completionCode?: string
  ): Promise<BookingViewModel> {
    const resolvedPriestId = (await resolvePriestProfileId(priestId)) || priestId;

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      throw new AppError(404, `Booking with ID ${bookingId} not found.`);
    }

    if (booking.priestId !== resolvedPriestId) {
      throw new AppError(403, 'You are not authorized to complete this ceremony booking.');
    }

    if (booking.status === 'COMPLETED') {
      throw new AppError(400, 'This ceremony is already marked as completed.');
    }
    if (booking.status !== 'CONFIRMED') {
      throw new AppError(
        400,
        `Cannot complete booking. Current status is ${booking.status}. Only confirmed ceremonies can be completed.`
      );
    }

    if (!completionCode || !completionCode.trim()) {
      throw new AppError(400, '4-digit devotee completion verification code is required.');
    }

    if (booking.completionCode && booking.completionCode.trim() !== completionCode.trim()) {
      throw new AppError(400, 'Invalid completion code. Please verify the 4-digit code provided by the devotee.');
    }

    const now = new Date();
    const [updated] = await db
      .update(bookings)
      .set({
        status: 'COMPLETED',
        paymentStatus: 'PAID_OFFLINE',
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, 'CONFIRMED')))
      .returning({ id: bookings.id });

    if (!updated) {
      throw new AppError(409, 'Booking status changed concurrently. Please refresh and try again.');
    }

    const completedBooking = await this.getBookingById(bookingId);

    // Dispatch Brevo ceremony fulfillment & review invitation email to Devotee
    if (completedBooking.user?.email) {
      brevoEmailService
        .sendBookingCompletedEmail({
          devoteeEmail: completedBooking.user.email,
          devoteeName: completedBooking.user.name || 'Devotee',
          priestName: completedBooking.priest?.displayName || 'Purohit',
          bookingReference: completedBooking.bookingReference,
          serviceName: completedBooking.serviceName,
          bookingDate: completedBooking.bookingDate,
          totalPrice: completedBooking.totalPrice,
        })
        .catch(() => {});
    }

    return completedBooking;
  }

  // Devotee submits star rating and review feedback for a completed ceremony
  async submitRating(userId: string, data: RatingInput): Promise<any> {
    if (!data.bookingId) {
      throw new AppError(400, 'Booking ID is required to submit a rating.');
    }

    const [booking] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, data.bookingId))
      .limit(1);

    if (!booking) {
      throw new AppError(404, `Booking with ID ${data.bookingId} not found.`);
    }

    if (booking.userId !== userId) {
      throw new AppError(403, 'You are not authorized to submit a review for this ceremony booking.');
    }

    if (booking.status !== 'COMPLETED') {
      throw new AppError(400, 'Ratings and reviews can only be submitted for completed ceremonies.');
    }

    if (booking.rating !== null && booking.rating !== undefined) {
      throw new AppError(400, 'A review has already been submitted for this ceremony booking.');
    }

    if (!data.rating || typeof data.rating !== 'number' || data.rating < 1 || data.rating > 5) {
      throw new AppError(400, 'A valid rating between 1 and 5 stars is required.');
    }

    const now = new Date();
    const finalRating = data.rating;
    const finalReview = data.review ? data.review.trim() : null;

    let avgRating = 0;
    let reviewCount = 0;

    await db.transaction(async (tx) => {
      await tx
        .update(bookings)
        .set({
          rating: finalRating,
          review: finalReview,
          updatedAt: now,
        })
        .where(eq(bookings.id, data.bookingId!));

      if (booking.priestId) {
        const priestTargetId = booking.priestId;
        const [stats] = await tx
          .select({
            avgRating: sql<number>`COALESCE(AVG(${bookings.rating}), 0)`,
            reviewCount: sql<number>`COUNT(${bookings.rating})::int`,
          })
          .from(bookings)
          .where(
            and(
              eq(bookings.priestId, priestTargetId),
              eq(bookings.status, 'COMPLETED'),
              sql`${bookings.rating} > 0`
            )
          );

        reviewCount = Number(stats?.reviewCount || 0);
        avgRating = Number(stats?.avgRating || 0);

        await tx
          .update(priestProfiles)
          .set({
            rating: avgRating.toFixed(2),
            reviewCount,
            updatedAt: now,
          })
          .where(eq(priestProfiles.id, priestTargetId));
      }
    });

    return {
      bookingId: data.bookingId,
      rating: finalRating,
      review: finalReview,
      priestAverageRating: avgRating.toFixed(2),
      priestReviewCount: reviewCount,
    };
  }
}

export const bookingService = new BookingService();

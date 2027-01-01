
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  integer,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { users } from './user.model.js';

export const otpPurposeEnum = pgEnum('otp_purpose', [
  'EMAIL_VERIFICATION',
  'PASSWORD_RESET',
]);

export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),

    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),

    destination: varchar('destination', { length: 255 }).notNull(),

    // Identifies why this OTP was generated.
    purpose: otpPurposeEnum('purpose').notNull(),

    code: varchar('code', { length: 6 }).notNull(),

    expiresAt: timestamp('expires_at', {
      withTimezone: true,
    }).notNull(),

    attempts: integer('attempts').default(0).notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    index('otp_codes_user_id_idx').on(table.userId),
    index('otp_codes_destination_idx').on(table.destination),
    index('otp_codes_destination_purpose_idx').on(
      table.destination,
      table.purpose,
    ),
  ],
);

export type OtpCode = typeof otpCodes.$inferSelect;
export type NewOtpCode = typeof otpCodes.$inferInsert;

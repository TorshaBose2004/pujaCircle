CREATE TYPE "public"."account_status" AS ENUM('ACTIVE', 'BANNED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('USER', 'PRIEST', 'ADMIN');--> statement-breakpoint
CREATE TYPE "public"."priest_approval_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."exception_type" AS ENUM('BLOCK', 'CUSTOM_HOURS');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."cancelled_by" AS ENUM('USER', 'PRIEST', 'ADMIN');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('OFFLINE_CASH');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PENDING', 'PAID_OFFLINE');--> statement-breakpoint
CREATE TYPE "public"."otp_purpose" AS ENUM('EMAIL_VERIFICATION', 'PASSWORD_RESET');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(255) NOT NULL,
	"phone_number" varchar(20) NOT NULL,
	"email" varchar(255),
	"password" text,
	"role" "user_role" DEFAULT 'USER' NOT NULL,
	"account_status" "account_status" DEFAULT 'ACTIVE' NOT NULL,
	"ban_reason" text,
	"avatar_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_phone_number_unique" UNIQUE("phone_number"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "priest_availability_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"priest_id" uuid NOT NULL,
	"exception_type" "exception_type" DEFAULT 'BLOCK' NOT NULL,
	"is_full_day" boolean DEFAULT false NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"reason" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "priest_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"approval_status" "priest_approval_status" DEFAULT 'PENDING' NOT NULL,
	"rejection_reason" text,
	"experience_years" integer DEFAULT 0 NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"languages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"service_areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"city" varchar(100) DEFAULT '' NOT NULL,
	"state" varchar(100) DEFAULT '' NOT NULL,
	"pincode" varchar(10),
	"profile_image_url" text DEFAULT '' NOT NULL,
	"rating" numeric(3, 2) DEFAULT '0.00' NOT NULL,
	"review_count" integer DEFAULT 0 NOT NULL,
	"default_start_time" time DEFAULT '07:00:00',
	"default_end_time" time DEFAULT '21:00:00',
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "priest_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "priest_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"priest_id" uuid NOT NULL,
	"service_name" varchar(255) NOT NULL,
	"puja_catalog_id" uuid,
	"is_custom" boolean DEFAULT false NOT NULL,
	"category" varchar(100) DEFAULT 'General' NOT NULL,
	"samagri_list" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"embedding" vector(384),
	"embedding_model" varchar(120),
	"embedding_content_hash" varchar(64),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"house_no" varchar(100) NOT NULL,
	"street" varchar(255),
	"locality" varchar(255),
	"village_town" varchar(255),
	"city" varchar(100) NOT NULL,
	"district" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"pincode" varchar(10) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "puja_catalog" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"deity" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"category" varchar(100) NOT NULL,
	"duration_minutes" integer NOT NULL,
	"intent_tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"samagri_list" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"timing_note" text DEFAULT '' NOT NULL,
	"cover_image" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_reference" varchar(50) NOT NULL,
	"user_id" uuid,
	"priest_id" uuid,
	"priest_service_id" uuid,
	"puja_catalog_id" uuid,
	"address_id" uuid,
	"venue_address_snapshot" jsonb,
	"service_name" varchar(255) DEFAULT 'Puja Ceremony' NOT NULL,
	"service_price" integer NOT NULL,
	"total_price" integer NOT NULL,
	"booking_date" varchar(10) NOT NULL,
	"start_time" varchar(10) DEFAULT '' NOT NULL,
	"end_time" varchar(10) DEFAULT '' NOT NULL,
	"scheduled_date" timestamp DEFAULT now() NOT NULL,
	"status" "booking_status" DEFAULT 'PENDING' NOT NULL,
	"payment_method" "payment_method" DEFAULT 'OFFLINE_CASH' NOT NULL,
	"payment_status" "payment_status" DEFAULT 'PENDING' NOT NULL,
	"special_instructions" text,
	"notes" text,
	"completion_code" varchar(10),
	"rejection_reason" text,
	"cancellation_reason" text,
	"cancelled_by" "cancelled_by",
	"cancelled_at" timestamp,
	"completed_at" timestamp,
	"rating" integer,
	"review" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_booking_reference_unique" UNIQUE("booking_reference")
);
--> statement-breakpoint
CREATE TABLE "otp_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"destination" varchar(255) NOT NULL,
	"purpose" "otp_purpose" NOT NULL,
	"code" varchar(6) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "priest_availability_exceptions" ADD CONSTRAINT "priest_availability_exceptions_priest_id_priest_profiles_id_fk" FOREIGN KEY ("priest_id") REFERENCES "public"."priest_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "priest_profiles" ADD CONSTRAINT "priest_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "priest_services" ADD CONSTRAINT "priest_services_priest_id_priest_profiles_id_fk" FOREIGN KEY ("priest_id") REFERENCES "public"."priest_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "priest_services" ADD CONSTRAINT "priest_services_puja_catalog_id_puja_catalog_id_fk" FOREIGN KEY ("puja_catalog_id") REFERENCES "public"."puja_catalog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_priest_id_priest_profiles_id_fk" FOREIGN KEY ("priest_id") REFERENCES "public"."priest_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_priest_service_id_priest_services_id_fk" FOREIGN KEY ("priest_service_id") REFERENCES "public"."priest_services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_puja_catalog_id_puja_catalog_id_fk" FOREIGN KEY ("puja_catalog_id") REFERENCES "public"."puja_catalog"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_address_id_addresses_id_fk" FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "priest_availability_priest_start_idx" ON "priest_availability_exceptions" USING btree ("priest_id","start_at");--> statement-breakpoint
CREATE INDEX "priest_profiles_approval_status_idx" ON "priest_profiles" USING btree ("approval_status");--> statement-breakpoint
CREATE INDEX "priest_profiles_city_idx" ON "priest_profiles" USING btree ("city");--> statement-breakpoint
CREATE INDEX "priest_services_priest_id_idx" ON "priest_services" USING btree ("priest_id");--> statement-breakpoint
CREATE INDEX "priest_services_catalog_id_idx" ON "priest_services" USING btree ("puja_catalog_id");--> statement-breakpoint
CREATE INDEX "addresses_user_id_idx" ON "addresses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bookings_user_id_idx" ON "bookings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bookings_priest_id_idx" ON "bookings" USING btree ("priest_id");--> statement-breakpoint
CREATE INDEX "bookings_status_idx" ON "bookings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "bookings_booking_date_idx" ON "bookings" USING btree ("booking_date");--> statement-breakpoint
CREATE INDEX "otp_codes_destination_idx" ON "otp_codes" USING btree ("destination");--> statement-breakpoint
CREATE INDEX "otp_codes_destination_purpose_idx" ON "otp_codes" USING btree ("destination","purpose");
# PujaCircle — Backend Architecture & Engineering Documentation

> **Stack:** Node.js + Express 4 + TypeScript (`NodeNext`) + Drizzle ORM + PostgreSQL (`postgres.js`) + Zod + Brevo REST API + Cloudinary SDK  
> **Entrypoints:** [server.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/server.ts) (HTTP lifecycle & graceful shutdown) → [app.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/app.ts) (Express middleware & routing)

---

## 1. Why We Chose This Backend Stack & Architecture

| Choice | What It Does | Why We Used It (Instead of Alternatives) |
| :--- | :--- | :--- |
| **Express 4 + TypeScript** | HTTP server, middleware pipeline, modular subrouters | Minimal boilerplate, predictable request lifecycle, and full TypeScript strict checking (`strict: true`) without NestJS/DI container overengineering. |
| **Layered Architecture (`Routes → Controllers → Services → Models + Views`)** | Separates HTTP transport from business rules, DB queries, and JSON formatting | Keeps controllers thin (`try/catch -> next(error)`), isolates multi-table transactions in services, and centralizes DTO formatting in `views/`. |
| **Drizzle ORM + `postgres.js`** | Type-safe SQL queries, schema definitions, migrations, and transactions | Zero heavy runtime overhead, SQL-first predictability (joins, `AVG`/`COUNT`, `db.transaction`), and `prepare: false` compatibility with cloud poolers (Supabase/Neon). |
| **Zod (`validate.middleware.ts` & `env.ts`)** | Request `body` / `params` / `query` validation and startup env validation | Single schema syntax for runtime validation + static TypeScript inference (`z.infer`), failing fast on bad input or missing production secrets. |
| **Cookie + JWT Auth (`jsonwebtoken` + `bcryptjs`)** | 7-day signed JWTs delivered via `httpOnly` `access_token` + `pc_token` cookies | Stateless horizontally scalable auth with `httpOnly` protection; avoids storing auth secrets in `localStorage`. |
| **Brevo HTTPS REST API (`email.service.ts`)** | Transactional OTP and booking lifecycle emails | Uses standard HTTPS (`fetch` with 10s `AbortSignal.timeout`) instead of SMTP ports (25/465/587), which are often blocked on cloud hosts like Render. |
| **Cloudinary (`cloudinary.service.ts`)** | Avatar and ceremony cover image uploads & cleanup | Offloads binary media storage/CDN delivery and deletes orphaned assets on profile updates/deletions. |

---

## 2. System Design & Request Pipeline

```mermaid
flowchart LR
    Client["React 19 Frontend<br/>(withCredentials: true)"]
    subgraph Express["Express App (backend/src/app.ts)"]
        direction TB
        HP["trust proxy = 1<br/>Helmet Security Headers"]
        CORS["CORS Policy + Preflight<br/>(Allowed Origins + *.vercel.app)"]
        PARSERS["express.json (10mb)<br/>cookieParser(COOKIE_SECRET)"]
        RL["generalRateLimiter<br/>(100 req / 15 min)"]
        ROUTER["/api/v1 Subrouters<br/>(routes/index.ts)"]
        ERR["404 Handler + Global errorHandler<br/>(middlewares/error.middleware.ts)"]
        HP --> CORS --> PARSERS --> RL --> ROUTER --> ERR
    end
    subgraph RoutePipeline["Per-Route Middleware Chain"]
        AUTH["requireAuth<br/>(Cookie / Bearer JWT + DB Account Check)"]
        ROLE["requireRole / requireAdmin /<br/>requireApprovedPriest (Ownership Check)"]
        VAL["validate(zodSchema, target)"]
        CTRL["Controller → Service → Drizzle DB"]
        AUTH --> ROLE --> VAL --> CTRL
    end
    DB[("PostgreSQL<br/>(Drizzle ORM + postgres.js)")]
    EXT["External Services<br/>Brevo API • Cloudinary • India Post API"]

    Client --> Express
    ROUTER --> RoutePipeline
    CTRL --> DB
    CTRL --> EXT
```

### Key Middleware Responsibilities
1. **[rateLimit.middleware.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/middlewares/rateLimit.middleware.ts):** Applies `generalRateLimiter` globally on `/api/v1`, plus tighter `authRateLimiter` and `otpRateLimiter` on `/api/v1/auth/*`.
2. **[auth.middleware.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/middlewares/auth.middleware.ts):** Extracts JWT from `access_token` cookie (or `pc_token` / `Authorization: Bearer`), verifies signature, and queries `users` to ensure the account still exists and is `ACTIVE` (not `BANNED`).
3. **[role.middleware.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/middlewares/role.middleware.ts):**
   - `requireRole(...roles)` / `requireAdmin`: Enforces role-based access (`USER`, `PRIEST`, `ADMIN`).
   - `requireApprovedPriest`: Queries `priestProfiles` for `approvalStatus === 'APPROVED'` AND checks that if `:id` is present in `req.params`, it belongs to `req.user.id` or `profile.id` (unless `ADMIN`), preventing IDOR attacks.
4. **[validate.middleware.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/middlewares/validate.middleware.ts):** Parses `body`, `params`, or `query` against a Zod schema, replaces `req[target]` with the sanitized/coerced output, and formats validation errors cleanly.
5. **[error.middleware.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/middlewares/error.middleware.ts):** Maps `AppError`, `ZodError`, JWT errors, and PostgreSQL error codes (`23505` duplicate, `23503` FK violation) to safe client JSON via `sendError()`, hiding raw SQL/stack traces.

---

## 3. Data Flow Diagrams (DFD)

### 3.1 DFD Level 0 — Context Diagram
```mermaid
flowchart LR
    Devotee["Devotee (USER)"]
    Priest["Vedic Purohit (PRIEST)"]
    Admin["Operations Admin (ADMIN)"]
    System(("PujaCircle<br/>Backend API<br/>(/api/v1)"))
    Brevo["Brevo Email API"]
    Cloudinary["Cloudinary Media"]
    IndiaPost["India Post API"]

    Devotee -->|"Register, Search Priests, Book Puja, Rate"| System
    System -->|"Available Slots, Booking Status, 4-Digit Code"| Devotee

    Priest -->|"Manage Services, Working Hours, Leaves, Complete Code"| System
    System -->|"Booking Requests, Schedule Grid, Profile Status"| Priest

    Admin -->|"Approve/Ban Priests, Suspend/Delete Users, Manage Catalog"| System
    System -->|"KPIs, Dossiers, Moderation Logs"| Admin

    System -->|"OTP & Booking Notifications"| Brevo
    System -->|"Upload / Delete Images"| Cloudinary
    System -->|"6-Digit PIN Lookup"| IndiaPost
```

### 3.2 DFD Level 1 — Core Subsystems & Data Stores
```mermaid
flowchart TB
    User(("External Actors<br/>(User / Priest / Admin)"))

    P1["1.0 Auth & OTP<br/>(auth.service)"]
    P2["2.0 Priest & Catalog<br/>(priest + catalog + geo)"]
    P3["3.0 Availability Engine<br/>(availability.service)"]
    P4["4.0 Booking & Rating<br/>(booking.service)"]
    P5["5.0 Admin Governance<br/>(admin.service)"]

    D1[("D1: users & otp_codes")]
    D2[("D2: priest_profiles &<br/>priest_services")]
    D3[("D3: puja_catalog")]
    D4[("D4: priest_availability_<br/>exceptions")]
    D5[("D5: addresses & bookings")]

    User <--> P1
    User <--> P2
    User <--> P3
    User <--> P4
    User <--> P5

    P1 <--> D1
    P1 --> D2
    P1 --> D5

    P2 <--> D2
    P2 <--> D3

    P3 <--> D2
    P3 <--> D4
    P3 --> D5

    P4 <--> D5
    P4 <--> D2
    P4 --> D3

    P5 <--> D1
    P5 <--> D2
    P5 <--> D5
```

### 3.3 DFD Level 2 — Booking Creation & Completion Flow (Process 4.0)
```mermaid
flowchart TD
    Req["POST /api/v1/bookings<br/>(priestId, priestServiceId, addressId, bookingDate, startTime)"]
    S1["4.1 Verify Address Ownership<br/>(addresses.id AND addresses.userId)"]
    S2["4.2 Verify Approved & Active Priest<br/>+ Service Area / District Match"]
    S3["4.3 Lock Authoritative Price<br/>(from priest_services where isActive = true)"]
    S4["4.4 Validate IST Time &<br/>12-Hour Advance Notice"]
    S5["4.5 Check Overlap & Availability<br/>(bookings + exceptions)"]
    S6["4.6 Insert PENDING Booking<br/>(PC-YYYY-XXXXXX)"]
    Notify["Async Email Dispatch<br/>(Brevo: Devotee + Priest)"]

    Req --> S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> Notify
```

---

## 4. Database Schema & Entity-Relationship Diagram (ERD)

All tables are defined in `backend/src/models/*.ts` and wired with Drizzle `relations()` in [models/index.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/models/index.ts):

```mermaid
erDiagram
    users ||--o| priest_profiles : "has profile (cascade)"
    users ||--o{ addresses : "owns (cascade)"
    users ||--o{ bookings : "books (set null)"
    priest_profiles ||--o{ priest_services : "offers (cascade)"
    priest_profiles ||--o{ priest_availability_exceptions : "schedules (cascade)"
    priest_profiles ||--o{ bookings : "fulfills (set null)"
    puja_catalog ||--o{ priest_services : "referenced by (cascade)"
    puja_catalog ||--o{ bookings : "categorizes (set null)"
    addresses ||--o{ bookings : "venue (set null)"

    users {
        uuid id PK
        varchar name
        varchar email UK
        varchar phone_number UK
        varchar password
        enum role "USER | PRIEST | ADMIN"
        enum account_status "ACTIVE | BANNED"
        text ban_reason
        text avatar_url
        timestamp created_at
    }

    priest_profiles {
        uuid id PK
        uuid user_id FK
        enum approval_status "PENDING | APPROVED | REJECTED"
        text rejection_reason
        integer experience_years
        text bio
        jsonb languages
        jsonb service_areas
        varchar city
        varchar state
        varchar pincode
        text profile_image_url
        numeric rating
        integer review_count
        time default_start_time
        time default_end_time
    }

    priest_services {
        uuid id PK
        uuid priest_id FK
        varchar service_name
        uuid puja_catalog_id FK
        boolean is_custom
        varchar category
        jsonb samagri_list
        integer price
        boolean is_active
    }

    puja_catalog {
        uuid id PK
        varchar name
        varchar slug UK
        varchar deity
        varchar category
        text description
        text cover_image
        jsonb intent_tags
        jsonb samagri_list
        jsonb steps
        integer duration_minutes
    }

    addresses {
        uuid id PK
        uuid user_id FK
        varchar house_no
        varchar street
        varchar locality
        varchar village_town
        varchar city
        varchar district
        varchar state
        varchar pincode
        boolean is_default
    }

    bookings {
        uuid id PK
        varchar booking_reference UK
        uuid user_id FK
        uuid priest_id FK
        uuid priest_service_id FK
        uuid puja_catalog_id FK
        uuid address_id FK
        varchar service_name
        integer service_price
        integer total_price
        varchar booking_date
        varchar start_time
        varchar end_time
        timestamp scheduled_date
        enum status "PENDING | CONFIRMED | REJECTED | CANCELLED | COMPLETED"
        enum payment_method "OFFLINE_CASH"
        enum payment_status "PENDING | PAID_OFFLINE"
        varchar completion_code
        integer rating
        text review
    }

    priest_availability_exceptions {
        uuid id PK
        uuid priest_id FK
        enum exception_type "BLOCK | CUSTOM_HOURS"
        boolean is_full_day
        timestamp start_at
        timestamp end_at
        varchar reason
    }

    otp_codes {
        uuid id PK
        varchar destination
        varchar code
        timestamp expires_at
        integer attempts
    }
```

### Indexing & Cascade Strategy
- **Cascade Deletes:** `priest_profiles`, `priest_services`, `priest_availability_exceptions`, and `addresses` cascade on parent delete.
- **Audit Preservation:** `bookings` uses `onDelete: 'set null'` on `userId`, `priestId`, `priestServiceId`, `pujaCatalogId`, and `addressId`, so deleting a user or priest preserves historical booking records.
- **Performance Indexes:** Indexed on `priest_profiles(approval_status, city)`, `priest_services(priest_id, puja_catalog_id)`, `priest_availability_exceptions(priest_id, start_at)`, `addresses(user_id)`, `otp_codes(destination)`, and `bookings(user_id, priest_id, status, booking_date)`.

---

## 5. UML Diagrams

### 5.1 UML Use Case Diagram
```mermaid
flowchart LR
    Devotee["👤 Devotee (USER)"]
    Priest["🧘 Vedic Purohit (PRIEST)"]
    Admin["🛡️ Operations Admin (ADMIN)"]

    subgraph API["PujaCircle Backend Capabilities"]
        UC1["Sign Up / Sign In / OTP / Password Reset"]
        UC2["Manage Profile & Saved Venues (Max 2)"]
        UC3["Search Approved Priests & View Muhurat Slots"]
        UC4["Create Booking (Server Price Lock + 12h Notice)"]
        UC5["View 4-Digit Completion Code & Rate Priest"]
        UC6["Configure Services, Working Hours & Leaves"]
        UC7["Accept / Reject / Complete Booking (4-Digit Code)"]
        UC8["Approve / Reject / Ban / Delete Priests & Users"]
        UC9["Manage Puja Catalog & Upload Media"]
    end

    Devotee --> UC1
    Devotee --> UC2
    Devotee --> UC3
    Devotee --> UC4
    Devotee --> UC5

    Priest --> UC1
    Priest --> UC6
    Priest --> UC7

    Admin --> UC1
    Admin --> UC8
    Admin --> UC9
```

### 5.2 UML Class Diagram (Controllers & Services)
```mermaid
classDiagram
    class AuthController {
        +login(req, res, next)
        +registerUser(req, res, next)
        +registerPriest(req, res, next)
        +getMe(req, res, next)
        +logout(req, res, next)
        +sendEmailOtp(req, res, next)
        +verifyEmailOtp(req, res, next)
        +forgotPassword(req, res, next)
        +resetPassword(req, res, next)
    }
    class BookingController {
        +getBookings(req, res, next)
        +createBooking(req, res, next)
        +getBookingById(req, res, next)
        +acceptBooking(req, res, next)
        +rejectBooking(req, res, next)
        +cancelBooking(req, res, next)
        +completeBooking(req, res, next)
        +submitRating(req, res, next)
    }
    class PriestController {
        +searchPriests(req, res, next)
        +getPriestById(req, res, next)
        +getMyProfile(req, res, next)
        +updatePriestProfile(req, res, next)
        +getPriestServices(req, res, next)
        +createPriestService(req, res, next)
        +updatePriestService(req, res, next)
        +togglePriestService(req, res, next)
        +deletePriestService(req, res, next)
    }
    class AvailabilityController {
        +markFullDayOff(req, res, next)
        +blockHours(req, res, next)
        +getCalendar(req, res, next)
        +getSlots(req, res, next)
    }
    class AdminController {
        +getDashboardStats(req, res, next)
        +getAllPriests(req, res, next)
        +approvePriest(req, res, next)
        +banPriest(req, res, next)
        +deletePriest(req, res, next)
        +getAllUsers(req, res, next)
        +suspendUser(req, res, next)
        +deleteUser(req, res, next)
    }

    AuthController --> AuthService
    BookingController --> BookingService
    BookingService --> AvailabilityService
    PriestController --> PriestService
    AvailabilityController --> AvailabilityService
    AdminController --> AdminService
```

### 5.3 UML Sequence Diagram — Booking Accept & 4-Digit Completion
```mermaid
sequenceDiagram
    autonumber
    actor D as Devotee
    actor P as Purohit
    participant API as Express API
    participant DB as PostgreSQL (Transaction)
    participant Mail as Brevo API

    P->>API: POST /api/v1/bookings/:id/accept
    API->>DB: BEGIN TX -> checkBookingOverlap()
    DB-->>API: No overlap
    API->>DB: UPDATE bookings SET status='CONFIRMED', completionCode=randomInt(1000,9999)<br/>WHERE id=$1 AND status='PENDING'
    DB-->>API: Updated 1 row -> COMMIT
    API-->>Mail: sendBookingConfirmedEmail (with 4-digit code to Devotee)
    API-->>P: 200 OK (BookingViewModel, completionCode hidden)

    D->>API: GET /api/v1/bookings/:id
    API-->>D: 200 OK (completionCode visible ONLY to Devotee)

    Note over D,P: Ceremony performed in person; Devotee pays cash Dakshina & shares code

    P->>API: POST /api/v1/bookings/:id/complete { completionCode }
    API->>DB: UPDATE bookings SET status='COMPLETED', paymentStatus='PAID_OFFLINE'<br/>WHERE id=$1 AND status='CONFIRMED'
    DB-->>API: Updated 1 row
    API-->>Mail: sendBookingCompletedEmail (review invite)
    API-->>P: 200 OK
```

### 5.4 UML State Machine — Booking Lifecycle
```mermaid
stateDiagram-v2
    [*] --> PENDING: createBooking() (Price locked from DB)
    PENDING --> CONFIRMED: acceptBooking() (Tx overlap check + 4-digit code)
    PENDING --> REJECTED: rejectBooking() (Reason required)
    PENDING --> CANCELLED: cancelBooking() (Devotee or Priest)
    CONFIRMED --> CANCELLED: cancelBooking() (Devotee, Priest, or Admin ban/delete)
    CONFIRMED --> COMPLETED: completeBooking() (4-digit completionCode verified)
    COMPLETED --> [*]: submitRating() (SQL AVG/COUNT updates priest_profiles)
    REJECTED --> [*]
    CANCELLED --> [*]
```

---

## 6. Complete Backend API Reference (`/api/v1`)

| Prefix | Route File | Endpoints & Guards |
| :--- | :--- | :--- |
| `/health` | [routes/index.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/index.ts) | `GET /` (public health check) |
| `/auth` | [auth.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/auth.routes.ts) | `POST /login`, `POST /register/user`, `POST /register/priest`, `GET /me` (`requireAuth`), `POST /logout`, `POST /otp/send-email`, `POST /otp/verify-email`, `POST /forgot-password`, `POST /reset-password` |
| `/users` | [user.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/user.routes.ts) | All `requireAuth`: `GET /profile`, `PUT /profile`, `POST /change-password` |
| `/addresses` | [address.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/address.routes.ts) | All `requireAuth`: `GET /`, `POST /`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/default` |
| `/priests` | [priest.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/priest.routes.ts) | Public: `GET /`, `GET /:id`, `GET /:id/services`, `GET /:id/working-hours`, `GET /:id/exceptions`. Protected (`requireAuth` + `requireApprovedPriest` with ownership check): `/me/profile`, `/me/services*`, `/me/working-hours`, `/me/exceptions*`, and `/:id/*` mutations |
| `/availability` | [availability.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/availability.routes.ts) | Public: `GET /calendar`, `GET /slots`. Protected (`requireAuth` + `requireApprovedPriest`): `POST /day-off`, `POST /block-hours` |
| `/bookings` | [booking.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/booking.routes.ts) | All `requireAuth`: `GET /`, `POST /`, `GET /:id`, `POST /:id/accept`, `POST /:id/reject`, `POST /:id/cancel`, `POST /:id/complete`, `POST /:id/rating` |
| `/catalog` | [catalog.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/catalog.routes.ts) | Public: `GET /`, `GET /:id`. Protected (`requireAuth` + `requireAdmin`): `POST /`, `PUT /:id`, `DELETE /:id` |
| `/geo` | [geo.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/geo.routes.ts) | Public: `GET /pincode/:pincode` |
| `/media` | [media.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/media.routes.ts) | `GET /signature`, `POST /upload`, `POST /upload-avatar`, `DELETE /delete` |
| `/admin` | [admin.routes.ts](file:///Users/subhajit/Developer/Development/pujaCircle/backend/src/routes/admin.routes.ts) | All `requireAuth` + `requireAdmin`: `/dashboard/stats`, `/bookings`, `/profile`, `/change-password`, `/priests*`, `/users*` |

---

## 7. Automated Testing (`backend/src/tests/availability.test.ts`)

Run via `npm run test` (`tsx src/tests/availability.test.ts`). Uses Node's built-in `node:assert/strict` with 8 passing unit tests:
1. `markDayOffSchema` valid & invalid date rejection
2. `blockHoursSchema` valid & inverted time window rejection
3. `Asia/Kolkata` IST timezone helpers (`parseISTDateTime`, `toISTDateString`, `toISTTimeString`)
4. `AvailabilityService.blockHours` inverted time window rejection
5. `GeoService` district token normalization & equivalence (`Calcutta` ↔ `Kolkata`, `Gurgaon` ↔ `Gurugram`)
6. `stripPinPrefix` service area formatting
7. `slotsQuerySchema` & `priestFilterParamsSchema` UUID validation
8. `createBookingSchema` validation

# PujaCircle — Frontend Architecture & Engineering Documentation

> **Stack:** React 19 + TypeScript (Strict Mode) + Vite 6 + Tailwind CSS v4 + `@base-ui/react` + React Router v7 + Zustand + React Hook Form + Zod + Axios + Framer Motion + Sonner  
> **Entrypoints:** [index.html](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/index.html) → [main.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/main.tsx) → [App.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/App.tsx) → [app-router.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/routes/app-router.tsx)

---

## 1. Why We Chose This Frontend Stack & Architecture

| Choice | What It Does | Why We Used It (Instead of Alternatives) |
| :--- | :--- | :--- |
| **React 19 + Vite 6 + TypeScript** | Component UI, fast HMR dev server, Rollup production bundling | Fast startup, clean `@/*` path aliases, and strict typechecking (`noUnusedLocals`, `noUnusedParameters`). |
| **Tailwind CSS v4 (`@theme` in `index.css`)** | Utility-first styling with CSS-variable design tokens | Single-file theme control (`brand-maroon`, `brand-gold`, `brand-ivory`, `success`, `warning`, `info`) with zero runtime CSS-in-JS overhead. |
| **`@base-ui/react` + Lucide Icons** | Accessible headless primitives (Dialog, Select, Tabs, Sheet, Dropdown) | Keyboard navigation, focus trapping, and ARIA semantics out of the box while keeping full Tailwind styling control. |
| **React Router v7 (`createBrowserRouter`)** | Declarative nested layouts, lazy-loaded pages, and route guards | Splits all 28 page components via `React.lazy()` so initial load stays fast (~378.5 kB main chunk). |
| **Zustand (`auth.store.ts`)** | Lightweight global auth state (`user`, `isAuthenticated`, `isInitialized`) | Far simpler than Redux for a single global client state slice; works directly inside Axios interceptors via `useAuthStore.getState()`. |
| **React Hook Form + Zod** | Form state management & schema validation | Minimal re-renders on large forms and declarative Zod error messages shared cleanly with `@hookform/resolvers/zod`. |
| **Axios (`api/client.ts`) + `ApiError`** | Centralized HTTP client with `withCredentials: true` and 401 eviction | Automatically attaches cookies/Bearer token, unwraps `response.data`, preserves HTTP status via `ApiError`, and sanitizes error messages. |
| **Framer Motion (`MotionProvider.tsx`)** | Subtle page/modal transitions with reduced-motion support | Clean micro-interactions (`puja-card-lift`, modal transitions) respecting OS accessibility preferences. |

---

## 2. System Design & Client Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser Runtime"]
        HTML["index.html<br/>(Google Fonts: Lora, Plus Jakarta Sans, Noto Sans Devanagari)"]
        MAIN["main.tsx + index.css<br/>(Tailwind v4 @theme Tokens)"]
        APP["App.tsx<br/>(ErrorBoundary → MotionProvider → checkSession())"]
    end

    subgraph Routing["Routing & Workspace Isolation (app-router.tsx)"]
        PUB["PublicRouteGuard + PublicLayout<br/>(Marketing, Auth, Devotee Portal)"]
        PRIEST["PriestRouteGuard + PriestLayout<br/>(DashboardSidebarShell)"]
        ADMIN["AdminRouteGuard + AdminLayout<br/>(DashboardSidebarShell)"]
    end

    subgraph StateAndHooks["State, Hooks & API Layer"]
        STORE["useAuthStore (Zustand)<br/>user • isAuthenticated • isInitialized"]
        HOOKS["Custom Hooks<br/>usePincodeLookup (AbortController)"]
        API["Domain API Modules (api/*.ts)<br/>auth • booking • priest • user • address • catalog • admin • geo • media"]
        CLIENT["apiClient (Axios)<br/>Request Bearer Cookie + 401 Eviction + ApiError"]
    end

    BACKEND["Express Backend API<br/>(/api/v1)"]

    HTML --> MAIN --> APP --> Routing
    Routing --> STORE
    Routing --> HOOKS --> API --> CLIENT --> BACKEND
    STORE --> API
```

---

## 3. Data Flow Diagrams (DFD)

### 3.1 DFD Level 0 — Frontend Context
```mermaid
flowchart LR
    Visitor["Guest / Devotee / Priest / Admin"]
    SPA(("PujaCircle<br/>React 19 SPA"))
    API["Express Backend (/api/v1)"]
    BrowserStorage["Browser Cookies & localStorage<br/>(pc_token / access_token)"]

    Visitor -->|"UI Clicks, Forms, File Picks"| SPA
    SPA -->|"Rendered Pages, Toasts, Modals"| Visitor
    SPA <-->|"JSON over HTTPS (withCredentials)"| API
    SPA <-->|"Session Cookie Read / Clear"| BrowserStorage
```

### 3.2 DFD Level 1 — Frontend Data & State Flow
```mermaid
flowchart TB
    UI["Pages & Feature Components<br/>(pages/*, components/*)"]
    Forms["React Hook Form + Zod<br/>(schemas/*.ts)"]
    Hooks["Custom Hooks<br/>(usePincodeLookup)"]
    Store["Zustand Store<br/>(auth.store.ts)"]
    ApiLayer["API Modules<br/>(api/*.ts)"]
    Client["Axios apiClient + ApiError<br/>(api/client.ts)"]
    Errors["errorHandler.ts + Sonner Toast"]

    UI --> Forms --> ApiLayer
    UI --> Hooks --> ApiLayer
    UI <--> Store
    Store <--> ApiLayer
    ApiLayer --> Client
    Client -->|"Errors"| Errors -->|"User-Friendly Toast"| UI
```

### 3.3 DFD Level 2 — Startup Session & Protected Navigation
```mermaid
flowchart TD
    Mount["App.tsx Mounts"] --> CheckCookie{"hasAuthCookie()?<br/>(lib/cookies.ts)"}
    CheckCookie -->|"No"| SetAnon["isInitialized = true<br/>isAuthenticated = false"]
    CheckCookie -->|"Yes"| CallMe["GET /api/v1/auth/me"]
    CallMe -->|"200 OK { user }"| SetUser["user = data.user<br/>isAuthenticated = true<br/>isInitialized = true"]
    CallMe -->|"401 ApiError"| ClearCookie["removeAuthTokenCookie()<br/>isAuthenticated = false<br/>isInitialized = true"]
    CallMe -->|"Network / Cold Start Error"| KeepCookie["Keep cookie intact<br/>isInitialized = true"]
```

---

## 4. Routing & Workspace Isolation

All 28 pages are lazy-loaded in [app-router.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/routes/app-router.tsx) via `LazyPage` (`Suspense` + `LoadingSpinner`), with a top-level `ErrorBoundary` in [App.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/App.tsx) and `RouteErrorElement` on every route branch.

| Workspace | Guard | Layout | Routes |
| :--- | :--- | :--- | :--- |
| **Public & Guest Auth** | `PublicRouteGuard` + `GuestOnlyRoute` | `PublicLayout` (`Navbar` + `Footer`) | `/`, `/about`, `/contact`, `/user/login`, `/user/register`, `/user/forgot-password`, `/user/reset-password`, `/user/verify-email`, `/priest/login`, `/priest/register`, `/priest/forgot-password`, `/priest/reset-password`, `/priest/verify-email`, `/admin/login` |
| **Devotee Portal (`USER`)** | `UserRouteGuard` | `PublicLayout` | `/user/home`, `/priests`, `/priests/:id`, `/user/bookings`, `/user/bookings/:id`, `/user/addresses`, `/user/profile` (+ convenience redirects `/bookings`, `/addresses`, `/profile`, `/user/priests/:id`) |
| **Priest Workspace (`PRIEST`)** | `PriestRouteGuard` | `PriestLayout` (`DashboardSidebarShell`) | `/priest/dashboard`, `/priest/services`, `/priest/availability`, `/priest/bookings`, `/priest/bookings/:id`, `/priest/profile`, `/priest/pending-approval` (auto-enforced when `approvalStatus !== 'APPROVED'`) |
| **Admin Console (`ADMIN`)** | `AdminRouteGuard` | `AdminLayout` (`DashboardSidebarShell`) | `/admin/dashboard`, `/admin/priests`, `/admin/priests/:id`, `/admin/users`, `/admin/users/:id`, `/admin/catalog`, `/admin/profile` |

---

## 5. UML Diagrams

### 5.1 UML Use Case Diagram (Frontend Portals)
```mermaid
flowchart LR
    Guest["Guest Visitor"]
    Devotee["Devotee (USER)"]
    Priest["Purohit (PRIEST)"]
    Admin["Admin (ADMIN)"]

    subgraph SPA["Frontend Portals"]
        F1["Landing, About, Contact & Role-Based Login/Register"]
        F2["Search Priests by PIN/Locality & Pick Muhurat Slot"]
        F3["Manage Saved Addresses & View 4-Digit Completion Code"]
        F4["Manage Priest Services, Working Hours & Calendar Blackouts"]
        F5["Accept / Reject / Complete Ceremonies via Modal"]
        F6["Vet Priests, Moderate Users & Manage Puja Catalog"]
    end

    Guest --> F1
    Devotee --> F2
    Devotee --> F3
    Priest --> F4
    Priest --> F5
    Admin --> F6
```

### 5.2 UML Component & Module Dependency Diagram
```mermaid
classDiagram
    class App {
        +useEffect checkSession()
    }
    class AppRouter {
        +PublicLayout
        +PriestLayout
        +AdminLayout
    }
    class RoleRouteGuard {
        +UserRouteGuard
        +PriestRouteGuard
        +AdminRouteGuard
    }
    class AuthStore {
        +user: AuthUser | null
        +isAuthenticated: boolean
        +isInitialized: boolean
        +login(credentials)
        +logout()
        +checkSession()
    }
    class ApiClient {
        +apiClient: AxiosInstance
        +ApiError
    }
    class UsePincodeLookup {
        +locations: PincodeLocation[]
        +isSearching: boolean
        +lookup(pin)
        +reset()
    }

    App --> AppRouter
    App --> AuthStore
    AppRouter --> RoleRouteGuard
    RoleRouteGuard --> AuthStore
    AuthStore --> ApiClient
    UsePincodeLookup --> ApiClient
```

### 5.3 UML Sequence Diagram — Priest Search with `AbortController`
```mermaid
sequenceDiagram
    autonumber
    actor D as Devotee
    participant Page as PriestListingPage
    participant API as priestApi.getPriests
    participant Net as Axios (apiClient)

    D->>Page: Types search query / changes filter
    Page->>Page: Debounce 250ms & abort previous AbortController
    Page->>API: getPriests(filters, { signal })
    API->>Net: GET /api/v1/priests (with AbortSignal)
    alt User types again before response
        Page->>Net: controller.abort()
        Net-->>Page: ERR_CANCELED (ignored cleanly)
    else Response arrives
        Net-->>API: 200 OK Priest[]
        API-->>Page: Render updated PriestCard list
    end
```

### 5.4 UML Sequence Diagram — Registration with Email OTP Verification
```mermaid
sequenceDiagram
    autonumber
    actor U as New User / Priest
    participant Page as RegisterPage
    participant Hook as usePincodeLookup
    participant Auth as authApi
    participant Store as useAuthStore

    U->>Page: Step 1 — Fill name, phone, email, password
    Page->>Auth: POST /auth/otp/send-email
    alt res.success === false
        Auth-->>Page: { success: false, message }
        Page-->>U: Show error banner (stay on Step 1)
    else res.success === true
        Page-->>U: Advance to Step 2 (6-digit OTP)
        U->>Page: Step 2 — Enter 6-digit OTP
        Page->>Auth: POST /auth/otp/verify-email
        Auth-->>Page: Advance to Step 3
        U->>Page: Step 3 — Enter 6-digit PIN code
        Page->>Hook: lookup(pincode)
        Hook-->>Page: Populate locality / city / state
        U->>Page: Submit Registration
        Page->>Auth: POST /auth/register/user (or /priest)
        Auth-->>Store: setUser() / redirect
    end
```

---

## 6. Design System & Typography (`frontend/src/index.css`)

All brand colors, status colors, surfaces, and fonts are centralized in [index.css](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/index.css) using Tailwind v4 `@theme` and CSS custom properties:

- **Typography:**
  - `--font-sans`: `'Plus Jakarta Sans'`, `'Noto Sans Devanagari'`, system sans-serif (weights `400`, `500`, `600`, `700` loaded in [index.html](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/index.html))
  - `--font-serif` / `--font-heading`: `'Lora'`, `'Noto Sans Devanagari'`, Georgia, serif (weights `500`, `600`, `700`)
  - `--font-mono`: Standard monospace stack for booking references & verification codes
- **Brand Color Tokens (`:root` + `@theme`):**
  - `--brand-maroon` (`#780016`), `--brand-maroon-hover` (`#600012`), `--brand-maroon-deep` (`#45000C`), `--brand-crimson` (`#991B1B`)
  - `--brand-gold` (`#C59A3F`), `--brand-gold-deep` (`#B45309`)
  - `--background` / `--brand-ivory` (`#FAF7F2`), `--surface` (`#FFFFFF`), `--surface-alt`
  - Semantic status tokens: `--success`, `--warning`, `--danger`, `--info` (plus `-foreground` pairs)
- **Brand Logo & Spinner:** [PujaCircleLogo.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/components/common/PujaCircleLogo.tsx) and [LoadingSpinner.tsx](file:///Users/subhajit/Developer/Development/pujaCircle/frontend/src/components/common/LoadingSpinner.tsx) consume CSS variables (`hsl(var(--brand-*))`) directly in SVG fills/strokes.

---

## 7. Frontend Directory Overview

```
frontend/src/
├── api/            # Domain API modules (auth, booking, priest, user, address, catalog, admin, geo, media) + client.ts (ApiError)
├── components/
│   ├── admin/      # Approval tables, user moderation dialogs, catalog modal, priest dossier header
│   ├── auth/       # AuthLoginForm, AuthRoleTabs, AuthShowcasePanel, OtpVerificationCard, Forgot/ResetPasswordCard
│   ├── booking/    # MuhuratSlotPicker, BookingSummaryCard, BookingTimelineCard, RatingModal, CancelBookingDialog
│   ├── common/     # Route guards, ErrorBoundary, RouteErrorElement, CountdownTimer, PujaCircleLogo, LoadingSpinner
│   ├── layout/     # PublicLayout, PriestLayout, AdminLayout, DashboardSidebarShell, Navbar, Footer
│   ├── legal/      # TermsModal, PrivacyModal, CookiesModal
│   ├── priest/     # PriestCard, AvailabilityCalendarMatrix, AvailabilitySelectedDayPanel, PriestBasicInfoForm
│   └── ui/         # Accessible @base-ui/react + Tailwind primitives (button, dialog, sheet, select, tabs, table)
├── hooks/          # Custom hooks (usePincodeLookup.ts)
├── lib/            # config.ts, constants.ts, cookies.ts, errorHandler.ts, availabilityUtils.ts, utils.ts
├── motion/         # Framer Motion transition variants
├── pages/          # 28 lazy-loaded route pages across public/, auth/, user/, priest/, admin/
├── routes/         # app-router.tsx (code-split routes + workspace guards)
├── schemas/        # Zod form validation schemas
├── store/          # auth.store.ts (Zustand session state)
└── types/          # Domain TypeScript interfaces (admin, address, api, auth, booking, catalog, priest, user)
```

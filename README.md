# TSL Sustainability and TSL Academy Platform

Enterprise web platform, real-time content management system, executive training and event lifecycle suite, outbound email anti-abuse architecture, certificate verification portal, and dynamic AI-discoverable service layer for **TSL Sustainability Ltd** and **TSL Academy** (Accra, Ghana), engineered by **SectorFusion Enterprise** (`BN555610525`, GRA TIN `P0062456873`).

---

## 1. System Overview

This platform replaces the legacy static PHP template previously hosted at `tslsustainability.com` and disconnected external registration pages with a unified, database-backed TypeScript web application hosted on Supabase PostgreSQL 17 and edge serverless APIs. Every public content block, event payment rule, navigation structure, crawler policy, and media asset is administered in real time without code changes.

| Architectural Pillar | Production Scope and Operational Capabilities |
| :--- | :--- |
| Real-Time CMS Public Website and Security Hygiene | Dynamic public platform covering Home, About and Leadership, 9 ESG and Sustainability Advisory Services, ESG and ICAG IFRS S1/S2 Knowledge Hub, TSL Academy Executive Programmes, Events, Insights and Technical Memos, Media Galleries, 24 crawlable Career Openings, Public Certificate Verification (`/verify`), Legal and Accessibility routes (`/privacy`, `/cookies`, `/terms`, `/accessibility`), and Consultation/RFP Intake (`/contact`). Ten core CMS tables publish to Supabase Realtime for live updates without page reload. Public navigation chrome contains zero visible Admin Portal links; staff access `/admin` directly by URL. |
| Event and TSL Academy Lifecycle Operations | Individual and multi-delegate corporate group bookings with authoritative server-side fee calculation (regular, early-bird/seasonal, and 3+ delegate 10% group discounts), per-event configurable payment modes (Online + Invoice, Invoice-Only, and Complimentary/Free), Paystack/Hubtel/Flutterwave/Stripe and Bank Transfer proforma settlement, RFC 5545 `/calendar.ics` subscription feed and email `.ics` attachments, scannable QR tickets, printable physical lanyard name badges, camera/manual QR check-in attendance logs with undo history, configurable completion certificates with PDF export, and public credential verification. |
| Outbound Email Anti-Abuse and Provider Protection | Hardened public form gateway (`POST /api/public-submit`) enforcing mandatory dual-mode CAPTCHA (automatic Cloudflare Turnstile with server-issued single-use cryptographic SVG arithmetic fallback), off-screen honeypots, minimum form-fill timing, persistent PostgreSQL rate limiting, disabled automated replies to unverified external form submitters, a fail-closed Admin Master Outbound Email Kill Switch, daily send caps, and a queryable security audit log. |
| Supabase Storage WebP Media Pipeline | Dedicated public `tsl-media` Storage bucket protected by Staff-only write RLS policies hosting all migrated brand, team, event, academy, service, news, and gallery assets as optimized WebP (zero legacy external image hotlinks), bespoke realistic editorial imagery, and live browser-side WebP conversion across all Admin single-image and batch Gallery uploaders. |
| Enterprise Admin Console and Interactive RBAC | Direct-URL administrative console (`/admin`) across 13 operational modules enforcing 8 database-backed RBAC roles (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`) and 25 granular permissions. Includes an Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix with permanent `super_admin` and last-super-admin triggers, self-service password and invite onboarding flows, standardized paginated data tables with bulk actions, universal accessible `<ConfirmDialog>` confirmations, Maintenance Mode, and Act 843 / WCAG 2.2 AA compliance tooling. |
| Dynamic Admin-Driven SEO, AI Discovery and Social OG | Live database-backed `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, Streamable-HTTP MCP server (`/api/mcp` with 9 live tools including `list_leadership_and_staff`), A2A Agent Card, UCP commerce catalog, Edge Bot/Social/Markdown renderer (`/api/render`) with `Person` JSON-LD and item-specific `og:image` tags falling back to `brand/tsl-og-default.webp`, browser WebMCP (`navigator.modelContext`), and PostgreSQL hybrid full-text plus trigram search. |

---

## 2. Technology Stack and Repository Layout

| Layer | Technologies and Runtime Controls |
| :--- | :--- |
| Frontend Application | Vite 6, React 19, TypeScript 5.9 (strict), Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, `lucide-react`, `qrcode`, `html5-qrcode`, `jsPDF`. |
| Serverless Edge API Layer | Vercel Node Functions (`api/**/*.ts`) with `zod` schema validation, server-only Supabase admin client (`SUPABASE_SECRET_KEY` isolated exclusively to server runtimes), fail-closed outbound mail guard, and RFC 5545 `.ics` generator. |
| Database, Storage and Realtime | PostgreSQL 17 on Supabase (`supabase/migrations/001` through `008`) comprising 35 public tables with Row-Level Security enabled on 100% of tables, zero unindexed foreign keys, 3 `security_invoker = true` views isolating provider secrets, weighted `tsvector` + `pg_trgm` hybrid search, `check_media_references()` dependency RPC, `tsl-media` Storage bucket, and 10 Realtime-published CMS tables. |

```text
.
├── api/
│   ├── _lib/
│   │   ├── antiAbuse.ts         # Fail-closed email guard, Turnstile + SVG CAPTCHA, Postgres rate limits
│   │   ├── ics.ts               # RFC 5545 iCalendar (.ics) serializer for feeds and email attachments
│   │   ├── staffDirectory.ts    # Shared public leadership & staff directory loader (zero private PII)
│   │   ├── supabase.ts          # Server-only Supabase admin client, JWT/RBAC permission verifier, 1 MB cap, Zod helpers
│   │   └── unsubscribeToken.ts  # Stateless HMAC-SHA256 signed email/SMS opt-out tokens and masking helpers
│   ├── admin-users.ts           # Staff user lifecycle, role editor, batch role assignment, permission matrix
│   ├── calendar.ts              # Public /calendar.ics live subscription feed and single-event downloads
│   ├── captcha.ts               # GET /api/captcha (auto-selects Cloudflare Turnstile or cryptographic SVG math)
│   ├── consent.ts               # Ghana Act 843 cookie consent ledger and accessibility feedback intake
│   ├── llms.ts                  # Dynamic /llms.txt and /llms-full.txt (including leadership/staff directory)
│   ├── mcp.ts                   # Streamable-HTTP JSON-RPC 2.0 MCP server (9 tools) + /.well-known manifests
│   ├── notifications.ts         # Fail-closed email/SMS dispatcher, RFC 8058 headers, feature-phone PIN SMS, anti-abuse API
│   ├── payments.ts              # Per-event payment enforcement + Paystack, Hubtel, Flutterwave, Stripe, Bank Transfer
│   ├── public-submit.ts         # Hardened anti-abuse submission gateway for all 7 public forms
│   ├── render.ts                # Edge bot/social/Markdown renderer (item-specific og:image + Person/Event JSON-LD)
│   ├── robots.ts                # Dynamic Admin-governed /robots.txt endpoint (RFC 9309 compliant)
│   ├── sitemap.ts               # Live database-driven /sitemap.xml endpoint
│   ├── ucp.ts                   # Universal Commerce Protocol discovery and live catalog
│   └── unsubscribe.ts           # RFC 8058 one-click email/SMS opt-out & CAPTCHA-protected self-service endpoint
├── docs/                        # Forensic audit & TRD, formal proposal (.md/.docx), and research dossiers
├── public/                      # Self-hosted latin WOFF2 fonts (/fonts/*), static assets, and Netlify _redirects parity file
├── scripts/                     # Migration runner, admin bootstrap, WebP storage migrator, DB/API test suites, DOCX builder
├── src/
│   ├── components/
│   │   ├── admin/               # AdminDataTable, AdminDialog, ConfirmDialog, AdminImageUploader, AdminMultiImageUploader
│   │   ├── ads/                 # Five-placement real-time AdCampaignEngine
│   │   ├── events/              # EventRegistrationModal (3 payment modes) and CalendarSyncMenu
│   │   ├── layout/              # Navbar, Footer, CookieConsent, AccessibilityPanel, SearchModal, MaintenanceGate
│   │   ├── sections/            # Modular public page sections, dialogs, and certificate scanner
│   │   └── ui/                  # WCAG 2.2 AA primitives and reusable PublicFormGuard CAPTCHA/honeypot component
│   ├── context/                 # Real-time CmsContext subscribing to Supabase Realtime
│   ├── lib/                     # Supabase browser client, mediaUpload.ts WebP converter, mediaDefaults.ts, SEO, WebMCP
│   ├── pages/
│   │   ├── admin/               # Lazy-loaded AdminRouter, auth/password recovery views, and 13 operational modules
│   │   └── public/              # Public website routes including legal, accessibility, and certificate verification
│   └── styles/                  # WCAG-calibrated design tokens (tokens.css) and Tailwind v4 / print rules (index.css)
├── supabase/migrations/         # Idempotent checksum-tracked SQL migrations (001 through 008)
├── vercel.json                  # Production rewrites, dynamic /robots.txt, bot/Markdown routing, security & CORS headers
└── netlify.toml                 # Netlify build, redirects, and security/CORS header parity
```

---

## 3. Local Development Setup

### Prerequisites

Ensure Node.js `>= 20.0.0` (verified on Node 24 LTS), npm, and Python 3.10+ (for proposal DOCX generation and storage migration utilities) are installed, with access to the target Supabase project.

### Installation and Local Execution

1. Copy `.env.example` to `.env.local` and supply your Supabase project URL, publishable key, server secret key, PostgreSQL connection strings, and optional provider or Turnstile keys. Never commit `.env.local`.
2. Install pinned project dependencies:

   ```bash
   npm install
   ```

3. Start the Vite development server (local middleware proxies `/api/*`, `/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, and `/.well-known/*`):

   ```bash
   npm run dev
   ```

4. Run strict TypeScript validation and production bundling:

   ```bash
   npm run typecheck
   npm run build
   ```

### Environment Variable Separation

Only variable names defined in `.env.example` are referenced here; never embed real secrets or passwords in tracked files.

| Variable Group (`.env.example`) | Operational Role | Runtime Exposure |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VITE_PAYSTACK_PUBLIC_KEY`, `VITE_TURNSTILE_SITE_KEY` | Browser Supabase client, Realtime channels, client Paystack checkout key, and optional Cloudflare Turnstile public site key | Browser bundle (public keys only) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, `SITE_URL` | Serverless API handlers (`api/**/*.ts`), JWT/RBAC verification, and server-side storage/database operations | Server-only |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` | Server-side Cloudflare Turnstile verification (when both secret and site key are set, Turnstile activates automatically; otherwise server-issued cryptographic SVG arithmetic CAPTCHA runs) | Server-only (`TURNSTILE_SECRET_KEY`) |
| `DATABASE_URL`, `DIRECT_URL`, `SESSION_POOLER_URL` | Idempotent SQL migration execution and PostgreSQL verification harness (`scripts/*.mjs`) | Local / CI server-only |
| `DEFAULT_PAYMENT_PROVIDER`, `PAYSTACK_*`, `HUBTEL_*`, `FLUTTERWAVE_*`, `STRIPE_*` | Fallback payment gateway credentials when not overridden in Admin System Configuration (`payment_providers.secret_config`) | Server-only |
| `DEFAULT_EMAIL_PROVIDER`, `EMAIL_FROM_*`, `BREVO_API_KEY`, `BREVO_SMTP_*`, `BREVO_SENDER_*`, `RESEND_API_KEY`, `SMTP_*` | Fallback transactional email and Brevo SMTP relay credentials (`smtp-relay.brevo.com:587`) | Server-only |
| `DEFAULT_SMS_PROVIDER`, `SMS_DEFAULT_SENDER_ID`, `ARKESEL_API_KEY`, `HUBTEL_SMS_*`, `MNOTIFY_API_KEY`, `TWILIO_*` | Fallback Ghana and international SMS gateway credentials | Server-only |
| `TSL_ADMIN_EMAIL`, `TSL_ADMIN_PASSWORD`, `TSL_BOOTSTRAP_ADMIN_EMAIL`, `TSL_BOOTSTRAP_ADMIN_PASSWORD` | Local super-administrator bootstrap and automated API verification harness credentials | Local / CI server-only |

---

## 4. Database Migrations, Media Migration and Verification

All migrations (`001_initial_schema.sql` through `008_media_refs_optout_passpin.sql`) are checksum-tracked and idempotent.

```bash
# 1. Apply SQL migrations 001 through 008 and reload PostgREST schema cache
node scripts/apply-migrations.mjs

# 2. Ensure the initial super_admin account exists in Supabase Auth and public.user_profiles
node scripts/bootstrap-admin.mjs

# 3. (Optional) Re-sync server provider secrets from .env.local into database secret_config
node scripts/sync-provider-secrets.mjs

# 4. Verify all 35 public tables, RLS policies, zero unindexed FKs, Realtime, views, tsl-media bucket, and RPCs
node scripts/verify-db.mjs

# 5. Execute end-to-end live verification of all serverless API endpoints against Supabase
node scripts/test-api-endpoints.mjs
```

---

## 5. Outbound Email Anti-Abuse and Provider Protection Architecture

Public websites that automatically transmit confirmation emails to unverified addresses submitted through open web forms face an acute operational risk: automated spam bots exploit contact, newsletter, inquiry, and registration forms to trigger high-volume backscatter messages toward third-party inboxes, leading rapidly to SMTP, Private Email, or Brevo account suspension and domain reputation damage on `tslsustainability.com`.

The platform neutralizes this attack surface through four coordinated defense layers implemented across `supabase/migrations/007_anti_abuse_and_event_payments.sql`, `api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `api/notifications.ts`, and `src/components/ui/PublicFormGuard.tsx`:

| Defense Layer | Technical Control and Database Backing |
| :--- | :--- |
| Zero Automated Outbound Replies to Unverified Submitters | `public.email_anti_abuse_settings` defaults `disable_unverified_external_replies = true`. Every public submission routed through `POST /api/public-submit` writes cleanly to PostgreSQL without triggering an automatic reply email to the unverified submitter address. External emails (such as workshop receipts, QR tickets, and `.ics` invites) fire strictly after a cryptographically verified online payment (`payment_status = 'paid'` verified server-side) or an explicit authenticated staff action in `/admin`. |
| Mandatory Dual-Mode CAPTCHA Across All 7 Public Forms | Contact/Advisory/RFP inquiries (`ContactPage`), TSL Academy inquiries (`AcademyInquiryDialog`), interactive ad callback requests (`AdCampaignEngine`), career applications (`CareerApplicationDialog`), newsletter sign-ups (`HomePage` and `Footer`), accessibility feedback (`AccessibilityStatementPage`), and event registrations (`EventRegistrationModal`) embed `<PublicFormGuard>` backed by `GET /api/captcha`. When `TURNSTILE_SECRET_KEY` and a Turnstile site key are present, Cloudflare Turnstile activates automatically. When Turnstile keys are absent, the server automatically issues a single-use cryptographic SVG arithmetic challenge persisted in `public.captcha_challenges` (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic `used_at` redemption, zero `anon`/`authenticated` table access). |
| Honeypot, Fill-Timing and Persistent Rate Limiting | `verifyPublicFormGuard` inspects an off-screen honeypot input (`company_website_url`), rejects sub-human submissions completed faster than `min_form_fill_ms` (default 2,500 ms), and enforces sliding-window IP-hash rate limits persisted in `public.form_rate_limits` (default 5 submissions per 15-minute window per form type, returning HTTP 429 on breach). |
| Fail-Closed Outbound Mail Guard, Kill Switch and Audit Trail | Every outbound send in `api/notifications.ts` passes through `assertOutboundEmailAllowed`. If `email_anti_abuse_settings` cannot be queried, the guard fails closed and blocks transmission. Super administrators and administrators control a Master Outbound Email On/Off Kill Switch (`outbound_email_enabled`, guarded by `<ConfirmDialog>` and a prominent live operational/paused status banner) plus a configurable `daily_outbound_email_cap` (default 250/day) inside `/admin/system?tab=anti-abuse`. Every blocked or allowed anti-abuse event is recorded in `public.email_anti_abuse_logs` with event-type, form-type, and date-range filters plus CSV export. |

---

## 6. Supabase Storage WebP Media Pipeline and Live Client-Side Conversion

Migration `006_storage_buckets.sql` provisions the dedicated public `tsl-media` Supabase Storage bucket (15 MB object limit; permitted MIME types `image/webp`, `image/jpeg`, `image/png`, `image/avif`, `image/svg+xml`, `application/pdf`) governed by four explicit RLS policies on `storage.objects`: public read (`tsl_media_public_select`) and authenticated staff write (`tsl_media_staff_insert`, `tsl_media_staff_update`, `tsl_media_staff_delete` covering `super_admin`, `admin`, `content_manager`, `event_coordinator`, and `marketing_officer`).

All 49 legacy external images previously hotlinked from `tslsustainability.com` and `eventregistration.online`, the generated 1200x630 branded OpenGraph card (`brand/tsl-og-default.webp`), and 6 bespoke realistic Accra ESG editorial photographs (covering Scope 1 & 2 GHG industrial accounting, ISSA 5000 boardroom assurance, Accra green finance, supply chain ESG assessment, IFRS virtual clinics, and the ICAG 2027/2028 roadmap briefing)—56 verified `image/webp` assets in total—are hosted inside `tsl-media` across logical folders (`brand/`, `team/`, `services/`, `academy/`, `events/`, `news/`, `gallery/`, `ads/`, `badges/`, `certificates/`). Zero legacy external image URLs remain in database records, SQL seed migrations, or source code.

For ongoing publishing, `src/lib/mediaUpload.ts` converts JPEG, PNG, AVIF, and GIF files directly inside the administrator's browser to aspect-preserved WebP (with lossless pass-through for SVG vectors) before uploading to `tsl-media` and reporting byte savings. All image fields across the Admin Console use `<AdminImageUploader>` (global logos, default OG image, CMS sections, services, academy programmes, news covers, event flyers, badge and certificate logos, and ad creatives), while Gallery albums support concurrent multi-photo WebP batch ingestion via `<AdminMultiImageUploader>` with audit logging.

---

## 7. Per-Event Configurable Registration and Payment Modes

Migration `007_anti_abuse_and_event_payments.sql` extends `public.events` with four payment governance columns (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, and `payment_instructions`), configurable per event inside `/admin/events` (`EventsOperationsManager`) and enforced end-to-end across `create_event_registration`, `api/payments.ts`, `EventDetailPage`, and `EventRegistrationModal`.

| Registration Mode | Event Columns | Checkout and Server Enforcement Behaviour |
| :--- | :--- | :--- |
| Online Payment and Proforma Invoice | `require_payment = true`, `online_payment_enabled = true` | Displays active online gateways (optionally restricted to `allowed_payment_providers`) alongside Bank Transfer / Corporate Proforma Invoice and custom `payment_instructions`. Online payment verification triggers receipt and `.ics` confirmation. |
| Invoice / Bank Transfer Only | `require_payment = true`, `online_payment_enabled = false` | Hides online payment gateways in the registration modal and coerces `payment_provider = 'bank_transfer'` inside `create_event_registration` and `api/payments.ts`. Displays corporate proforma invoice instructions for Finance Officer reconciliation. |
| Complimentary / Free Registration | `require_payment = false` | Switches `EventRegistrationModal` to a streamlined 2-step flow (delegate roster + CAPTCHA straight to confirmed QR pass, badge reference, and calendar sync). Sets `unit_price = 0`, `total_amount = 0`, `payment_status = 'waived'`, `status = 'confirmed'`, and `payment_provider = 'free_registration'`. |

---

## 8. Dynamic Admin-Driven SEO, AI Discovery, Social OG Sharing and Staff Directory

All machine-readable search, social preview, calendar, and AI-agent endpoints pull live published data directly from Supabase PostgreSQL, incorporating Admin-managed Services, TSL Academy programmes, Events (including payment mode), Insights/News, Gallery albums, Careers, and the Leadership/Staff directory (sourced from live `about/team` CMS records and public staff role metadata without exposing private email addresses or auth PII).

| Public Endpoint | Handler | Content Type | Live Database Capabilities |
| :--- | :--- | :--- | :--- |
| `/robots.txt` | `api/robots.ts` | `text/plain` | Dynamic crawler policy governed from `/admin/cms?tab=settings` (`seo_defaults.robots_allow_ai_bots` and `robots_extra_disallow`), canonical host, `/sitemap.xml` and `/llms.txt` directives, and permanent `/admin/` and `/api/admin-*` disallows. |
| `/sitemap.xml` | `api/sitemap.ts` | `application/xml` | Live XML sitemap covering core routes, CMS-managed pages, and all published services, programmes, events, news articles, gallery albums, and 24 career openings with live `lastmod` timestamps. |
| `/llms.txt` and `/llms-full.txt` | `api/llms.ts` | `text/markdown` | Concise and full Markdown catalogues summarizing TSL Sustainability, Leadership and Staff directory, ESG services, ICAG IFRS S1/S2 alignment, TSL Academy programmes, upcoming events, pricing/payment modes, and careers. |
| `/.well-known/mcp.json` and `/.well-known/agent.json` | `api/mcp.ts` | `application/json` | Public Model Context Protocol discovery manifest and Agent-to-Agent (A2A) capability card. |
| `/api/mcp` | `api/mcp.ts` | `application/json` | Streamable-HTTP JSON-RPC 2.0 MCP server (`initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`) exposing 9 live tools: `get_organization_profile`, `list_leadership_and_staff`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and `submit_inquiry`. |
| `/.well-known/ucp.json` and `/api/ucp/catalog` | `api/ucp.ts` | `application/json` | Universal Commerce Protocol discovery manifest and live catalog publishing academy courses, event schedules, pricing tiers, payment modes, and active checkout methods. |
| `/calendar.ics` | `api/calendar.ts` | `text/calendar` | Subscribable RFC 5545 iCalendar feed for all upcoming TSL events plus single-event (`?slug=`) and per-registration (`?registration=`) `.ics` downloads in `Africa/Accra` timezone. |
| `/*` (Bot UA or `Accept: text/markdown`) | `api/render.ts` | `text/html` or `text/markdown` | Edge renderer serving clean Markdown to AI agents or lightweight semantic HTML with JSON-LD (`Organization`, `EducationalOrganization`, `Person` on `/about`, `Service`, `Course`, `Event`, `Article`, `JobPosting`) and item-specific `og:image` / `twitter:image` tags falling back to `brand/tsl-og-default.webp` or `brand/tsl-logo.webp`. |
| Browser `navigator.modelContext` | `src/lib/webmcp.ts` | WebMCP API | Feature-detected browser tool registry (`search_tsl_catalog`, `filter_academy_programs`, `open_event_registration`, `verify_certificate_code`, `request_consultation`). |

---

## 9. Interactive RBAC, Admin Console, Provider Gateways and Act 843 Compliance

### Hardened 8-Role RBAC and Interactive Role Governance

Migration `005_identity_and_access.sql` replaces static role checks with `public.roles` (8 defined roles: `super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`), `public.role_permissions` (25 granular permissions), and `private.has_permission()`. Inside `/admin/users?tab=roles`, super administrators manage an Interactive Role Editor (`update_role`), Batch User Assignment (`assign_role_members`), and a live toggleable Permission Matrix (`set_role_permissions`). Database trigger `private.guard_super_admin_changes()` and API guards in `api/admin-users.ts` permanently lock `super_admin` permissions and prevent any caller—including `super_admin` or `service_role`—from demoting, deactivating, or deleting the last active `super_admin` account.

### Self-Service Authentication, Bulk Operations and Ergonomics

Dedicated password and invite routes operate independently of active sessions (`/admin/forgot-password`, `/admin/reset-password`, `/admin/accept-invite`), complemented by `/admin/account` (`MyAccountManager`) for profile updates and self-service password changes audited via `log_auth_event`. All 13 Admin Console modules implement standardized `AdminDataTable` pagination (`10/25/50/100`), multi-field filtering, sorting, CSV export, multi-select bulk actions (including role changes, album moves, and batch deletes), structured Navigation/Footer editing (`/admin/cms?tab=navigation`), walk-in manual delegate registration, Attendance Check-In Logs history with undo, default-template delete protection, and universal accessible `<ConfirmDialog>` modals (zero native browser `window.confirm` or `window.alert` dialogs).

### Modular Payment, Email Relay, Calendar Sync and SMS Providers

Provider credentials reside in `public.payment_providers` and `public.notification_providers` with `secret_config` revoked at the PostgreSQL column level from `anon` and `authenticated` roles. Payment checkout (`/api/payments`) supports Paystack Ghana (sandbox and live modes covering MTN MoMo, Telecel Cash, AT Money, cards), Hubtel, Flutterwave, Stripe, and Bank Transfer / Corporate Proforma Invoice. Notification dispatch (`/api/notifications`) supports Brevo REST API v3 and Brevo SMTP relay (`smtp-relay.brevo.com:587`), Resend API, Custom SMTP (STARTTLS/implicit TLS), and Ghana SMS gateways (Arkesel, Hubtel SMS, mNotify, Twilio), automatically attaching RFC 5545 `.ics` calendar invites to verified confirmation and calendar-invite dispatches.

### Ghana Data Protection Act (Act 843), Media Safety, Attendance Kiosk and Hardened Security Posture

- **Media Reference Dependency Inspector and Protected Deletion**: Migration `008_media_refs_optout_passpin.sql` adds the staff-only `public.check_media_references(p_urls text[])` RPC scanning all 11 content, template, and configuration tables (including nested JSONB). Inside `/admin/content?tab=gallery`, Gallery albums and photos display live `In Use · N places` badges, an interactive usage inspector with jump links to referencing editors, and hardened delete `<ConfirmDialog>` modals that block deletion while live references exist (with an explicit audited `FORCE DELETE` override restricted to `super_admin`).
- **Dedicated Event Passes, 6-Digit Feature-Phone PINs and Full-Screen Check-In Kiosk**: Every delegate pass in `registration_attendees` receives a unique 6-digit numeric `checkin_pin` alongside its QR code for delegates using non-smartphone feature phones. `/admin/attendance` (`AttendancePassManager`) provides pass search by Name, Phone, Reg Code, QR, or 6-digit PIN, SMS pass dispatch (`send_feature_phone_pass_sms`), lanyard tag batch printing, and session attendance logs; `/admin/kiosk` (`AttendanceKioskPage`) provides a distraction-free full-screen front-desk check-in station combining live camera/handheld QR scanning with a touch-friendly Feature-Phone Manual Check-In desk.
- **Enterprise Cookie Governance, GPC and RFC 8058 One-Click Opt-Out**: `<CookieConsent>` writes the structured first-party `tsl_consent` cookie (`SameSite=Lax; Max-Age=15552000; Secure` on HTTPS) covering four categories (`necessary`, `preferences`, `analytics`, `external_media`), automatically honors Global Privacy Control (`navigator.globalPrivacyControl`) and Do Not Track, issues a UUID Consent Receipt ID recorded in `public.cookie_consents`, and supports one-click non-essential consent withdrawal. Every campaign email carries RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers and a signed footer link to `/unsubscribe`, while marketing SMS includes an explicit opt-out URL (`tslsustainability.com/unsubscribe`); all opt-out events log to `public.opt_out_logs` reviewed inside `/admin/compliance?tab=opt-outs`.
- **Accessibility, Performance and Verified Audit Posture**: `<AccessibilityPanel>` provides live text scaling (`100%`, `112%`, `125%`), high-contrast mode, underlined links, reduced motion, and readable spacing alongside `accessibility_feedback`. Route-level code splitting, self-hosted latin WOFF2 fonts in `public/fonts/` (`font-display: optional`, 1-year immutable caching), strict CSP (`script-src 'self' https://challenges.cloudflare.com`), HSTS, `X-Frame-Options: DENY`, COOP/CORP headers, and a 1 MB API payload cap (`HTTP 413`) achieved verified Desktop Lighthouse scores of **98-100/100 Performance**, **100/100 Accessibility**, **100/100 Best Practices**, **100/100 SEO**, and **100% Security** (16/16 automated controls, 46/46 DB checks, and 58/58 live API checks).

---

## 10. Deployment (Vercel and Netlify)

### Vercel (Primary Full-Stack Target)

`vercel.json` configures Vite static output (`dist/`), 30-second execution limits for `api/**/*.ts` serverless functions, live rewrites for `/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, `/.well-known/*`, `Accept: text/markdown` and social/AI crawler routing to `/api/render`, SPA fallback to `/index.html`, strict security headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` preserving `camera=(self)` for QR check-in), and public discovery CORS headers. Configure all required variables from `.env.example` in Vercel Project Settings, isolating server-only keys from browser bundles.

### Netlify (Static and Redirect Parity)

`netlify.toml` and `public/_redirects` mirror the dynamic discovery rewrites (`/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, `/.well-known/*`), SPA fallback (`/* -> /index.html 200`), immutable asset caching, and security/CORS headers for Netlify deployments.

---

## 11. Project Documentation and Formal Deliverables

All audit evidence, requirements specifications, and commercial documents reside under `docs/`:

| Deliverable | File Path |
| :--- | :--- |
| Forensic Audit and Technical Requirements Document (TRD) | `docs/TSL_Website_Audit_and_Technical_Requirements_Document.md` |
| Formal Technical and Financial Proposal (Markdown) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md` |
| Formal Technical and Financial Proposal (Client Word Document) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx` |
| Modern Web Platform and Accessibility Engineering Notes | `docs/research/modern-web-guidance-notes.md` |
| Forensic Live Site, External Form, Vendor and Proposal Dossiers | `docs/research/tsl-live-site-audit.md`, `docs/research/preregistration-and-sfe-audit.md`, `docs/research/industry-and-vendor-research.md`, `docs/research/reference-proposals-analysis.md` |

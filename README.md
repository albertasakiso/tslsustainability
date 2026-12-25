# TSL Sustainability and TSL Academy Platform

Enterprise web platform, real-time content management system, executive education and event governance suite, institutional finance and payment dispute resolution desk, company newsletter studio, international thermal/PVC name tag printing, 300 DPI multi-signatory certificate studio, Admin TOTP 2FA, outbound email anti-abuse architecture, 37-table SHA-256 backup/restore console, live Supabase DB/Storage/SEO/CWV observability, and dynamic AI-discoverable service layer for **TSL Sustainability Ltd** and **TSL Academy** (Accra, Ghana), engineered by **SectorFusion Enterprise** (`BN555610525`, GRA TIN `P0062456873`, `https://www.sectorfusionenterprise.com`).

---

## 1. System Overview

This platform replaces the legacy static PHP template previously hosted at `tslsustainability.com` and disconnected external registration pages with a unified, database-backed TypeScript web application powered by Supabase PostgreSQL 17 (**51** public tables across **18** idempotent SQL migrations) and **25** serverless API endpoints (`24` Vercel Node functions plus the Netlify Functions v2 catch-all adapter). Every public content block, leadership profile, partner/client/sponsor/media logo, event payment rule, finance refund/tax policy, newsletter edition, notification template, badge/certificate layout, navigation structure, crawler policy, and media asset is administered live without code changes.

| Architectural Pillar | Production Scope and Operational Capabilities |
| :--- | :--- |
| Real-Time CMS, Company Profile Alignment, 38 Partner/Media Logos and Public Upgrades | Dynamic `24`-view public platform aligned with TSL Sustainability's 24-page Company Profile: `13` Advisory Practice Areas, `9` TSL Academy programmes, `8` official Leadership & Core Specialist profiles (`/admin/team` -> live `about/team` sync), `38` live Partners, Clients, Corporate Sponsors & Press/Broadcast Media outlets (`38/38` official WebP logos hosted in `tsl-media/partners/` with `0` external hotlinks and `media_channel` controls), `24` crawlable Career Openings, ESG Hub with redesigned light-surface ICAG IFRS S1/S2 Roadmap stepper and interactive **6-question Ghana ICAG IFRS S1/S2 Readiness Checker** (`/esg#readiness-checker`), auto-hiding lapsed events on Home, continuous infinite Partner/Client/Sponsor/Media carousel with hover pop-up and native light-dismiss Spotlight Logo Zoom Modal, full **10-Scope Global Frontend Search (`SearchModal` + `search_tsl_content`)**, configurable GhanaPostGPS digital address visibility, universal pagination + range selection across all `8` public directories, **Delegate Self-Service Portal (`/my-pass`)**, **Public Company Newsletters Archive (`/newsletters`)**, mobile Venue Entrance Check-In (`/checkin`), PWA (`manifest.webmanifest` + `sw.js`), and **Zero-Flash Maintenance Mode**. Public chrome exposes zero visible Admin Portal links; staff access `/admin` directly by URL. |
| Academy Commerce, Finance & Payment Challenges Suite, Badges, Multi-Day Attendance and 300 DPI Certificates | Individual, corporate group (automatic early-bird + 3+ delegate 10% discounts), waitlist (`event_waitlist`), promo code (`promo_codes`), and walk-in bookings across 3 per-event payment modes; **Module 20 — Finance, Invoicing, Payment Challenges & Refund Policies (`/admin/finance`)** managing sequential A4 invoices (`INV-TSL-YYYY-NNNN`) & partial installments (`invoice_payments`), Payment Challenges & Disputes Desk (`PC-TSL-YYYY-NNNN` covering 48h deducted-not-reflected SLA, duplicate charges, refund requests, chargebacks; 1-click Reconcile & Mark Paid, 1-click Approve Refund & Credit Note `CN-TSL-YYYY-NNNN` with Paystack Refund API trigger, printable A4 Case Dossier), Refund & Ghana GRA Tax Policy Editor (GRA TIN + itemized VAT/NHIL/GETFund/COVID + indicative `GHS/USD` FX rate), Multi-Gateway Webhook Audit (`payment_webhook_events`), and CSV reports; Delegate `/my-pass` Portal (QR pass, 6-digit PIN, multi-day session badges, offline pass cache, NPS course evaluation, Payment Challenge tracker); `8`-standard International Physical/Thermal/PVC/A4 Crop-Mark Badge Printing; Multi-Day Session Attendance Matrix & printable A4/CSV **ICAG/CPD Sign-In Sheets**; and Unlimited Multi-Signatory **True 300 DPI WYSIWYG Certificates** with automated 300 DPI emailing and one-click **Event Batch `.zip` Archive**. |
| Company Newsletter Studio, Custom Email/SMS Templates, Cron Automation and Outbound Anti-Abuse | **Module 22 — Company Newsletter Studio (`/admin/newsletters`)** with Issue Composer (`TSL-NL-YYYY-NN`), Cover WebP upload, PDF upload/attachment & A4 PDF print/export, Markdown editor, audience segmentation, live Desktop/Mobile Branded HTML Email Preview, Test Email, cursor-resumable chunked email distribution with Ghana Act 843 1-click unsubscribe links, scheduled cron delivery, and paginated Subscribers table. Paired with Custom Email/SMS Template Studio (`/admin/templates`, `8` seeded templates), **Scheduled Automation Engine (`/api/cron-jobs`)** handling automatic expiry of lapsed events/ads, 7d/24h event reminders, overdue invoices, scheduled newsletters & campaigns, and fail-closed Outbound Email Anti-Abuse (blocking external auto-replies to unconfirmed public forms, dual-mode Cloudflare Turnstile + server cryptographic SVG arithmetic CAPTCHA across all 7 public forms, honeypots, fill timing, persistent PostgreSQL rate limits, revoked `anon` PostgREST writes, Master Outbound Kill Switch, daily send cap, and RFC 8058 One-Click Unsubscribe). |
| Keep-Alive Admin Console (`22` Modules), TOTP 2FA, Interactive RBAC and 37-Table Backup/Restore | Direct-URL `/admin` console spanning **22 lazy-loaded keep-alive modules** + `3` auth views displaying the official TSL WebP logo across all surfaces with decoupled independent sidebar/main scrolling, silent tab-focus session resilience, universal pagination (`10/25/50/100`) and advanced search/filters across every module, **Admin TOTP 2FA (MFA)** enrollment (`/admin/account`) & role-based AAL2 enforcement (`mfa_required_roles`), **Module 21 — Team & Faculty Directory (`/admin/team`)** with batch portrait dropzone & live `about/team` CMS sync, `8` RBAC roles with atomic Permission Matrix & last-super-admin triggers, universal `<ConfirmDialog>` modals, Zero-Flash Maintenance Mode, and a `super_admin`-only **37-Table SHA-256 Backup & Restore Console (`SCHEMA_VERSION = '018'`)** with dry-run validation. |
| Supabase DB/Storage Monitoring, Orphan Hygiene, Dynamic SEO, Core Web Vitals and Funnels | Unified `/admin/analytics` console (`GET /api/monitoring`, `POST /api/telemetry`, `admin_get_db_storage_metrics()`, `admin_find_orphaned_storage_objects()`) surfacing live PostgreSQL 17 (`51` tables, `100%` RLS) and `tsl-media` Storage metrics, **Storage Orphan Hygiene**, live SEO/AI-discovery audits, real p50/p75 Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`), 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels. Paired with dynamic `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP `/api/mcp`, A2A Agent Card, UCP catalog, Edge Bot SSR Renderer (`/api/render`), and browser WebMCP. |

---

## 2. Technology Stack and Repository Layout

| Layer | Technologies and Runtime Controls |
| :--- | :--- |
| Frontend & PWA Application | Vite 6, React 19, TypeScript 5.9 (strict), Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, PWA (`manifest.webmanifest` + `sw.js`), `lucide-react`, `qrcode`, `html5-qrcode`, `jsPDF`, native Canvas 2D 300 DPI renderer & `.zip` archive bundler, native `PerformanceObserver` CWV telemetry. |
| Serverless Edge API Layer | **25** serverless endpoints (`24` Vercel Node Functions in `api/*.ts` + Netlify Functions v2 catch-all adapter `netlify/functions/api.ts`) + **6** shared server helpers (`api/_lib/*.ts`), `zod` v4 validation, server-only Supabase admin client (`SUPABASE_SECRET_KEY`), payload size guards, fail-closed outbound mail guard, and RFC 5545 `.ics` serializer. |
| Database, Storage and Realtime | PostgreSQL 17 on Supabase (`supabase/migrations/001` through `018`) comprising **51 public tables**, `51/51` (`100%`) RLS enabled, **177** active RLS policies, **229** indexes with **0** unindexed foreign keys, `3` `security_invoker = true` views isolating provider secrets, 10-scope weighted `tsvector` + `pg_trgm` hybrid search, `check_media_references()`, `admin_get_db_storage_metrics()`, and `admin_find_orphaned_storage_objects()` RPCs, `tsl-media` Storage bucket (`38/38` official partner/media WebP logos, `0` external hotlinks), and live Supabase Realtime channels. |

```text
.
├── api/
│   ├── _lib/
│   │   ├── antiAbuse.ts         # Fail-closed email guard, Turnstile + SVG CAPTCHA, Postgres rate limits
│   │   ├── ics.ts               # RFC 5545 iCalendar (.ics) serializer for feeds and email attachments
│   │   ├── invoiceHelpers.ts    # Invoice math, sequential numbering, HTML invoice email renderer
│   │   ├── staffDirectory.ts    # Shared public leadership & staff directory loader (zero private PII)
│   │   ├── supabase.ts          # Server-only Supabase admin client, JWT/RBAC/AAL2 checker, Zod helpers
│   │   └── unsubscribeToken.ts  # Stateless HMAC-SHA256 signed email/SMS opt-out tokens and masking helpers
│   ├── admin-users.ts           # Staff lifecycle, role editor, batch assignment, atomic matrix, 2FA policy
│   ├── backup-restore.ts        # Super-admin 37-table SHA-256 snapshot export, dry-run validate & restore (018)
│   ├── calendar.ts              # Public /calendar.ics live subscription feed and single-event downloads
│   ├── captcha.ts               # GET /api/captcha (auto Cloudflare Turnstile or cryptographic SVG math)
│   ├── consent.ts               # Ghana Act 843 cookie consent ledger and accessibility feedback intake
│   ├── cron-jobs.ts             # Scheduled automation (lapsed events/ads, reminders, overdue invoices, newsletters)
│   ├── finance.ts               # Payment Challenges (PC-TSL-*), Credit Notes (CN-TSL-*), Paystack Refund, GRA Tax Policy, Webhooks
│   ├── health.ts                # Runtime health & diagnostics endpoint
│   ├── invoices.ts              # Sequential INV-TSL-YYYY-NNNN invoices, partial installments & delegate public_get
│   ├── llms.ts                  # Dynamic /llms.txt and /llms-full.txt (including leadership/staff directory)
│   ├── mcp.ts                   # Streamable-HTTP JSON-RPC 2.0 MCP server (9 tools) + /.well-known manifests
│   ├── monitoring.ts            # Unified DB/Storage, Orphan Hygiene, SEO, Core Web Vitals & SEO/CTA Funnels API
│   ├── my-pass.ts               # Delegate Self-Service Portal API (pass lookup, session badges, NPS, challenges)
│   ├── newsletters.ts           # Company Newsletter Studio API (TSL-NL-*, HTML preview, chunked send, subscribers)
│   ├── notifications.ts         # Custom template engine, GSM-7 math, 300 DPI cert/invoice emails, anti-abuse guard
│   ├── payments.ts              # Per-event payment enforcement + Paystack, Hubtel, Flutterwave, Stripe, Bank Transfer
│   ├── public-submit.ts         # Hardened anti-abuse submission gateway for all 7 public forms
│   ├── render.ts                # Edge bot SSR / social / Markdown renderer (item-specific og:image + JSON-LD)
│   ├── robots.ts                # Dynamic Admin-governed /robots.txt endpoint (RFC 9309 compliant)
│   ├── sitemap.ts               # Live database-driven /sitemap.xml endpoint
│   ├── telemetry.ts             # Privacy-preserving public CWV & consent-aware funnel telemetry beacon
│   ├── ucp.ts                   # Universal Commerce Protocol discovery and live catalog
│   ├── unsubscribe.ts           # RFC 8058 one-click email/SMS opt-out & CAPTCHA-protected self-service endpoint
│   └── venue-checkin.ts         # Public venue entrance QR self-check-in, live event selector & front-desk walk-in API
├── netlify/functions/
│   └── api.ts                   # Netlify Functions v2 catch-all adapter routing all /api/* & discovery endpoints
├── docs/
│   ├── showcase/                # 5 real Ultra-HD 4K (3840x2160) live-app screenshots
│   ├── training-screenshots/    # Complete scrolled frontend & 22-module Admin Console Training Manual captures
│   ├── research/                # Live site audit, preregistration audit, vendor research & SFE portfolio notes
│   ├── SectorFusion_Project_Intake_Record.md
│   ├── TSL_Sustainability_Training_Manual.docx
│   ├── TSL_Sustainability_Training_Manual.md
│   ├── TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md
│   ├── TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx
│   └── TSL_Website_Audit_and_Technical_Requirements_Document.md
├── public/                      # PWA manifest.webmanifest, sw.js, self-hosted WOFF2 fonts (/fonts/*), _redirects
├── scripts/                     # Migration runner, bootstrap, verify-db, test-api, screenshot & DOCX builders
├── src/
│   ├── components/
│   │   ├── admin/               # AdminDataTable, AdminDialog, ConfirmDialog, AdminPrimitives, WebP Uploaders
│   │   ├── ads/                 # Five-placement real-time AdCampaignEngine
│   │   ├── events/              # EventRegistrationModal (3 modes + Promos + Refund Policy + Invoice) & CalendarSync
│   │   ├── layout/              # Navbar, Footer, CookieConsent, AccessibilityPanel, 10-Scope SearchModal, MaintenanceGate
│   │   ├── sections/            # Public sections, infinite Partners/Media carousel + Spotlight Modal, Readiness Checker
│   │   ├── shared/              # InvoiceModal, BadgePrintEngine (8 standards), CertificateRenderer (4 presets)
│   │   └── ui/                  # WCAG 2.2 AA primitives & PublicFormGuard CAPTCHA/honeypot component
│   ├── context/                 # Real-time CmsContext subscribing to live Supabase Realtime tables
│   ├── lib/                     # Supabase client, certificateExport.ts (300 DPI Canvas/PDF/ZIP), telemetry.ts, SEO, WebMCP
│   ├── pages/
│   │   ├── admin/               # AdminRouter (keep-alive + silent auth + TOTP AAL2), 3 auth views, 22 operational modules
│   │   └── public/              # 24 public views including /my-pass, /newsletters, /checkin, /verify, /unsubscribe & legal
│   └── styles/                  # WCAG-calibrated design tokens (tokens.css) & single-page top-level print portal rules
├── supabase/migrations/         # 18 idempotent checksum-tracked SQL migrations (001 through 018)
├── vercel.json                  # Production rewrites, cron hooks, bot/Markdown routing, CSP/HSTS/security headers
└── netlify.toml                 # Netlify Functions v2 runtime config, public env bridging, CSP/security & CORS headers
```

---

## 3. Local Development Setup

### Prerequisites

Ensure Node.js `>= 20.0.0` (tested on Node 24 LTS), npm, and Python 3.10+ (for proposal and training manual DOCX builders) are installed, with access to the target Supabase project.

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
   npx tsc --noEmit
   npx tsc -p tsconfig.node.json --noEmit
   npm run build
   ```

### Environment Variable Separation

Only variable names defined in `.env.example` are listed here; never embed real secrets or passwords in tracked files.

| Variable Group (`.env.example`) | Operational Role | Runtime Exposure |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VITE_PAYSTACK_PUBLIC_KEY`, `VITE_TURNSTILE_SITE_KEY` | Browser Supabase client, Realtime channels, client Paystack checkout key, and optional Cloudflare Turnstile public site key | Browser bundle (public keys only) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, `SITE_URL`, `CRON_SECRET` | Serverless API handlers (`api/**/*.ts`), JWT/RBAC/AAL2 enforcement, scheduled cron auth, and server storage/DB ops | Server-only |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` | Server-side Cloudflare Turnstile validation (falls back automatically to server cryptographic SVG arithmetic CAPTCHA when absent) | Server-only (`TURNSTILE_SECRET_KEY`) |
| `DATABASE_URL`, `DIRECT_URL`, `SESSION_POOLER_URL` | Idempotent SQL migration execution and PostgreSQL test harness (`scripts/*.mjs`) | Local / CI server-only |
| `DEFAULT_PAYMENT_PROVIDER`, `PAYSTACK_*`, `HUBTEL_*`, `FLUTTERWAVE_*`, `STRIPE_*` | Fallback payment gateway and refund API credentials when not overridden in Admin System Configuration | Server-only |
| `DEFAULT_EMAIL_PROVIDER`, `EMAIL_FROM_*`, `BREVO_API_KEY`, `BREVO_SMTP_*`, `BREVO_SENDER_*`, `RESEND_API_KEY`, `SMTP_*` | Fallback transactional email, Newsletter, and Brevo SMTP relay credentials (`smtp-relay.brevo.com:587`) | Server-only |
| `DEFAULT_SMS_PROVIDER`, `SMS_DEFAULT_SENDER_ID`, `ARKESEL_API_KEY`, `HUBTEL_SMS_*`, `MNOTIFY_API_KEY`, `TWILIO_*` | Fallback Ghana and international SMS gateway credentials | Server-only |
| `TSL_ADMIN_EMAIL`, `TSL_ADMIN_PASSWORD`, `TSL_BOOTSTRAP_ADMIN_EMAIL`, `TSL_BOOTSTRAP_ADMIN_PASSWORD` | Local super-administrator bootstrap and automated API test harness credentials | Local / CI server-only |

---

## 4. Database Migrations (`001`–`018`) and Automated Test Suites

All **18** SQL migrations are checksum-tracked and idempotent (`node scripts/apply-migrations.mjs` re-runs cleanly with `0` duplicates):

| Migration | Scope Delivered |
| :--- | :--- |
| `001_initial_schema.sql` | Core institutional CMS, advisory services, academy, events, registrations, payments, attendance, certificates, galleries, insights, careers, CRM, and provider tables. |
| `002_rls_and_indexes.sql` | Baseline Row-Level Security policies, `security_invoker` secret-isolating views, and complete foreign-key indexing. |
| `003_hybrid_search_and_rpcs.sql` | Weighted FTS + `pg_trgm` hybrid search, atomic event registration RPC, certificate lookup RPC, and ad tracking RPC. |
| `004_seed_real_content.sql` | Authentic TSL Sustainability services, Academy programmes, flagship events, `24` careers, insights, galleries, and leadership records. |
| `005_identity_and_access.sql` | 8-role RBAC (`public.roles`, `public.role_permissions`, `private.has_permission()`, `private.guard_super_admin_changes()`), self-service auth audit RPC, and compliance tables. |
| `006_storage_buckets.sql` | Dedicated public `tsl-media` Supabase Storage bucket + `4` explicit Storage RLS policies. |
| `007_anti_abuse_and_event_payments.sql` | Outbound email anti-abuse tables (`email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, `email_anti_abuse_logs`) and per-event payment mode columns. |
| `008_media_refs_optout_passpin.sql` | Staff-only `check_media_references()` dependency scanner, 6-digit feature-phone `checkin_pin` passes, and RFC 8058 `opt_out_logs` compliance ledger. |
| `009_qa_hardening_fixes.sql` | Revoked direct `anon` PostgREST writes on public form tables/RPCs, permission-aligned operational RLS policies, atomic `admin_set_role_permissions()` RPC, case-insensitive `contacts.email` uniqueness, and escaped search wildcards. |
| `010_complete_cms_sections.sql` | Complete edit-proof public page CMS section coverage across every public page header, overview, and CTA band. |
| `011_enterprise_templates_partners_observability.sql` | `notification_templates` (`8` seeded), `invoices` (`INV-TSL-YYYY-NNNN`), `partners_sponsors` (added to Realtime), `badge_templates` (`8` international print standards), `certificate_templates` (event-type multi-signatory layouts), `system_backups`, `analytics_events`, `web_vitals_metrics`, and `admin_get_db_storage_metrics()` RPC. |
| `012_venue_self_checkin.sql` | Venue entrance QR self-check-in columns (`checkin_source`, `badge_print_requested`), walk-in attendee support, and Realtime front-desk badge print queue. |
| `013_partner_client_tier.sql` | Corporate / institutional `client` tier and event badge display flag on `public.partners_sponsors`. |
| `014_company_profile_full_alignment.sql` | Full 24-page TSL Company Profile alignment: `13` Advisory Practice Areas, `9` TSL Academy programmes, `8` official Leadership & Core Specialist profiles, GhanaPostGPS + configurable contact display controls, and official Clients/Partners/Sponsors records. |
| `015_enterprise_upgrades_a_to_c.sql` | Enterprise Finance & Disputes (`invoice_payments`, `credit_notes`, `payment_challenges`, `payment_webhook_events`), Revenue & Engagement (`event_waitlist`, `promo_codes`, `event_feedback_surveys`), normalized `team_members` directory, `scheduled_notification_runs` ledger, role-based TOTP 2FA (`mfa_required_roles`), multi-day session attendance, and `admin_find_orphaned_storage_objects()`. |
| `016_clean_copy_and_partner_logos.sql` | Official WebP partner/client/sponsor logos hosted cleanly in `tsl-media/partners/` (`0` external hotlinks), official partner URLs, and clean institutional copy. |
| `017_human_copy_polish.sql` | Natural, jargon-free editorial copy polish across live CMS sections. |
| `018_events_media_newsletters_search.sql` | `partners_sponsors.media_channel` + 6 official Ghanaian press & broadcast media partners (`38/38` WebP logos), automatic expiry of lapsed events and ad campaigns, `public.newsletter_issues` schema, expanded `check_media_references()`, and full **10-Scope Hybrid Search RPC**. |

```bash
# 1. Apply SQL migrations 001 through 018 and reload PostgREST schema cache
node scripts/apply-migrations.mjs

# 2. Ensure the initial super_admin account exists in Supabase Auth and public.user_profiles
node scripts/bootstrap-admin.mjs

# 3. (Optional) Re-sync server provider secrets from .env.local into database secret_config
node scripts/sync-provider-secrets.mjs

# 4. Run full automated audit across all 51 public tables, 177 RLS policies, 229 indexes (0 unindexed FKs), Realtime & RPCs
node scripts/verify-db.mjs

# 5. Execute end-to-end live automated tests across all 25 serverless API endpoints
node scripts/test-api-endpoints.mjs
```

### Confirmed Production Quality Gates (25 December 2026)

| Quality Gate | Exact Result |
| :--- | :--- |
| `npx tsc --noEmit` (Client + Full Project) | **0 errors** (exit `0`) |
| `npx tsc -p tsconfig.node.json --noEmit` (Serverless APIs) | **0 errors** (exit `0`) |
| `npm run build` (Production Vite 6 Bundle) | **exit `0`** |
| `node scripts/verify-db.mjs` | **68 / 68 PASS** (`51/51` tables `100%` RLS, `177` policies, `229` indexes, `0` unindexed FKs, `38/38` partner/media WebP logos) |
| `node scripts/test-api-endpoints.mjs` | **78 / 78 PASS** (all `25` serverless endpoints tested live; `0` leftover QA rows) |
| Live Browser E2E, Print & State Persistence | **0 console errors**, exact **1-page** `Page.printToPDF` certificates/badges/invoices/case dossiers/standees, **0** auth tab-focus reloads, **0** Maintenance Mode public flashes, Desktop Lighthouse **98–100/100 Performance**, **100/100 Accessibility**, **100/100 Best Practices**, **100/100 SEO** |

---

## 5. Keep-Alive Admin Console Operational Modules (`22` Modules)

| # | Route | Module | Key Capabilities |
| :---: | :--- | :--- | :--- |
| 1 | `/admin` | `DashboardOverview` | Executive KPIs, revenue, registration & dispute summaries, quick navigation, recent audit activity. |
| 2 | `/admin/cms` | `CmsManager` | Live editing of all CMS sections, structured Header/Footer editors, Global Settings (GhanaPostGPS toggles, Company Profile PDF, FX rate, `/robots.txt`). |
| 3 | `/admin/services` | `ServicesManager` | `13` ESG & Sustainability Advisory Practice Areas with WebP imagery, framework tags, and deliverables. |
| 4 | `/admin/academy` | `AcademyManager` | `9` TSL Academy programmes (`in_person`, `virtual`, `hybrid`), curricula, outcomes, and faculty. |
| 5 | `/admin/events` | `EventsOperationsManager` | Event catalog, per-event payment modes, registrations, waitlists, promo codes, NPS surveys, and 8-standard Badge Studio (`?tab=badges`). |
| 6 | `/admin/attendance` | `AttendancePassManager` | Pass search (Name/Phone/Reg Code/QR/6-digit PIN), printable Venue Entrance QR Standee, Front-Desk Walk-In Entry, live Realtime badge print queue, **Multi-Day Session Attendance Matrix**, and printable A4/CSV **ICAG/CPD Sign-In Sheets**. |
| 7 | `/admin/kiosk` | `AttendanceKioskPage` | Distraction-free full-screen front-desk check-in station (camera/handheld QR scan + touch manual PIN + Walk-In entry + live badge print queue). |
| 8 | `/admin/certificates` | `CertificatesManager` | Unlimited custom event-type templates (`4` presets, `1–3` signatories, Digital vs. Manual Wet-Ink toggle), **True 300 DPI WYSIWYG Export** (Print/PDF/PNG), **Automated 300 DPI Emailing**, and **Event Batch `.zip` Archive**. |
| 9 | `/admin/marketing` | `MarketingCrmManager` | Segmented participant CRM, opt-in Email/SMS broadcast campaigns, delivery logs. |
| 10 | `/admin/templates` | `NotificationTemplatesManager` | Custom Email (`5` seeded) and GSM-7 SMS (`3` seeded) Template Studio, merge chips, HTML preview, live GSM-7/UCS-2 segment counter, fail-closed test sends. |
| 11 | `/admin/partners` | `PartnersSponsorsManager` | `38` Partners, Clients, Corporate Sponsors & Press/Broadcast Media outlets (`38/38` official WebP logos in `tsl-media/partners/`), `media_channel` controls, tier filters, and paginated grid/table views (`12/24/48/96`). |
| 12 | `/admin/ads` | `AdCampaignsManager` | Five-placement real-time promotional engine with countdown timers, targeting, auto-expiry, and impression/click analytics. |
| 13 | `/admin/content` | `ContentMediaManager` | Insights articles, paginated Media Library & Gallery albums with batch WebP upload and `check_media_references()` protected deletion, `24` Careers, Inquiries. |
| 14 | `/admin/compliance` | `ComplianceManager` | Read-only Ghana Act 843 `cookie_consents` ledger, RFC 8058 `opt_out_logs`, and `accessibility_feedback` triage inbox. |
| 15 | `/admin/users` | `UsersManagementManager` | Staff lifecycle, Interactive Role Editor, Batch User Assignment, atomic 8-role Permission Matrix (`super_admin` locks), 2FA status badges, and Role-Based TOTP 2FA (`mfa_required_roles`) enforcement toggles. |
| 16 | `/admin/account` | `MyAccountManager` | Self-service profile, audited password updates, and **TOTP 2FA (MFA) Authenticator QR Enrollment**. |
| 17 | `/admin/analytics` | `MonitoringFunnelsManager` | Live PostgreSQL 17 (`51` tables) & `tsl-media` Storage metrics, **Storage Orphan Hygiene**, SEO & AI Discovery audit, p50/p75 Core Web Vitals, and SEO/CTA Funnels. |
| 18 | `/admin/backups` | `BackupRestoreManager` | `super_admin`-only **37-Table SHA-256 Backup & Restore Console** (`SCHEMA_VERSION = '018'`), canonical snapshot export, dry-run validation diff, and paginated History table. |
| 19 | `/admin/system` | `SystemConfigManager` | Payment/Email/SMS gateways (`test_provider`), **Email Security & Anti-Abuse (`?tab=anti-abuse` Kill Switch, daily cap, logs)**, Zero-Flash Maintenance Mode, **Scheduled Cron Runner**, and Audit Logs. |
| 20 | `/admin/finance` | `FinanceManager` | **Finance, Invoicing, Payment Challenges & Refund Policies**: Invoices & partial installment ledger, Payment Challenges Desk (`PC-TSL-YYYY-NNNN`, 48h SLA, 1-click Reconcile, 1-click Refund & Credit Note `CN-TSL-YYYY-NNNN` + Paystack Refund API, printable A4 Case Dossier), Refund & Ghana GRA Tax Policy Editor, Multi-Gateway Webhook Audit, and CSV reports. |
| 21 | `/admin/team` | `TeamFacultyManager` | **Team & Faculty Directory**: `8` official Leadership & Core Specialist profiles (per TSL Company Profile) with Batch Portrait Dropzone, ordering, pagination, and live `about/team` CMS sync. |
| 22 | `/admin/newsletters` | `NewsletterManager` | **Company Newsletter Studio**: Issue Composer (`TSL-NL-YYYY-NN`), Cover WebP, PDF upload/A4 export, Markdown editor, audience segments, live Desktop/Mobile HTML Email Preview, Test Email, cursor-resumable chunked delivery with Act 843 unsubscribe, scheduled cron delivery, and paginated Subscribers table. |

---

## 6. Deployment (Vercel and Netlify)

### Vercel (Primary Full-Stack Target)
`vercel.json` configures Vite static output (`dist/`), 30-second execution limits for `api/**/*.ts`, scheduled cron invocations for `/api/cron-jobs`, live rewrites for `/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, `/.well-known/*`, `Accept: text/markdown` and bot SSR routing to `/api/render`, SPA fallback to `/index.html`, strict security headers (`Strict-Transport-Security`, CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, COOP/CORP, `Referrer-Policy`, `Permissions-Policy` preserving `camera=(self)`), and discovery CORS headers.

### Netlify (Full-Stack Functions v2 and Header Parity)
`netlify/functions/api.ts` implements a Netlify Functions v2 catch-all adapter (`export const config = { path: [...] }`) executing all `/api/*` handlers and dynamic discovery endpoints directly on Netlify. `netlify.toml` and `public/_redirects` configure SPA fallback, immutable asset caching, public env key exclusions (`SECRETS_SCAN_OMIT_KEYS`), and full security/CORS header parity, while `vite.config.ts` bridges `VITE_*`, `NEXT_PUBLIC_*`, and `SUPABASE_*` public variables cleanly at build time.

---

## 7. Formal Documentation, Training Manual and Showcase Deliverables

| Deliverable | File Path |
| :--- | :--- |
| Formal Technical and Financial Proposal (Markdown v3.0 — Complete Enterprise Production Edition) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md` |
| Formal Technical and Financial Proposal (Client Word Document v3.0) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx` |
| TSL Sustainability Platform Training Manual (Client Word Document v2.0, Complete Scrolled Live Captures) | `docs/TSL_Sustainability_Training_Manual.docx` |
| TSL Sustainability Platform Training Manual (Markdown Companion v2.0) | `docs/TSL_Sustainability_Training_Manual.md` |
| Forensic Audit and Technical Requirements Document (TRD) | `docs/TSL_Website_Audit_and_Technical_Requirements_Document.md` |
| SectorFusion Enterprise 24-Field Project Intake Record | `docs/SectorFusion_Project_Intake_Record.md` |
| Live Application Training Screenshots (Full Frontend & 22-Module Admin Console) | `docs/training-screenshots/` |
| Real Ultra-HD 4K Live-App Showcase Captures (`3840×2160` PNG) | `docs/showcase/01-hero-public-platform-4k.png` through `05-admin-badges-templates-4k.png` |
| SectorFusion Enterprise Live Portfolio & Audit Dossiers | `docs/research/` (live site audit, external form audit, vendor research, and portfolio dossiers) |

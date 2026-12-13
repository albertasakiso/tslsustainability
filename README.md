# TSL Sustainability and TSL Academy Platform

Enterprise web platform, real-time content management system, executive training and event lifecycle suite, institutional invoicing, international thermal/PVC name tag printing, unlimited multi-signatory certificate studio, custom Email/SMS templates, outbound email anti-abuse architecture, backup/restore console, live Supabase DB/Storage/SEO/CWV observability, and dynamic AI-discoverable service layer for **TSL Sustainability Ltd** and **TSL Academy** (Accra, Ghana), engineered by **SectorFusion Enterprise** (`BN555610525`, GRA TIN `P0062456873`, `https://www.sectorfusionenterprise.com`).

---

## 1. System Overview

This platform replaces the legacy static PHP template previously hosted at `tslsustainability.com` and disconnected external registration pages with a unified, database-backed TypeScript web application hosted on Supabase PostgreSQL 17.12 and `19` serverless APIs (with full Vercel and Netlify Functions v2 runtime parity). Every public content block, partner/sponsor record, event payment rule, notification template, badge/certificate layout, navigation structure, crawler policy, and media asset is administered in real time without code changes.

| Architectural Pillar | Production Scope and Operational Capabilities |
| :--- | :--- |
| Real-Time CMS, Partners & Sponsors, Zero-Flash Maintenance and Security Hygiene | Dynamic `23`-route public platform (`38` seeded CMS sections across migrations `004` and `010`) covering Home, About and Leadership, `9` ESG Advisory Services, ESG and ICAG IFRS S1/S2 Knowledge Hub, `6` TSL Academy Programmes, Events, `4` Insights/Technical Memos, Media Galleries (`3` albums, `34` items), `24` crawlable Career Openings, Public Certificate Verification (`/verify`), Standalone Mobile Venue Entrance Self-Check-In (`/checkin`, `/checkin/:slug`), RFC 8058 Opt-Out (`/unsubscribe`), Legal/Accessibility routes (`/privacy`, `/cookies`, `/terms`, `/accessibility`), and Consultation/RFP Intake (`/contact`). **Thirteen** tables—`11` public CMS tables including `partners_sponsors` (`8` tiers, `5` verified TSL ecosystem partners) plus `attendance_logs` and `registration_attendees`—publish to Supabase Realtime. Eager pre-mount `site_settings` bootstrapping and a `settingsReady` gate ensure **zero-flash Maintenance Mode** across cold visits, refreshes, and same-browser tabs. Public chrome contains zero visible Admin Portal links; staff access `/admin` directly by URL. |
| TSL Academy Commerce, Invoices, Badges, Venue Self-Check-In QR and 300 DPI Certificates | Individual, corporate group (automatic early-bird + 3+ delegate 10% discounts), and walk-in bookings across 3 per-event payment modes (Online + Invoice, Invoice-Only, Complimentary/Free); Paystack/Hubtel/Flutterwave/Stripe and Bank Transfer settlement; sequential A4 **Premium Invoices & Receipts** (`INV-TSL-YYYY-NNNN`, self-service delegate print, Finance reconciliation, email dispatch); RFC 5545 `/calendar.ics` feeds and `.ics` attachments; **International Physical/Thermal Name Tag Printing** across `8` standards (CR80 PVC Landscape/Portrait, ISO A6 Summit, 4"x6" Thermal, 4"x3" Lanyard, 90x125mm, 62x100mm Adhesive Thermal Label, Custom mm; Single Thermal/PVC + Multi-Up A4 Crop Marks); **Venue Entrance Self-Check-In QR** (`api/venue-checkin.ts`, printable A4 entrance standee, attendee mobile check-in at `/checkin`, Front-Desk Walk-In entry for feature-phone delegates, live Realtime badge print queue in `/admin/attendance` & `/admin/kiosk`); and **Unlimited Custom Event-Type Certificates** (`4` layout presets, `1–3` signatories with transparent digital signature uploads and Digital vs. Manual Wet-Ink toggle) powered by a **True 300 DPI WYSIWYG Canvas 2D Export Engine** (`3508×2480` / `2480×3508` with PNG `pHYs` 300 DPI metadata) delivering exact single-page **Print**, **Download PDF**, and **HD 300 DPI PNG** from both `/admin/certificates` and `/verify/:code`. |
| Custom Email/SMS Templates and Outbound Email Anti-Abuse | Admin **Custom Email & SMS Templates Studio** (`/admin/templates`, `8` seeded templates: `5` Email + `3` GSM-7 SMS) with merge chips, HTML preview, live GSM-7/UCS-2 segment counter, and test sends. Hardened public submission gateway (`POST /api/public-submit` with direct `anon` PostgREST inserts revoked in Migration `009`) enforces mandatory dual-mode CAPTCHA (auto Cloudflare Turnstile + server-issued single-use cryptographic SVG arithmetic fallback), honeypots, minimum fill timing, persistent PostgreSQL rate limits, disabled automated replies to unverified external form submitters, a fail-closed Admin Master Outbound Email Kill Switch, daily send cap, RFC 8058 One-Click Unsubscribe (`opt_out_logs`), and a queryable security audit log. |
| Supabase Storage WebP Media Pipeline and Reference Protection | Dedicated public `tsl-media` Storage bucket (`4` Storage RLS policies) hosting `56` verified `image/webp` assets (`12.24 MB`, `100% image/webp`, zero legacy external image hotlinks), live browser-side WebP conversion across all Admin single-image and batch Gallery uploaders, and staff-only `check_media_references()` dependency inspection blocking unsafe Gallery deletions. |
| Enterprise Admin Console (`19` Modules), Keep-Alive State, Interactive RBAC and Backup/Restore | Direct-URL `/admin` console spanning **19 lazy-loaded operational modules** + `3` auth screens with the official TSL WebP logo across all surfaces and decoupled independent sidebar/main workspace scrolling. Features **silent tab-focus session stability** and **keep-alive module panels** (`useAdminSearchParams()`, scroll/sub-tab restoration, automatic `<AdminDialog>` pause/restore, and webcam release) so switching browser tabs or Admin pages never reloads the workspace or wipes unsaved form drafts. Enforces `8` database-backed RBAC roles (`94` role permission grants across `25` permissions), Interactive Role Editor, Batch User Assignment, atomic Permission Matrix (`admin_set_role_permissions`), permanent `super_admin` and last-super-admin database triggers, self-service password/invite flows, standardized paginated tables with bulk actions, universal `<ConfirmDialog>` modals (`0` native alerts), zero-flash Maintenance Mode, and a `super_admin`-only **29-Table SHA-256 Backup & Restore Console** (`/admin/backups`) with dry-run validation. |
| Supabase DB/Storage Monitoring, Dynamic SEO, AI Discovery, Core Web Vitals and Funnels | Unified `/admin/analytics` console (`GET /api/monitoring`, `POST /api/telemetry`, `admin_get_db_storage_metrics()`) surfacing live PostgreSQL 17.12 (`19 MB`, `41/41` RLS) and `tsl-media` Storage metrics, live SEO/AI-discovery completeness audits, real p50/p75 Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`), 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels. Paired with dynamic `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP `/api/mcp`, A2A Agent Card, UCP catalog, Edge Renderer (`/api/render`), browser WebMCP, and hybrid FTS + `pg_trgm` search. |

---

## 2. Technology Stack and Repository Layout

| Layer | Technologies and Runtime Controls |
| :--- | :--- |
| Frontend Application | Vite 6 (`2,631` bundled modules), React 19, TypeScript 5.9 (strict), Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, `lucide-react`, `qrcode`, `html5-qrcode`, `jsPDF`, native Canvas 2D 300 DPI renderer, native `PerformanceObserver` CWV telemetry. |
| Serverless Edge API Layer | **19** Vercel Node Functions (`api/*.ts`) + **6** shared server helpers (`api/_lib/*.ts`) + Netlify Functions v2 catch-all adapter (`netlify/functions/api.ts`), `zod` v4 schema validation, server-only Supabase admin client (`SUPABASE_SECRET_KEY` isolated strictly to server runtimes), 1 MB default payload cap (15 MB strictly on `super_admin` restore), fail-closed outbound mail guard, and RFC 5545 `.ics` serializer. |
| Database, Storage and Realtime | PostgreSQL 17.12 on Supabase (`supabase/migrations/001` through `012`) comprising **41 public tables** (`19 MB` baseline), `41/41` (`100%`) RLS enabled, `141` active RLS policies, `172`+ indexes with `0` unindexed foreign keys, `3` `security_invoker = true` views isolating provider secrets, weighted `tsvector` + `pg_trgm` hybrid search, `check_media_references()` and `admin_get_db_storage_metrics()` RPCs, `tsl-media` Storage bucket (`56` WebP assets / `12.24 MB`), and `13` Realtime-published tables (`11` CMS + `attendance_logs` & `registration_attendees`). |

```text
.
├── api/
│   ├── _lib/
│   │   ├── antiAbuse.ts         # Fail-closed email guard, Turnstile + SVG CAPTCHA, Postgres rate limits
│   │   ├── ics.ts               # RFC 5545 iCalendar (.ics) serializer for feeds and email attachments
│   │   ├── invoiceHelpers.ts    # Invoice math, sequential numbering, HTML invoice email renderer
│   │   ├── staffDirectory.ts    # Shared public leadership & staff directory loader (zero private PII)
│   │   ├── supabase.ts          # Server-only Supabase admin client, JWT/RBAC verifier, payload cap, Zod helpers
│   │   └── unsubscribeToken.ts  # Stateless HMAC-SHA256 signed email/SMS opt-out tokens and masking helpers
│   ├── admin-users.ts           # Staff user lifecycle, role editor, batch assignment, atomic permission matrix
│   ├── backup-restore.ts        # Super-admin 29-table canonical SHA-256 snapshot export, dry-run validate & restore
│   ├── calendar.ts              # Public /calendar.ics live subscription feed and single-event downloads
│   ├── captcha.ts               # GET /api/captcha (auto-selects Cloudflare Turnstile or cryptographic SVG math)
│   ├── consent.ts               # Ghana Act 843 cookie consent ledger and accessibility feedback intake
│   ├── invoices.ts              # Sequential INV-TSL-YYYY-NNNN invoices (staff CRUD + delegate public_get)
│   ├── llms.ts                  # Dynamic /llms.txt and /llms-full.txt (including leadership/staff directory)
│   ├── mcp.ts                   # Streamable-HTTP JSON-RPC 2.0 MCP server (9 tools) + /.well-known manifests
│   ├── monitoring.ts            # Unified DB/Storage, SEO, Core Web Vitals, and SEO/CTA Funnel API
│   ├── notifications.ts         # Custom template engine, GSM-7 math, invoice emails, fail-closed email/SMS dispatch
│   ├── payments.ts              # Per-event payment enforcement + Paystack, Hubtel, Flutterwave, Stripe, Bank Transfer
│   ├── public-submit.ts         # Hardened anti-abuse submission gateway for all 7 public forms
│   ├── render.ts                # Edge bot/social/Markdown renderer (item-specific og:image + JSON-LD)
│   ├── robots.ts                # Dynamic Admin-governed /robots.txt endpoint (RFC 9309 compliant)
│   ├── sitemap.ts               # Live database-driven /sitemap.xml endpoint (66 URLs)
│   ├── telemetry.ts             # Privacy-preserving public CWV & consent-aware funnel telemetry beacon
│   ├── ucp.ts                   # Universal Commerce Protocol discovery and live catalog
│   ├── unsubscribe.ts           # RFC 8058 one-click email/SMS opt-out & CAPTCHA-protected self-service endpoint
│   └── venue-checkin.ts         # Public venue entrance QR self-check-in, live event selector & front-desk walk-in API
├── netlify/functions/
│   └── api.ts                   # Netlify Functions v2 catch-all adapter routing all 19 /api/* & discovery endpoints
├── docs/
│   ├── showcase/                # 5 verified real Ultra-HD 4K (3840x2160) live-app screenshots
│   ├── training-screenshots/    # 41 live frontend & Admin Console screenshots embedded in the Training Manual
│   ├── research/                # Live site audit, preregistration audit, vendor research & verified SFE portfolio
│   ├── SectorFusion_Project_Intake_Record.md
│   ├── TSL_Sustainability_Training_Manual.docx
│   ├── TSL_Sustainability_Training_Manual.md
│   ├── TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md
│   ├── TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx
│   └── TSL_Website_Audit_and_Technical_Requirements_Document.md
├── public/                      # Self-hosted latin WOFF2 fonts (/fonts/*), static assets, Netlify _redirects
├── scripts/                     # Migration runner, admin bootstrap, WebP migrator, verify-db, test-api, DOCX builder
├── src/
│   ├── components/
│   │   ├── admin/               # AdminDataTable, AdminDialog, ConfirmDialog, AdminPrimitives, WebP Uploaders
│   │   ├── ads/                 # Five-placement real-time AdCampaignEngine
│   │   ├── events/              # EventRegistrationModal (3 payment modes + Invoice button) & CalendarSyncMenu
│   │   ├── layout/              # Navbar, Footer, CookieConsent, AccessibilityPanel, SearchModal, MaintenanceGate
│   │   ├── sections/            # Public sections, PartnersSponsorsSection, dialogs & QR certificate scanner
│   │   ├── shared/              # InvoiceModal, BadgePrintEngine (8 standards), CertificateRenderer (4 presets)
│   │   └── ui/                  # WCAG 2.2 AA primitives & PublicFormGuard CAPTCHA/honeypot component
│   ├── context/                 # Real-time CmsContext subscribing to 11 Supabase Realtime tables
│   ├── lib/                     # Supabase client, certificateExport.ts (300 DPI Canvas/PDF/PNG), telemetry.ts, SEO, WebMCP
│   ├── pages/
│   │   ├── admin/               # AdminRouter (keep-alive + silent auth), 3 auth views, and 19 lazy-loaded modules
│   │   └── public/              # 23 public routes including /checkin, /verify, /unsubscribe, legal & accessibility
│   └── styles/                  # WCAG-calibrated design tokens (tokens.css) & single-page top-level print portal rules
├── supabase/migrations/         # Idempotent checksum-tracked SQL migrations (001 through 012)
├── vercel.json                  # Production rewrites, bot/Markdown routing, CSP/HSTS/security & CORS headers
└── netlify.toml                 # Netlify Functions v2 runtime config, public env bridging, CSP/security & CORS headers
```

---

## 3. Local Development Setup

### Prerequisites

Ensure Node.js `>= 20.0.0` (verified on Node 24 LTS), npm, and Python 3.10+ (for proposal DOCX generation and media migration scripts) are installed, with access to the target Supabase project.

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

Only variable names defined in `.env.example` are referenced here; never embed real secrets or passwords in tracked files.

| Variable Group (`.env.example`) | Operational Role | Runtime Exposure |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VITE_PAYSTACK_PUBLIC_KEY`, `VITE_TURNSTILE_SITE_KEY` | Browser Supabase client, Realtime channels, client Paystack checkout key, and optional Cloudflare Turnstile public site key | Browser bundle (public keys only) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`, `SITE_URL` | Serverless API handlers (`api/**/*.ts`), JWT/RBAC verification, and server-side storage/database operations | Server-only |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY` | Server-side Cloudflare Turnstile verification (falls back automatically to server cryptographic SVG arithmetic CAPTCHA when absent) | Server-only (`TURNSTILE_SECRET_KEY`) |
| `DATABASE_URL`, `DIRECT_URL`, `SESSION_POOLER_URL` | Idempotent SQL migration execution and PostgreSQL verification harness (`scripts/*.mjs`) | Local / CI server-only |
| `DEFAULT_PAYMENT_PROVIDER`, `PAYSTACK_*`, `HUBTEL_*`, `FLUTTERWAVE_*`, `STRIPE_*` | Fallback payment gateway credentials when not overridden in Admin System Configuration (`payment_providers.secret_config`) | Server-only |
| `DEFAULT_EMAIL_PROVIDER`, `EMAIL_FROM_*`, `BREVO_API_KEY`, `BREVO_SMTP_*`, `BREVO_SENDER_*`, `RESEND_API_KEY`, `SMTP_*` | Fallback transactional email and Brevo SMTP relay credentials (`smtp-relay.brevo.com:587`) | Server-only |
| `DEFAULT_SMS_PROVIDER`, `SMS_DEFAULT_SENDER_ID`, `ARKESEL_API_KEY`, `HUBTEL_SMS_*`, `MNOTIFY_API_KEY`, `TWILIO_*` | Fallback Ghana and international SMS gateway credentials | Server-only |
| `TSL_ADMIN_EMAIL`, `TSL_ADMIN_PASSWORD`, `TSL_BOOTSTRAP_ADMIN_EMAIL`, `TSL_BOOTSTRAP_ADMIN_PASSWORD` | Local super-administrator bootstrap and automated API verification harness credentials | Local / CI server-only |

---

## 4. Database Migrations (`001`–`012`) and Verification Suite

All `12` SQL migrations are checksum-tracked and idempotent (`node scripts/apply-migrations.mjs` re-runs cleanly with `Applied: 0, Skipped: 12`):

| Migration | Scope Delivered |
| :--- | :--- |
| `001_initial_schema.sql` | Core institutional CMS, advisory services, academy, events, registrations, payments, attendance, certificates, galleries, insights, careers, CRM, and provider tables. |
| `002_rls_and_indexes.sql` | Baseline Row-Level Security policies, `security_invoker` secret-isolating views, and complete foreign-key indexing. |
| `003_hybrid_search_and_rpcs.sql` | Weighted FTS + `pg_trgm` hybrid search, atomic event registration RPC, certificate verification RPC, and ad tracking RPC. |
| `004_seed_real_content.sql` | Authentic TSL Sustainability services (`9`), Academy programmes (`6`), flagship events (`4`), careers (`24`), insights (`4`), galleries (`3` albums / `34` items), and leadership records. |
| `005_identity_and_access.sql` | 8-role RBAC (`public.roles`, `public.role_permissions`, `private.has_permission()`, `private.guard_super_admin_changes()`), self-service auth audit RPC, and compliance tables. |
| `006_storage_buckets.sql` | Dedicated public `tsl-media` Supabase Storage bucket + `4` explicit Storage RLS policies. |
| `007_anti_abuse_and_event_payments.sql` | Outbound email anti-abuse tables (`email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, `email_anti_abuse_logs`) and per-event payment mode columns. |
| `008_media_refs_optout_passpin.sql` | Staff-only `check_media_references()` dependency scanner, 6-digit feature-phone `checkin_pin` passes, and RFC 8058 `opt_out_logs` compliance ledger. |
| `009_qa_hardening_fixes.sql` | Revoked direct `anon` PostgREST writes on public form tables/RPCs, permission-aligned operational RLS policies, atomic `admin_set_role_permissions()` RPC, case-insensitive `contacts.email` uniqueness, and escaped search wildcards. |
| `010_complete_cms_sections.sql` | Complete edit-proof public page CMS section coverage (`38` total seeded `cms_sections` rows). |
| `011_enterprise_templates_partners_observability.sql` | `notification_templates` (`8` seeded), `invoices` (`INV-TSL-YYYY-NNNN` sequence), `partners_sponsors` (`5` verified partners, added to Realtime), `badge_templates` (`+8` cols / `6` international templates), `certificate_templates` (`+10` cols / `4` event-type templates + `verify_certificate` template embedding), `system_backups`, `analytics_events`, `web_vitals_metrics`, and `admin_get_db_storage_metrics()` RPC. |
| `012_venue_self_checkin.sql` | Venue entrance QR self-check-in columns (`checkin_source`, `badge_print_requested`, `badge_print_requested_at`), walk-in attendee support, `attendance_logs` & `registration_attendees` added to `supabase_realtime`, and supporting indexes for the live front-desk badge print queue. |

```bash
# 1. Apply SQL migrations 001 through 012 and reload PostgREST schema cache
node scripts/apply-migrations.mjs

# 2. Ensure the initial super_admin account exists in Supabase Auth and public.user_profiles
node scripts/bootstrap-admin.mjs

# 3. (Optional) Re-sync server provider secrets from .env.local into database secret_config
node scripts/sync-provider-secrets.mjs

# 4. Verify all 41 public tables, 141 RLS policies, 172+ indexes (0 unindexed FKs), 13 Realtime tables, Storage & RPCs
node scripts/verify-db.mjs

# 5. Execute end-to-end live verification across all 19 serverless API endpoints
node scripts/test-api-endpoints.mjs
```

### Verified Final Test & Quality Gates (13 December 2026)

| Verification Gate | Exact Result |
| :--- | :--- |
| `npx tsc --noEmit` (Client + Full Project) | **0 errors** (exit `0`) |
| `npx tsc -p tsconfig.node.json --noEmit` (Serverless APIs) | **0 errors** (exit `0`) |
| `npm run build` (Production Vite 6 Bundle) | **exit `0`** (`2,631` modules transformed) |
| `node scripts/verify-db.mjs` | **54 / 54 PASS** (`41/41` tables RLS, `141` policies, `0` unindexed FKs, `13` Realtime tables) |
| `node scripts/test-api-endpoints.mjs` | **68 / 68 PASS** (all `19` serverless endpoints verified live; `0` leftover QA rows) |
| Live Chrome CDP E2E, Print & State Persistence Verification | **0 console errors**, exact **1-page** `Page.printToPDF` certificates/badges/invoices/standees, **0** auth tab-focus reloads, **0** Maintenance Mode public flashes, Desktop Lighthouse **98–100/100 Performance**, **100/100 Accessibility**, **100/100 Best Practices**, **100/100 SEO** |

---

## 5. Admin Console Operational Modules (`19` Lazy-Loaded Modules)

| Route | Module | Key Capabilities |
| :--- | :--- | :--- |
| `/admin` | `DashboardOverview` | Executive KPIs, revenue/registration summary, quick navigation, recent audit activity. |
| `/admin/cms` | `CmsManager` | Live editing of all `38` CMS sections, structured Header/Footer navigation editors, Global Site Settings, logos/OG card, dynamic `/robots.txt` rules. |
| `/admin/partners` | `PartnersSponsorsManager` | Full CRUD across `8` partner/sponsor tiers, event associations, WebP logo uploaders, display ordering, Home featured toggle. |
| `/admin/services` | `ServicesManager` | `9` ESG & IFRS advisory practice areas with WebP imagery, framework tags, and deliverables. |
| `/admin/academy` | `AcademyManager` | `6` TSL Academy programmes (`in_person`, `virtual`, `hybrid`), curricula, outcomes, and faculty. |
| `/admin/events` | `EventsOperationsManager` | Event catalog, per-event payment modes, walk-in registrations, `InvoiceModal` (View/Print/Email/Status), QR check-in, and `#badge-studio` (`?tab=badges`, `8` international standards). |
| `/admin/attendance` | `AttendancePassManager` | Pass search (Name, Phone, Reg Code, QR, 6-digit PIN), printable **Venue Entrance QR Standee**, **Front-Desk Walk-In Entry** for feature-phone attendees, live Realtime badge print queue, feature-phone pass SMS dispatch, batch badge printing, undoable attendance history. |
| `/admin/kiosk` | `AttendanceKioskPage` | Distraction-free full-screen front-desk check-in station (camera/handheld QR scan + touch manual PIN check-in + Venue Entrance QR + Walk-In entry + live Realtime badge print queue). |
| `/admin/certificates` | `CertificatesManager` | Unlimited custom event-type templates (`4` presets), `1–3` signatories with transparent signature upload, Digital vs. Manual Wet-Ink toggle, bulk issuance, and **True 300 DPI WYSIWYG Export** (exact single-page Print, Download PDF, and HD 300 DPI PNG). |
| `/admin/templates` | `NotificationTemplatesManager` | Custom Email (`5` seeded) and GSM-7 SMS (`3` seeded) Template Studio, merge chips, HTML preview, live GSM-7/UCS-2 segment counter, fail-closed test sends. |
| `/admin/marketing` | `MarketingCrmManager` | Segmented participant CRM, opt-in Email/SMS campaigns, delivery telemetry. |
| `/admin/ads` | `AdCampaignsManager` | Five-placement real-time promotional engine with countdown timers, targeting, and click/impression analytics. |
| `/admin/content` | `ContentMediaManager` | Insights articles, Gallery albums/media with live multi-photo WebP batch upload and `check_media_references()` protected deletion, 24 Careers, Inquiries. |
| `/admin/analytics` | `MonitoringFunnelsManager` | 4-tab Observability Console: Supabase DB (`19 MB`, `41` tables) & `tsl-media` Storage (`56` WebP / `12.24 MB`), SEO & AI Discovery audit, p50/p75 Core Web Vitals, and SEO/CTA Funnels. |
| `/admin/backups` | `BackupRestoreManager` | `super_admin`-only 29-table SHA-256 JSON snapshot export, `system_backups` history, and dry-run-validated chunked upsert restore. |
| `/admin/compliance` | `ComplianceManager` | Read-only Ghana Act 843 `cookie_consents` ledger, RFC 8058 `opt_out_logs`, and `accessibility_feedback` triage inbox. |
| `/admin/users` | `UsersManagementManager` | Staff lifecycle, Interactive Role Editor, Batch User Assignment, and live atomic 8-role x 25-permission matrix with `super_admin` locks. |
| `/admin/account` | `MyAccountManager` | Self-service profile management and audited password updates. |
| `/admin/system` | `SystemConfigManager` | Payment/Email/SMS provider configuration (`test_provider`), **Email Security & Anti-Abuse (`?tab=anti-abuse` Master Kill Switch, daily cap, audit logs)**, Maintenance Mode, and System Audit Logs. |

---

## 6. Deployment (Vercel and Netlify)

### Vercel (Primary Full-Stack Target)
`vercel.json` configures Vite static output (`dist/`), 30-second execution limits for `api/**/*.ts`, live rewrites for `/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, `/.well-known/*`, `Accept: text/markdown` and bot routing to `/api/render`, SPA fallback to `/index.html`, strict security headers (`Strict-Transport-Security`, CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, COOP/CORP, `Referrer-Policy`, `Permissions-Policy` preserving `camera=(self)`), and discovery CORS headers.

### Netlify (Full-Stack Functions v2 and Header Parity)
`netlify/functions/api.ts` implements a Netlify Functions v2 catch-all adapter (`export const config = { path: [...] }`) executing all `19` `/api/*` handlers and dynamic discovery endpoints (`/robots.txt`, `/sitemap.xml`, `/calendar.ics`, `/llms.txt`, `/llms-full.txt`, `/.well-known/*`) directly on Netlify. `netlify.toml` and `public/_redirects` configure SPA fallback, immutable asset caching, public env key exclusions (`SECRETS_SCAN_OMIT_KEYS`), and full security/CORS header parity, while `vite.config.ts` bridges `VITE_*`, `NEXT_PUBLIC_*`, and `SUPABASE_*` public variables seamlessly at build time.

---

## 7. Formal Documentation, Training Manual and Showcase Deliverables

| Deliverable | File Path |
| :--- | :--- |
| Formal Technical and Financial Proposal (Markdown v2.2 — Uniform 3-Installment Schedule) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md` |
| Formal Technical and Financial Proposal (Client Word Document v2.2) | `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx` |
| Comprehensive TSL Sustainability Training Manual (Client Word Document, 41 Live Screenshots) | `docs/TSL_Sustainability_Training_Manual.docx` |
| Comprehensive TSL Sustainability Training Manual (Markdown Companion) | `docs/TSL_Sustainability_Training_Manual.md` |
| Forensic Audit and Technical Requirements Document (TRD v2.2) | `docs/TSL_Website_Audit_and_Technical_Requirements_Document.md` |
| SectorFusion Enterprise 24-Field Project Intake Record | `docs/SectorFusion_Project_Intake_Record.md` |
| Live Application Training Screenshots (`41` Frontend & Admin Console Captures) | `docs/training-screenshots/` |
| Real Ultra-HD 4K Live-App Showcase Captures (`3840×2160` PNG) | `docs/showcase/01-hero-public-platform-4k.png` through `05-admin-badges-templates-4k.png` |
| Verified SectorFusion Enterprise Live Portfolio & Audit Dossiers | `docs/research/sectorfusion-projects-verified.md`, `tsl-live-site-audit.md`, `preregistration-and-sfe-audit.md`, `industry-and-vendor-research.md`, `modern-web-guidance-notes.md` |

# Website Audit and Technical Requirements Document (TRD) — TSL Sustainability and TSL Academy

| Field | Detail |
| :--- | :--- |
| Document Reference | `SFE-TSL-2026-001-TRD` |
| Version | `2.2 — Final Production-Delivered Engineering Requirements Baseline` |
| Issue and Revision Dates | `12 December 2026` (Baseline Audit) / `13 December 2026` (Final Production Architecture Revision) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| Prepared By | SectorFusion Enterprise (`REG: BN555610525` / `GRA TIN: P0062456873`, `https://www.sectorfusionenterprise.com`) |
| Subject Domain | `https://tslsustainability.com` and legacy external registration workflow (`https://preregistration.online/1128`) |
| Commercial & SLA Companion | `SFE-TSL-2026-001` v2.2 (Development Investment: `GHS 37,087.50` across 3 equal installments of `GHS 12,362.50`; Single Unified Annual Maintenance SLA: `GHS 4,800.00 / year`; Illustrated Training Manual: `SFE-TSL-2026-TM`) |
| Classification | Confidential — For Client Review and Engineering Execution |

---

## 1. Document Purpose and Scope

This document records the forensic technical audit of the legacy TSL Sustainability web presence and external event registration workflow, and establishes the complete production-delivered engineering, data, media, invoicing, physical badge printing, multi-signatory certification, custom notification template, security, outbound email anti-abuse, backup/restore, observability, accessibility, and post-launch SLA requirements for the TSL Sustainability and TSL Academy platform. It serves as the technical companion to the commercial proposal (`SFE-TSL-2026-001`) and defines objective acceptance criteria for engineering verification, quality assurance, and production cutover.

---

## 2. Forensic Audit of the Existing Platform

SectorFusion Enterprise conducted a direct browser, source-code, network, and DNS inspection of `https://tslsustainability.com`, its active external workshop registration portal (`https://preregistration.online/1128`), a live December 2026 workshop email campaign, and authoritative DNS records for `tslsustainability.com` on 12 December 2026.

### 2.1 Live Website Audit (`https://tslsustainability.com`)

The legacy production website runs on Apache and PHP CodeIgniter (`ci_session`, returning `Cache-Control: no-store, no-cache, must-revalidate`, which prevents browser back-forward caching) assembled on an unmodified third-party HTML template (Renovix – Business Consulting HTML Template, `rs-theme`), loading legacy jQuery, Bootstrap, Owl Carousel, Slick, GLightbox, and unused DataTables, pdfmake, and JSZip bundles.

| Audit Area | Verified Live Defect | Operational and Reputational Impact |
| :--- | :--- | :--- |
| Language and Metadata | Every page declares `<html lang="zxx">` ("No linguistic content"), repeats identical `<title>TSL - Welcome</title>`, and leaves `<meta name="description" content="">` blank. | Search engines cannot classify document language or page intent; social shares lack titles, previews, and canonical URLs. |
| Crawlability and Structured Data | `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/apple-touch-icon.png` all return HTTP 404. Zero OpenGraph, Twitter Card, canonical tags, or JSON-LD schemas exist. Duplicate content is served on `/` and `/home`. | Poor search indexing (Desktop Lighthouse SEO score: 60/100 on `/home`) and total invisibility to AI search engines and citation crawlers. |
| Template Placeholder Leakage | The top header on every page retains unmodified Renovix placeholder contact links: `mailto:info@renovix.biz` and `tel:+14888444999`. Body copy on `/home` contains a typo: `mailto:info@tslsustainability.co`. | Corporate inquiries directed to non-existent external addresses and foreign phone numbers; undermines institutional authority. |
| Navigation and Broken Relative URLs | All 10 navigation `<li>` items carry `class="active"` simultaneously. Relative links (`href="home"`, `href="about"`, `href="request"`) break completely on nested paths (`/blog/news`, `/blog/events`), causing header links, footer links, and CSS stylesheets to return 404. | Visitors clicking nested articles encounter unstyled, broken navigation dead ends. |
| Malformed Footer HTML and Contrast | Malformed markup (`<div class="col-lg-6>">`) hides all 5 footer navigation links. Black copyright text (`#000000`) on `#0C6460` teal yields a 3.0:1 contrast ratio (fails WCAG AA 4.5:1 minimum). Desktop Lighthouse Accessibility score on `/home` is 88/100 (fails `color-contrast` and `landmark-one-main`). | Footer navigation is inaccessible; site fails WCAG 2.1 Level AA compliance. |
| Services Catalogue (8/8 404 Errors) | All 8 service cards on `/services` link to non-existent Renovix HTML files (`business-analysis.html`, `business-planning.html`, `financial-advices.html`, `project-reporting.html`), returning HTTP 404. | Prospective advisory clients cannot read a single service detail page. |
| Events Page Load Timeout and Payment 404 | `/events` exceeded 36 seconds load time (triggering browser navigation timeout) because 43+ unoptimized, non-lazy-loaded full-resolution JPGs are loaded simultaneously, including a 21.7-megapixel (`3854 x 5628`) poster (`uploads/esg_roundtable.jpg`). Additionally, `style.css` sets `img { max-width: 100%; height: 200%; }`, and the "Make Payment" button links to `/payment` (HTTP 404). | Visitors abandon the events page on standard Ghanaian mobile and office broadband connections; online payment fails completely. |
| On-Site Registration Page (`/register`) | Renders a live placeholder hero (`https://via.placeholder.com/1500x500`), a blocked Wikimedia Visa graphic (`ERR_BLOCKED_BY_ORB`), a Data Policy link pointing back to `/`, mismatched First/Last Name `<label>` bindings, and colliding copy from two expired events (16 December 2025 Roundtable and 18–19 March 2026 Workshop at GHS 6,500). | Unusable registration workflow forcing TSL to outsource active workshop bookings to external links. |
| Blank ESG Page (`/esg`) | Zero body content exists below the hero banner (empty `#EFFDFC` canvas). | Core subject-matter domain of the firm presents an empty page. |
| TSL Academy Page (`/academy`) | Leaves a 50% empty left column on desktop, omits TSL's ISSB Training Partner accreditation (which appears only inside an off-site Smarttag JPEG), and contains no course catalogue, delivery-mode filters, syllabus downloads, online enrollment, or certificate verification. | Academy programmes cannot be discovered, evaluated, or booked natively. |
| News/Blog, Careers, and Request Forms | `/blog` holds only one post (`ESG Summit2025`), throws `Uncaught ReferenceError: $ is not defined`, and fails to filter categories. `/careers` hides all 24 open positions inside a JavaScript-populated `<select>` menu (invisible to search engines) and logs a blocked jQuery SRI error. `/request` throws `Uncaught ReferenceError: form is not defined`. | Zero search visibility for 24 open roles; broken interactive forms and console script failures. |
| Mobile Layout and Contrast | On mobile (`375 x 812`), the fixed-height green hero box on `/home` clips so white fee text overflows onto bright photographs; `#FF6D00` orange text on white produces a 2.82:1 contrast ratio (fails WCAG AA). | Primary workshop calls to action become unreadable on mobile devices. |
| Social Presence and Physical Event Continuity | Zero social links appear in the header, footer, or contact page (only one embedded YouTube channel `UCBFCYxm31dw2EGDFz2QGdAg` / video `95aEOvN9smM` on `/blog`). Conference photographs (`group2.jpg`, `training_1–3.jpg`, `network1–16.jpg`) confirm TSL relies heavily on printed lanyards, name badges, and certificates, yet no digital pipeline connects registration to invoicing, badge printing, check-in, or certificate verification. | Manual spreadsheet reconciliation before every summit and workshop. |

### 2.2 External Event Registration Audit (`https://preregistration.online/1128`)

TSL Academy previously directed participants for its flagship December 2026 IFRS S1 and S2 workshop to a third-party registration form hosted by Smarttag Systems (`https://preregistration.online/1128`, canonical alias `https://eventregistration.online/1128`, using generic PWA manifest "Event Registration" and `#1976d2` theme colour).

| Defect Category | Verified Finding |
| :--- | :--- |
| Locked Image Copy and Missing Logistics | The headline, dates (16–17 December 2026), audience list, learning objectives, and contacts exist only inside a single raster JPEG (`6b02e3aa6d99f.jpeg`, `alt="banner"`). Phone numbers and emails are non-clickable pixels. The page omits venue, city, daily times (8:30 AM – 4:30 PM), delivery mode, facilitators, agenda, and calendar export. The OG cover image (`cover-photo/6b02e2e038e4e.png`) timed out. |
| Broken Phone and Email Validation | `<form noValidate>` disables browser email validation, accepting `"notanemail"` without error. The phone input uses `type="number" min="10"`, which blocks `+233`, spaces, and hyphens, strips leading zeros on Ghanaian numbers, and applies a numeric minimum (`10`) rather than character length. Required-field errors show only a red outline with no explanatory text. |
| Rigid Pricing and Zero Payment Checkout | The fee `<select>` offers a single unlabelled option (`5000`) with no currency code, no regular fee tier (`GHS 7,500`), no automatic corporate group calculation (10% discount for 3+ participants at `GHS 4,500` each), and no seat quantity field. No Paystack, Mobile Money, card, Hubtel, Flutterwave, Stripe, or proforma invoice workflow exists. |
| Clipped Submit Control and Zero Post-Registration Ops | Desktop layout uses a fixed height container (`md:h-[calc(100vh-100px)]`) with a bottom fade overlay that clips the Submit Registration button below the fold. No SMS confirmation, institutional invoice, QR ticket, badge layout export, attendance scanner, or verifiable certificate pipeline exists. |

### 2.3 Email Campaign and Live DNS Authentication Audit (`tslsustainability.com`)

Inspection of TSL Academy's December 2026 email campaign (`docs/Screenshot 2026-12-12 174051.png`) revealed that reminders were dispatched from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>` rather than an `@tslsustainability.com` address. A live DNS-over-HTTPS query of `tslsustainability.com` identified the exact technical root cause:

| Record Type | Host | Live Verified Record | Audit Diagnosis |
| :--- | :--- | :--- | :--- |
| NS | `tslsustainability.com` | `ns1.name.com` – `ns4.name.com` | Managed at Name.com (300-second TTL). |
| MX | `tslsustainability.com` | `10 tslsustainability.com.` | Direct root-domain hosted mail routing. |
| TXT (SPF) | `tslsustainability.com` | `v=spf1 +ip4:169.60.39.100 +ip4:52.118.136.140 +include:_spf.hostedemail.com ~all` | Authorizes hosted mail servers only; does not authorize Brevo or Resend. |
| TXT (DKIM) | `default._domainkey.tslsustainability.com` | 2048-bit RSA key (`default` selector) | Present for hosting mail server only; missing Brevo (`mail._domainkey`) and Resend (`resend._domainkey`) selectors. |
| TXT (DMARC) | `_dmarc.tslsustainability.com` | `v=DMARC1; p=none;` | Monitor-only policy with no `rua=` aggregate reporting mailbox and no enforcement progression. |
| TXT (Verification) | `tslsustainability.com` | `google-site-verification=1lFm0AupjiznQOwtevJZ8LtemmPId2TUO98OHfLn9G8` | Existing Search Console token; must be retained during DNS updates or Cloudflare migration. |

Without authenticated Brevo/Resend DNS records on `tslsustainability.com`, automated workshop reminders fail domain alignment under Google and Yahoo's 2024+ sender rules and fall back to shared vendor domains, degrading inbox placement and executive trust. Equally critical, any automated outbound email integration exposed to public web forms must prevent form-bombing abuse so that neither the Private Email/SMTP host nor Brevo suspends TSL Sustainability's sending privileges.

---

## 3. Ghana Industry and Regulatory Context

The platform architecture directly serves the compliance cycle driven by the **Institute of Chartered Accountants, Ghana (ICAG)** under the Companies Act, 2019 (Act 992) and the ICAG Act, 2020 (Act 1058), which formally adopted **IFRS S1** (*General Requirements for Disclosure of Sustainability-related Financial Information*) and **IFRS S2** (*Climate-related Disclosures*) issued by the ISSB.

| Implementation Phase | Effective Date | Covered Entities in Ghana | Key Statutory Requirements |
| :--- | :--- | :--- | :--- |
| Phase 1: Voluntary Adoption | Annual periods beginning on or after 1 January 2024 (2024–2026) | Early-adopting preparers and regulated institutions | Voluntary reporting to establish controls; aligns with Bank of Ghana climate-related financial risk directives. |
| Phase 2 (Group 1): Mandatory SPIEs | Annual periods beginning on or after 1 January 2027 | Significant Public Interest Entities: GSE-listed firms, regulated banks, insurers, corporate trustees, registered pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement and automobile manufacturing, non-renewable power generation | Mandatory IFRS S1 and S2 reporting across Governance, Strategy, Risk Management, and Metrics and Targets; disclosures placed in the Annual Report after the Directors' Report and before the Independent Auditor's Report, signed by two directors and the Chief Sustainability Officer (or equivalent). |
| Phase 2/3 (Group 2): Mandatory OMAs | Annual periods beginning on or after 1 January 2028 | Other Mandatory Adopters incorporated under Act 992 not exempted | Broad corporate preparer compliance across Ghana's private sector. |
| Public Sector Entities | Tied to IPSASB issuances | Government bodies, SOEs, and public not-for-profit entities | Phased alignment upon issuance of IPSASB sustainability standards. |

Under IFRS S2 and the GHG Protocol Corporate Standard, reporting entities must establish auditable Scope 1 (direct owned or controlled) and Scope 2 (indirect purchased electricity, heating, or cooling) greenhouse gas inventories, with Scope 3 phased in based on materiality and transition reliefs. Independent third-party assurance under **ISSA 5000** (*International Standard on Sustainability Assurance 5000*) is voluntary in an entity's first year of adoption and mandatory from Year 2 onward, progressing from limited assurance toward reasonable assurance performed by ICAG-licensed practitioners.

---

## 4. Target System Architecture and Technology Stack

The platform replaces the legacy PHP template with a decoupled full-stack TypeScript web application backed by Supabase PostgreSQL 17.12, dedicated Supabase Storage (`tsl-media`), and an 18-endpoint edge serverless API layer.

| Architectural Layer | Selected Technology | Engineering Role |
| :--- | :--- | :--- |
| Frontend Application | React 19, TypeScript 5.9 (strict), Vite 6 (`2,628` bundled modules), React Router v7 | 21-route public platform, per-event adaptive TSL Academy booking modal, Premium Invoice viewer/printer, international BadgePrintEngine, multi-signatory CertificateRenderer, native `PerformanceObserver` CWV telemetry, WCAG 2.2 AA accessibility controls, Act 843 cookie consent banner, and lazy-loaded **19-module Admin Console** (with official TSL logo and decoupled sidebar/main scroll). |
| Styling and Design System | Tailwind CSS v4 (`@tailwindcss/vite`), self-hosted latin WOFF2 fonts (`/fonts/*`), CSS custom properties (`tokens.css`, `index.css`) | TSL corporate ESG palette (`#0C6460` Deep Teal, `#024526` Forest Green, `#EFFDFC` Soft Mint, WCAG-compliant amber accent, `#0F172A` Charcoal), `Space Grotesk` headings plus accessible sans-serif body, dynamic `@page` print stylesheets for thermal/PVC badges, A4 invoices, and A4 landscape/portrait certificates. |
| Database and Real-Time Engine | Supabase PostgreSQL 17.12, Row-Level Security (RLS), Supabase Realtime | **41 normalized public tables** across idempotent migrations `001` through `012`, RLS enabled on 100% of tables (`41/41`), `141` active RLS policies, `172`+ indexes with zero unindexed foreign keys, `3` `security_invoker = true` views, hybrid FTS + `pg_trgm` search, and **13 Realtime-published tables** (`11` CMS tables including `partners_sponsors` plus `attendance_logs` and `registration_attendees` for live kiosk/badge print queues). |
| Media Storage and Reference Safety | Supabase Storage (`tsl-media` bucket) + browser Canvas WebP converter (`src/lib/mediaUpload.ts`) + `check_media_references()` RPC | Dedicated public Storage bucket with 4 explicit RLS policies on `storage.objects`, hosting **56 verified WebP assets (`12.24 MB`, 100% `image/webp`)** with zero external hotlinks, live client-side WebP conversion across all Admin uploaders, and reference-protected gallery deletion. |
| Identity, Hardened RBAC and Backup Resilience | Supabase Auth (JWT), `roles`, `role_permissions`, `private.has_permission()`, `private.guard_super_admin_changes()`, `api/backup-restore.ts` | 8 operational roles (`94` role permission grants across 25 granular permissions) with Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix (`admin_set_role_permissions`), permanent `super_admin` and last-super-admin database guards, self-service password/invite recovery, and `super_admin`-only 29-table SHA-256 Backup & Restore snapshots with dry-run validation. |
| Outbound Email Anti-Abuse and Custom Templates | `api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `api/notifications.ts`, `api/unsubscribe.ts`, `PublicFormGuard.tsx`, `notification_templates` | Admin Email/SMS Custom Template Studio (`8` seeded templates), disabled automated replies to unverified external form submitters, mandatory dual-mode CAPTCHA (auto Cloudflare Turnstile + single-use cryptographic SVG arithmetic fallback), honeypot and timing checks, direct `anon` PostgREST write revocations, persistent PostgreSQL rate limiting, fail-closed outbound guard, Admin Master Kill Switch, daily cap, RFC 8058 One-Click Unsubscribe, and full audit log. |
| Edge Serverless API, Monitoring and AI Discovery | **19 TypeScript Serverless Functions** (`api/*.ts` + 6 `api/_lib/*` helpers + Netlify Functions v2 catch-all adapter `netlify/functions/api.ts`) | Venue Entrance Self-Check-In QR (`api/venue-checkin.ts`), Invoices (`api/invoices.ts`), Backup/Restore (`api/backup-restore.ts`), Live DB/Storage/SEO/CWV/Funnel Observability (`api/monitoring.ts`), Privacy-Preserving Telemetry (`api/telemetry.ts`), Payments, Fail-Closed Email/SMS, RFC 5545 `/calendar.ics`, Consent, Unsubscribe, Dynamic `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP MCP (`/api/mcp`), UCP catalog, and Edge Bot/Social/Markdown Renderer (`/api/render`). |
| QR, Printing and Verification Tooling | `qrcode`, `html5-qrcode`, `jsPDF`, `BadgePrintEngine`, `CertificateRenderer`, `InvoiceModal` | Registration QR tickets, 6-digit feature-phone check-in PINs, 8-standard physical/thermal/A4 crop-mark name tag printing, full-screen Check-In Kiosk, A4 institutional invoices, and multi-signatory certificate preview/print/verification. |

---

## 5. Public Frontend, Partners & Sponsors, Security Hygiene and Real-Time CMS Specification

Every visible section, header navigation item, footer column, hero headline, metric, service, academy programme, event, partner/sponsor record, gallery album, news post, career role, leadership biography, and promotional banner is managed through `site_settings`, `cms_sections` (`38` seeded rows covering all public pages via migrations `004` and `010`), `partners_sponsors`, and domain tables with zero hardcoded copy. **Eleven** public CMS tables publish to `supabase_realtime` so edits saved in `/admin` propagate live without redeployment or manual browser refresh.

### 5.1 Public Frontend Security Separation and Partners & Sponsors

Public website chrome enforces strict administrative boundary hygiene. Zero visible "Admin Portal" links or `/admin` anchors appear anywhere in the public `Navbar`, `Footer`, `NotFoundPage`, `MaintenanceGate`, or mobile navigation drawer. Authorized TSL staff navigate to `/admin` directly by URL.

`public.partners_sponsors` (`PartnersSponsorsSection.tsx`, `/admin/partners`) groups institutional partners and event sponsors cleanly across 8 tiers (`strategic_partner`, `regulatory_partner`, `training_partner`, `platinum_sponsor`, `gold_sponsor`, `silver_sponsor`, `institutional_sponsor`, `media_partner`), rendering uploaded WebP logos or crisp typographic monogram cards when no logo is supplied (zero fabricated corporate logos) across Home, About, Events, and Event Detail views.

### 5.2 Public Route Inventory and Live Data Sources (21 Public Views)

| Public Route | Content Scope and Dynamic Data Source |
| :--- | :--- |
| `/` (Home) | CMS-managed hero (`cms_sections`), active interactive ad/campaign placements (`ad_campaigns`), flagship IFRS S1/S2 workshop spotlight (`events`), TSL Academy overview, core advisory services grid (`services`), live Partners & Sponsors (`partners_sponsors`), summit showcase, latest insights (`news_articles`), newsletter sign-up guarded by `<PublicFormGuard>`, and verified Accra office details (`site_settings`). |
| `/about` | Organization overview, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) stored in `about/team` CMS records and projected into `Person` JSON-LD and AI discovery feeds, BlueRock Holdings group context, and live tier-grouped Partners & Sponsors. |
| `/services` and `/services/:slug` | All 9 verified advisory and training services with deliverables, standards framework tags, Storage WebP imagery, and pre-filled advisory inquiry links. |
| `/esg` (ESG Knowledge Hub) | Authoritative Environmental, Social, and Governance pillar guides, Ghana ICAG IFRS S1/S2 2027/2028 compliance roadmap tables, Scope 1 and 2 GHG preparation guidance, and ISSA 5000 limited assurance checklists. |
| `/academy` and `/academy/:slug` | Prominent ISSB Training Partner positioning; filterable programme catalogue across `in_person`, `virtual`, and `hybrid` delivery modes (`6` programmes); structured curricula, learning outcomes, facilitator profiles, technical memos, and CAPTCHA-guarded programme inquiry modal. |
| `/events` and `/events/:slug` | Paginated, filterable, WebP lazy-loaded events directory covering upcoming cohorts and completed flagships, per-event payment indicators, event-specific sponsors, RFC 5545 `<CalendarSyncMenu>`, speaker rosters, agendas, pricing calculators, adaptive registration checkout, and self-service `INV-TSL-YYYY-NNNN` Invoice viewing/printing. |
| `/gallery` | Enterprise image gallery (`3` albums, `34` media items) served as Supabase Storage WebP assets with explicit dimensions, accessible descriptive `alt` text, tag filtering, and native `<dialog>` lightbox viewing. |
| `/insights` and `/insights/:slug` | Editorial articles (`4` seeded), summit reports (with Lite YouTube embed `95aEOvN9smM`), and IFRS/ESG technical memos with pagination, category filtering, item-specific social share `og:image`, and `Article` JSON-LD. |
| `/careers` and `/careers/:slug` | Publicly crawlable directory indexing all 24 authentic TSL career openings (Accra Hybrid) with department filtering, pagination, `JobPosting` JSON-LD schema, and CAPTCHA-guarded online application capture (`career_applications`). |
| `/verify` and `/verify/:code` | Public certificate verification portal with camera QR scanner and manual code lookup invoking `verify_certificate(cert_code)`—returning active/revoked status, non-sensitive award metadata, and the embedded linked template layout so valid credentials can be previewed and printed directly via `CertificateRenderer`. |
| `/contact` | Verified Accra headquarters (`HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana`), clickable phones (`+233 (0) 535 065 476`, `+233 (0) 555 551 917`), verified emails (`info@tslsustainability.com`, `u.abiba@tslsustainability.com`), and categorized inquiry/RFP/academy form protected by `<PublicFormGuard>` and `POST /api/public-submit`. |
| `/unsubscribe`, `/privacy`, `/cookies`, `/terms`, `/accessibility` | RFC 8058 signed one-click email and self-service SMS opt-out portal (`/unsubscribe`), statutory Ghana Act 843 legal pages, persistent `<CookieConsent>` (GPC/DNT-aware), floating `<AccessibilityPanel>`, and CAPTCHA-guarded accessibility feedback intake form. |

---

## 6. Supabase Storage WebP Media Pipeline and Reference Protection

| Component | Technical Specification |
| :--- | :--- |
| Dedicated Public Bucket (`tsl-media`) | Provisioned via `supabase/migrations/006_storage_buckets.sql` with public read delivery, 15 MB per-object limit, and strict MIME allowlist (`image/webp`, `image/jpeg`, `image/png`, `image/avif`, `image/svg+xml`, `application/pdf`). |
| Storage Row-Level Security (`storage.objects`) | Four explicit policies enforce public `SELECT` (`tsl_media_public_select`) and authenticated staff-only `INSERT`, `UPDATE`, and `DELETE` (`tsl_media_staff_insert`, `tsl_media_staff_update`, `tsl_media_staff_delete`) restricted via `private.has_any_role`. |
| Full Legacy Migration and Editorial Imagery | All 49 legacy external images, the 1200x630 OpenGraph card (`brand/tsl-og-default.webp`), and 6 original realistic Accra ESG editorial photographs reside in `tsl-media` as **56 verified `image/webp` objects (`12.24 MB`, 100% WebP)**. Zero external legacy hotlinks remain anywhere in PostgreSQL or source code. |
| Live Browser-Side WebP Conversion (`src/lib/mediaUpload.ts`) | `<AdminImageUploader>` and `<AdminMultiImageUploader>` convert uploaded JPEG, PNG, AVIF, and GIF files in-browser to aspect-preserved WebP (with lossless pass-through for SVG vectors and transparent PNG signatures when needed) and report byte savings across all Admin image fields (Settings, CMS, Services, Academy, Partners, News, Events, Badges, Certificates, Signatory Signatures, Ads, and Gallery batches). |
| Media Reference Dependency Inspector (`check_media_references`) | Migrations `008` and `009` expose staff-only `public.check_media_references(p_urls text[])` scanning all referencing tables (including JSONB fields and normalized query-string URLs). `/admin/content?tab=gallery` displays `In Use · N places` badges with editor jump links and blocks deletion while live references exist (allowing only an audited `super_admin` force-delete override). |

---

## 7. End-to-End Event, Invoicing, International Badge Printing, Check-In Kiosk and Multi-Signatory Certificates

### 7.1 Interactive Real-Time Advertising and Campaign Engine (`ad_campaigns`)
Administrators create and activate campaigns in real time across five placement slots (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with four themes (`emerald`, `gold`, `slate`, `urgent`), live countdown timers, page targeting, active windows, direct registration or CAPTCHA-guarded callback CTAs, and server-side impression/click analytics via `track_ad_event`.

### 7.2 Dynamic Individual, Corporate Group and Walk-In Registration (`create_event_registration`)
Atomic row-locked PostgreSQL booking validates seat availability, enforces accessible international telephone (`type="tel"`) and email validation, supports single or multi-delegate corporate group rosters (`registration_attendees`), automatically applies early-bird rates (`GHS 5,000` vs. `GHS 7,500`) and 3+ delegate 10% group discounts (`GHS 4,500` each), and issues both unique QR pass codes and unique **6-digit numeric feature-phone check-in PINs** (`checkin_pin`). Public bookings pass strictly through `POST /api/public-submit` (direct `anon` RPC execution revoked in Migration `009`); staff enter walk-in nominations inside `/admin/events?tab=registrations`.

### 7.3 Per-Event Configurable Payment Modes and Premium Invoices (`public.invoices`, `api/invoices.ts`, `InvoiceModal`)
Migration `007` adds per-event payment governance (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`) supporting Online + Invoice, Invoice-Only, and Complimentary/Free modes.

Migration `011` adds `public.invoices`, sequence `public.tsl_invoice_seq`, and `public.generate_invoice_number()` producing sequential `INV-TSL-YYYY-NNNN` institutional invoices. `api/invoices.ts` provides staff-authenticated `list`, `get`, `create_from_registration`, and `update_status` (`draft`, `issued`, `paid`, `partially_paid`, `overdue`, `void` — syncing `event_registrations` and logging to `audit_logs`) plus rate-limited delegate lookup `public_get` (exact `registration_code` + `email` match). `InvoiceModal.tsx` renders an A4 print-ready Invoice / Payment Receipt with live TSL WebP logo, corporate header, itemized delegate and early-bird/group discount lines, status seal, Ghana bank settlement details, QR verification seal, Print / Save PDF button, and staff **Email Invoice** dispatch (`send_invoice_email` via `api/notifications.ts`).

### 7.4 Verified Confirmations and RFC 5545 Calendar Sync (`api/calendar.ts`, `api/_lib/ics.ts`)
External confirmation emails and SMS alerts dispatch strictly after verified online payment (`payment_status = 'paid'`) or authenticated staff action, attaching RFC 5545 `.ics` invites (`Africa/Accra` timezone). Visitors subscribe to `/calendar.ics` or download single-event/registration `.ics` files via `<CalendarSyncMenu>`.

### 7.5 International Physical / Thermal Name Tag and PVC Card Print Engine (`BadgePrintEngine`, `badge_templates`)
Upgraded in Migration `011` with 8 additional columns (`preset_standard`, `print_mode`, `show_role_band`, `show_checkin_pin`, `show_sponsors_strip`, `show_lanyard_slot`, `role_colors`, `event_type`) and 5 newly seeded international templates (`6` total templates supporting `8` print standards):
- `cr80_pvc_landscape` (`85.6 x 53.98 mm` ISO 7810 ID-1 PVC card) and `cr80_pvc_portrait` (`53.98 x 85.6 mm`)
- `iso_a6_summit` (`105 x 148 mm` UN/COP/ISSB high-profile executive summit hanging credential with optional sponsors strip)
- `thermal_4x6` (`101.6 x 152.4 mm` 4"x6" fanfold thermal badge stock for Brother/Zebra/Star printers)
- `conference_4x3` (`101.6 x 76.2 mm` 4"x3" horizontal lanyard insert)
- `conference_90x125` (`90 x 125 mm` TSL standard conference portrait pouch)
- `thermal_label_62x100` (`62 x 100 mm` adhesive thermal stick-on name tag label)
- `custom` (any custom `width_mm x height_mm`)

`BadgePrintEngine.tsx` injects dynamic `@page` CSS supporting **Single Thermal / Direct-to-Card PVC** (`one card per page, zero margins`) and **Multi-Up A4 Cut-Sheets with precision hairline crop marks**, displaying 7 WCAG-AA role accent bands (`delegate`, `speaker`, `vip`, `sponsor`, `faculty`, `staff`, `media`), lanyard slot guides, live TSL WebP logo, optional event sponsors strip, scannable QR code, and 6-digit feature-phone `checkin_pin`. Integrated across `/admin/events?tab=badges` (`#badge-studio`), Registration batch print, `/admin/attendance`, and `/admin/kiosk` instant check-in printing.

### 7.6 Dedicated Event Pass Desk and Full-Screen Check-In Kiosk (`/admin/attendance`, `/admin/kiosk`)
`/admin/attendance` (`AttendancePassManager`) enables lookup by Name, Phone, Registration Code, QR, or 6-digit PIN, feature-phone pass SMS dispatch (`send_feature_phone_pass_sms`), lanyard tag batch printing, and undoable `attendance_logs` history. `/admin/kiosk` (`AttendanceKioskPage`) provides a distraction-free full-screen check-in desk combining browser/handheld QR scanning (`html5-qrcode`) with touch-friendly manual PIN check-in and instant badge printing.

### 7.7 Unlimited Multi-Signatory Custom Certificates and Public Verification (`CertificateRenderer`, `certificate_templates`, `/verify/:code`)
Upgraded in Migration `011` (`10` new columns and `3` additional event-type templates -> `4` seeded templates across `workshop`, `summit`, and `masterclass`, plus unlimited admin-created templates across `webinar`, `clinic`, `conference`, `training`, and `all`). `CertificateRenderer.tsx` and `src/lib/certificateExport.ts` provide four layout presets (`classic_institutional`, `modern_executive`, `gold_seal_summit`, `minimal_academic`), A4 Landscape/Portrait orientation, brand colours, embossed seal, CPD hours label, QR verification seal, single/double-brace merge tokens, **1–3 Signatories** with transparent PNG/WebP digital signature upload (`AdminImageUploader`), per-signatory `digital` vs. `manual` mode, a master **Use Digital Signatures / Switch to Manual Wet-Ink Signing** toggle, and a unified **True 300 DPI WYSIWYG Canvas 2D Export Engine** (`3508×2480` landscape / `2480×3508` portrait with embedded PNG `pHYs` 300 DPI metadata) powering exact single-page **Print**, **Download PDF** (`jsPDF`), and **HD 300 DPI PNG** downloads from both `/admin/certificates` and public `/verify/:code`. Migration `012_venue_self_checkin.sql` additionally adds the standalone Venue Entrance QR Self-Check-In workflow (`/checkin`, `/checkin/:slug`, printable A4 entrance standee, Front-Desk Walk-In entry for feature-phone delegates, and live Realtime badge print queue).

### 7.8 Former-Participant CRM and Opt-In Marketing Engine (`contacts`, `marketing_campaigns`, `campaign_deliveries`)
Event delegates, advisory contacts, and newsletter subscribers synchronize into a segmented CRM (`email_opt_in`, `sms_opt_in`, normalized case-insensitive email uniqueness in Migration `009`). Marketing broadcasts pass strictly through the fail-closed outbound email guard, daily send cap, Custom Templates, and RFC 8058 opt-out checks.

---

## 8. Custom Email/SMS Templates and Outbound Email Anti-Abuse Architecture

### 8.1 Custom Email and SMS Notification Templates (`public.notification_templates`, `/admin/templates`)
Administrators manage custom Email and SMS templates mapped by `trigger_key` and `channel` (`email` or `sms`). Five Email templates (`event_registration_confirmed`, `payment_invoice_receipt`, `training_enrollment_confirmed`, `certificate_issued`, `event_reminder`) and three GSM-7 SMS templates (`event_pass_pin_sms`, `payment_confirmed_sms`, `event_broadcast_sms`) are pre-seeded. `api/notifications.ts` implements HTML-escaped token rendering (`renderNotificationTemplate`), exact GSM-7 vs. UCS-2 SMS segment analysis (`analyzeSmsSegments`), `preview_template`, `test_template`, and automatic default-template resolution on live confirmation, invoice, and PIN-pass dispatches.

### 8.2 Defense-in-Depth Anti-Abuse Control Plane

| Security Control | Database / Code Implementation | Operational Protection Effect |
| :--- | :--- | :--- |
| Disabled Unverified External Replies | `email_anti_abuse_settings.disable_unverified_external_replies` (default `true`) enforced inside `assertOutboundEmailAllowed()` and `api/public-submit.ts`; direct `anon` PostgREST writes revoked (`009`). | Public submissions to all 7 public forms NEVER trigger automated outbound emails to unverified external addresses. External confirmations send strictly after verified online payment (`payment_status = 'paid'`) or authenticated staff action. |
| Auto-Selecting Dual-Mode CAPTCHA (`GET /api/captcha`) | `PublicFormGuard.tsx` wired across all 7 public forms. | Automatically enables Cloudflare Turnstile when credentials are configured; otherwise issues a server-backed single-use cryptographic SVG arithmetic challenge stored in `public.captcha_challenges` (5-minute TTL, HMAC-SHA256 hashed, atomic `used_at`, zero client access). |
| Honeypot, Fill Timing and Persistent Rate Limits | Off-screen honeypot (`company_website_url`), `min_form_fill_ms` (default 2,500 ms), and PostgreSQL `form_rate_limits` (default 5/15 min, HTTP 429). | Blocks automated form-fill scripts persistently across serverless cold starts. |
| Fail-Closed Outbound Mail Guard and Master Kill Switch | `loadAntiAbuseSettings()` and `assertOutboundEmailAllowed()` wrapping every dispatch in `api/notifications.ts`; managed in `/admin/system?tab=anti-abuse`. | Fails closed if settings cannot be queried; provides an immediate `<ConfirmDialog>`-protected Master Outbound Email On/Off Kill Switch (`outbound_email_enabled`) and `daily_outbound_email_cap` (default 250/day). |
| RFC 8058 Opt-Out and Security Audit Ledger | `api/unsubscribe.ts`, `public.opt_out_logs`, and `public.email_anti_abuse_logs`. | Enforces signed one-click email and self-service SMS opt-outs and records every blocked/allowed anti-abuse decision for forensic review and CSV export. |

---

## 9. Enterprise Admin Console (19 Modules), Interactive 8-Role RBAC and Backup/Restore

The direct-URL Admin Console (`/admin`) spans **19 lazy-loaded operational modules** (`DashboardOverview`, `CmsManager`, `ServicesManager`, `AcademyManager`, `EventsOperationsManager`, `AttendancePassManager`, `AttendanceKioskPage`, `CertificatesManager`, `PartnersSponsorsManager`, `NotificationTemplatesManager`, `MarketingCrmManager`, `AdCampaignsManager`, `ContentMediaManager`, `MonitoringFunnelsManager`, `BackupRestoreManager`, `ComplianceManager`, `UsersManagementManager`, `MyAccountManager`, and `SystemConfigManager`) plus 3 auth screens (`AdminLogin`, `AdminForgotPassword`, `AdminResetPassword`). All admin views display the official TSL WebP logo inside high-contrast badges, and `AdminRouter.tsx` locks the viewport (`h-dvh overflow-hidden`) so the desktop sidebar `<nav>` and main workspace pane scroll independently (`AdminBackToTop` tracks the main scroll pane).

### 9.1 Eight-Role Institutional Access Hierarchy (`94` Seeded Role Permission Grants across `25` Permissions)

| Role (`public.roles`) | Rank | Operational Scope |
| :--- | :---: | :--- |
| `super_admin` | 100 | Unrestricted platform, security, role/permission governance, Backup & Restore Console, provider credentials, anti-abuse kill switch, maintenance mode, and audit logs. Permanently locked in the permission matrix. |
| `admin` | 85 | Full operational administration across CMS, partners, templates, services, academy, events, finance, marketing, observability, anti-abuse settings, compliance, and non-super-admin staff accounts. Cannot grant, edit, or deactivate `super_admin` accounts. |
| `content_manager` | 60 | CMS sections, navigation/footer structure, partners & sponsors, advisory services, academy programmes, event listings, ads, news, image galleries, careers, inquiries, and accessibility feedback triage. |
| `event_coordinator` | 60 | Academy programmes, events (including per-event payment settings), walk-in and online registrations, invoices, international badge printing, Check-In Kiosk, attendance logs, custom certificates, notification templates, and event galleries. |
| `finance_officer` | 60 | Payment providers, transaction ledger, `INV-TSL-YYYY-NNNN` invoice creation/reconciliation, bank transfer verification, revenue summaries, audit logs, and financial CSV exports. |
| `marketing_officer` | 60 | Interactive ad campaigns, custom Email/SMS templates, participant CRM contacts, opt-in campaigns, observability/funnels, notification providers, media publishing, inquiries, and Act 843 compliance review. |
| `viewer` | 20 | Read-only executive and auditor oversight across dashboards, observability, CMS, events, payments, CRM analytics, inquiries, compliance logs, user directory, settings, and audit logs. |
| `member` | 10 | Registered workshop delegate or portal member restricted strictly to personal profile, registrations, tickets, and issued credentials (zero Admin Console access). |

### 9.2 Interactive RBAC Governance, Backup & Restore and Admin Ergonomics

1. **Interactive Role Editor, Batch Assignment and Atomic Permission Matrix (`/admin/users?tab=roles`):** Super administrators edit role metadata (`update_role`), batch-assign members (`assign_role_members`), and toggle the 8-role x 25-permission matrix via the atomic `public.admin_set_role_permissions()` RPC (Migration `009`). PostgreSQL trigger `private.guard_super_admin_changes()` locks `super_admin` permissions and prevents any caller from demoting, deactivating, or deleting the last active `super_admin`.
2. **Enterprise Backup & Restore Console (`/admin/backups`, `api/backup-restore.ts`):** Restricted strictly to `super_admin` JWT callers. Exports canonical SHA-256-verified JSON snapshots across an FK-ordered **29-table allowlist** (strictly excluding `auth.*`, `user_profiles`, `roles`, `role_permissions`, provider `secret_config`, `captcha_challenges`, `form_rate_limits`, `audit_logs`, and `system_backups`), persists snapshot history to `public.system_backups`, performs server-side `validate` dry-run diff previews against live row counts, and executes `<ConfirmDialog>`-gated (`confirm_restore: true`) chunked upsert restores cleanly.
3. **Self-Service Auth, Compliance and Universal `<ConfirmDialog>`:** Session-independent `/admin/forgot-password`, `/admin/reset-password`, `/admin/accept-invite`, and `/admin/account` flows; Act 843 `cookie_consents`, `opt_out_logs`, and `accessibility_feedback` governance in `/admin/compliance`; structured Header/Footer editors in `/admin/cms?tab=navigation`; standardized `AdminDataTable` pagination/sorting/CSV/bulk actions; and zero native `window.confirm`, `window.alert`, or `window.prompt` calls across all 19 modules.

---

## 10. Modular System Configuration Center and Provider Specifications

Administrators manage external gateway credentials and outbound mail protection inside `/admin/system` (`SystemConfigManager`) with Active/Inactive toggles, Primary Default selection, Sandbox/Live mode, live `test_provider` diagnostics, and PostgreSQL column-level revocation blocking `secret_config` from `anon` and `authenticated` roles.

### 10.1 Configurable Payment Providers

| Provider | Ghana Channel Coverage | Published Rate Baseline (Client Out-of-Scope) | Architectural Role |
| :--- | :--- | :--- | :--- |
| Paystack Ghana | MTN MoMo, Telecel Cash, AT Money, Local/Intl Visa & Mastercard, Apple Pay, Bank Transfer | 1.95% flat per transaction; GHS 0 setup/monthly; T+1 settlement; Payouts GHS 1 (MoMo) / GHS 8 (Bank, GHS 50 min) | Pre-configured Default Primary gateway (sandbox and live modes; HMAC-SHA512 webhook verification). |
| Hubtel Ghana | MTN MoMo, Telecel Cash, AT Money, Cards, GHQR, USSD | ~1.95% standard (1.5%–2.0% by merchant tier); Bank of Ghana licensed Enhanced PSP | Native Ghanaian alternative supporting GHQR and local settlement speed. |
| Flutterwave Ghana | MTN MoMo, Telecel Cash, AT Money, Local/Intl Cards, Multi-currency Africa | MoMo ~1.85%–2.0% (Telecel up to 2.2% on selected schedules); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; Payouts 1.5% MoMo / GHS 10 Bank | Cross-border African summit multi-currency option. |
| Stripe | Global Cards, Apple/Google Pay (no Ghana MoMo) | US standard 2.9% + $0.30 (+1.5% intl + FX) | Optional adapter only (for eligible foreign subsidiary). |
| Bank Transfer / Corporate Invoice | EFT, Bank Deposit, Corporate Cheque | 0% gateway commission | Active companion checkout (and sole mode on Invoice-Only events) reconciled via `INV-TSL-YYYY-NNNN` invoices. |

### 10.2 Configurable SMS Providers

| Provider | Billing Currency | Published Ghana SMS Baseline (Client Out-of-Scope) | Integration Notes |
| :--- | :--- | :--- | :--- |
| Arkesel | GHS (MoMo top-up) | Expiring bundles ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035 | Pre-configured Default Primary SMS gateway; REST JSON API, DLR webhooks, free sandbox. |
| Hubtel SMS | GHS | ~GHS 0.0151/SMS baseline (route dependent) | Direct Ghana telco routing; dashboard-managed Sender ID. |
| mNotify (BMS Africa) | GHS | ~GHS 0.035/SMS small top-ups scaling to ~GHS 0.027/SMS (GHS 1,000+); non-expiring credits | Prepaid alternative for periodic workshop campaigns. |
| Twilio | USD | ~$0.3741 USD/segment outbound to Ghana (>10x local cost) | Optional fallback strictly for non-Ghana international summit attendees. |

*Ghana Telecom Regulatory Constraint:* Custom alphanumeric Sender IDs (maximum 11 characters, such as `TSLAcademy`) require manual carrier whitelisting across MTN, Telecel, and AT (3–14 business days). GSM-7 encodes 160 characters per segment; Unicode/UCS-2 reduces segment capacity to 70 characters (tracked live in `/admin/templates`).

### 10.3 Configurable Email Providers, Brevo SMTP Relay and DNS Remediation Plan

| Provider | Free Tier | Entry Paid Tier (Client Out-of-Scope) | Protocol, Relay and Remediation Notes |
| :--- | :--- | :--- | :--- |
| Brevo (REST API v3 + SMTP Relay) | 300 emails/day (~9,000/mo cap) | Starter from ~$9/mo; Standard from ~$18/mo (unbranded) | Pre-configured Default Primary supporting Brevo REST API v3 and SMTP relay (`smtp-relay.brevo.com:587`) with `.ics` MIME attachments, Custom Templates, and RFC 8058 headers. Shielded by the fail-closed anti-abuse guard and daily cap. Requires publishing `brevo-code` TXT, `mail._domainkey` DKIM, and SPF alignment on `tslsustainability.com`. |
| Resend | 3,000 emails/month (100/day cap) | Pro $20/mo (50,000 emails/mo) | REST API + SMTP relay (`smtp.resend.com`) using dedicated `send.tslsustainability.com` SPF/MX subdomain plus `resend._domainkey` DKIM. |
| Custom SMTP | Included with hosted domain mail | Existing client mailbox hosting | Direct TLS (`587` STARTTLS / `465` implicit TLS) failover via `@tslsustainability.com`, protected against unverified-form abuse. |

*Mandatory DNS Authentication Remediation on `tslsustainability.com`:* Preserve existing `MX`, hosted email SPF entries, and `google-site-verification` TXT record; merge Brevo authorization within RFC 7208 SPF limits (<=10 lookups); publish provider DKIM keys; update `_dmarc.tslsustainability.com` to `v=DMARC1; p=none; rua=mailto:dmarc@tslsustainability.com;`, then stage progression to `p=quarantine` and `p=reject` while keeping spam complaints below 0.1%.

---

## 11. Supabase DB/Storage Monitoring, Dynamic SEO, AI Discovery, Core Web Vitals and Funnels

### 11.1 First-Party Observability and Funnel Architecture (`/admin/analytics`, `api/monitoring.ts`, `api/telemetry.ts`)

| Observability Pillar | Live Data Backing and Operational Visibility |
| :--- | :--- |
| Supabase DB and Storage Monitoring | Hardened `SECURITY DEFINER` RPC `public.admin_get_db_storage_metrics()` (`settings.view`/`service_role` guard) returns live PostgreSQL 17.12 database size (`19 MB` baseline), active/max connections, RLS coverage (`41/41`), per-table row estimates, table/index byte footprints, dead tuples, autovacuum timestamps, and `tsl-media` Storage file count (`56`), total bytes (`12.24 MB`), MIME breakdown, and top 10 largest files. |
| Live SEO and AI Discovery Audit | `api/monitoring.ts` evaluates meta title/description completeness, WebP OG image coverage, live `/sitemap.xml` URL count (`66`), `/robots.txt` AI-bot toggle, `/llms.txt` and 9-tool `/api/mcp` health, and lists specific actionable SEO gaps across published records. |
| Performance and Core Web Vitals (`web_vitals_metrics`) | `src/lib/telemetry.ts` captures zero-PII `LCP`, `INP`, `CLS`, `FCP`, and `TTFB` via native `PerformanceObserver` and posts via `POST /api/telemetry`. `/admin/analytics` aggregates p50/p75 metrics color-coded against Google CWV thresholds (`Good` / `Needs Improvement` / `Poor`), device splits, and per-route p75 tables. |
| SEO / AI Discovery and CTA Funnels (`analytics_events`) | Consent-aware behavioral tracking (`hasConsent('analytics')`, respecting `DNT: 1` and `Sec-GPC: 1`) classifies incoming referrers and UTMs into `organic_search`, `ai_search` (ChatGPT/Perplexity/Claude/Gemini/Copilot), `direct`, `social`, `referral`, and `campaign`, powering the **SEO & AI Discovery Funnel** and the **7-Stage CTA-to-Attendance Funnel** (`Page View` -> `CTA Click` -> `Form Open` -> `Form Submit` -> `Registered` -> `Paid` -> `Checked In`) alongside Top CTAs and Top Landing Pages. |

### 11.2 Dynamic Search, Social OG and AI-Agent Endpoints

| Endpoint or Capability | Technical Specification and Live Data Integration |
| :--- | :--- |
| Dynamic `/robots.txt` (`api/robots.ts`) | Live database-backed policy reading `site_settings.seo_defaults.robots_allow_ai_bots` and `robots_extra_disallow`, publishing `/sitemap.xml`, `/llms.txt`, and `/llms-full.txt`, and permanently disallowing `/admin/` and private `/api/*` endpoints. |
| Dynamic `/sitemap.xml` (`api/sitemap.ts`) | Indexes `66` live URLs across core routes, CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, insights, gallery albums, and 24 career openings with live `lastmod` timestamps. |
| LLM Markdown Indexes (`/llms.txt`, `/llms-full.txt`) | Generates `text/markdown; charset=utf-8` summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership/Staff Directory (zero private PII), TSL Academy courses, events/payment modes, careers, verification URL, and API discovery links. |
| Remote MCP Server (`/.well-known/mcp.json`, `agent.json`, `POST /api/mcp`) | Streamable-HTTP JSON-RPC 2.0 MCP server exposing 9 live tools: `get_organization_profile`, `list_leadership_and_staff`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and Zod-validated `submit_inquiry`. |
| Universal Commerce Protocol (`/.well-known/ucp.json`, `/api/ucp/catalog`) | Publishes structured academy courses, upcoming events, early-bird/group pricing, per-event payment modes, and active checkout methods. |
| Edge Bot, Social Crawler and Markdown Renderer (`api/render.ts`) | Serves clean Markdown on `Accept: text/markdown` or semantic HTML with JSON-LD (`Organization`, `EducationalOrganization`, `Person`, `Service`, `Course`, `Event`, `Article`, `JobPosting`) and item-specific `og:image` / `twitter:image` falling back cleanly to `brand/tsl-og-default.webp`. |
| Browser WebMCP (`src/lib/webmcp.ts`) and Hybrid Search | Feature-detected `navigator.modelContext` tool registry paired with PostgreSQL weighted full-text (`ts_rank_cd`) plus `pg_trgm` fuzzy similarity search (with escaped LIKE wildcards from Migration `009`). |

---

## 12. Functional Requirements Specification (FRS)

| ID | Functional Requirement |
| :--- | :--- |
| FR-01 | Every public page shall render dynamically from `site_settings`, `cms_sections` (`38` seeded sections), `partners_sponsors`, and domain tables with live Supabase Realtime subscription updates across 11 tables and zero hardcoded marketing text. |
| FR-02 | The public header and footer shall eliminate all Renovix placeholders, display verified TSL Sustainability contact details, maintain overflow-safe desktop navigation across `1024px`–`1536px`, and expose zero visible Admin Portal links on public chrome (direct `/admin` URL access only). |
| FR-03 | All 9 ESG advisory and training services shall resolve to dedicated detail pages (`/services/:slug`) with deliverables, applicable frameworks (IFRS S1/S2, GRI, GHG Protocol, ISSA 5000), Storage WebP imagery, and pre-populated advisory inquiry links. |
| FR-04 | `/esg` shall publish structured guidance on Environmental, Social, and Governance pillars alongside Ghana's ICAG IFRS S1/S2 2027/2028 mandatory roadmap, Scope 1 and 2 GHG accounting, and ISSA 5000 limited assurance. |
| FR-05 | TSL Academy (`/academy`) shall highlight TSL's ISSB Training Partner accreditation and support filtering across `in_person`, `virtual`, and `hybrid` delivery modes with full syllabus, cohort views, and CAPTCHA-guarded programme inquiries. |
| FR-06 | The Interactive Ad and Campaign Engine (`ad_campaigns`) shall render active placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) according to page targeting and schedule windows, display live countdowns, protect callback requests via `<PublicFormGuard>`, and record impressions/clicks via `track_ad_event`. |
| FR-07 | Event registration shall execute atomically via `create_event_registration`, enforcing `type="tel"` and RFC-compliant email validation, individual/group rosters, early-bird and 3+ 10% group discounts, unique QR + 6-digit feature-phone `checkin_pin` generation, and per-event payment modes (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`). |
| FR-08 | Payment checkout (`api/payments.ts`) and invoicing (`api/invoices.ts`, `InvoiceModal`) shall route online payments through allowed gateways or issue sequential `INV-TSL-YYYY-NNNN` institutional A4 invoices with itemized discounts, Ghana bank settlement details, delegate self-service view/print (`public_get`), Finance reconciliation, and staff email dispatch (`send_invoice_email`). |
| FR-09 | All 7 public submission forms shall pass through `<PublicFormGuard>` and `POST /api/public-submit` (with direct `anon` PostgREST writes revoked) enforcing dual-mode CAPTCHA (auto Turnstile or cryptographic SVG math), honeypot, fill-timing, and persistent PostgreSQL rate limits, and shall never fire automated external reply emails to unverified submitters (`disable_unverified_external_replies = true`). |
| FR-10 | All outbound emails and SMS dispatches in `api/notifications.ts` shall resolve active default templates from `public.notification_templates` (authored in `/admin/templates` with merge chips, HTML preview, and GSM-7/UCS-2 segment counting), pass through the fail-closed anti-abuse guard (`assertOutboundEmailAllowed`), honour the Master Kill Switch and daily cap, attach RFC 5545 `.ics` invites where applicable, and embed RFC 8058 One-Click Unsubscribe headers. |
| FR-11 | Public visitors and delegates shall access a live subscribable RFC 5545 `/calendar.ics` feed and single-event/registration `.ics` downloads via `<CalendarSyncMenu>`. |
| FR-12 | All platform media assets shall reside as WebP in the `tsl-media` bucket (`56` verified assets, zero external hotlinks), all Admin uploaders shall convert images live to WebP client-side, and Gallery deletions shall enforce `check_media_references()` dependency checks. |
| FR-13 | Event coordinators shall print international physical/thermal/PVC/A4 crop-mark name tags across 8 standards (`BadgePrintEngine`), manage passes and feature-phone PIN SMS at `/admin/attendance`, operate the full-screen QR + manual PIN Check-In Kiosk (`/admin/kiosk`), and manage unlimited event-type multi-signatory certificates (`CertificateRenderer`) with a Digital vs. Manual Wet-Ink Signing toggle. |
| FR-14 | Public visitors and employers shall verify any issued certificate at `/verify/:code` (QR scan or manual entry) through `verify_certificate`, viewing authentic status and previewing/printing the official rendered certificate without exposing private PII. |
| FR-15 | All 24 career openings shall render as crawlable public listings with `JobPosting` JSON-LD and store CAPTCHA-verified candidate submissions in `career_applications`. |
| FR-16 | Administrators shall govern 8 RBAC roles and 25 permissions via the Interactive Role Editor, Batch Assignment, and atomic Permission Matrix (`admin_set_role_permissions`), protected by `private.guard_super_admin_changes()`, alongside self-service password flows and the `super_admin`-only 29-table SHA-256 Backup & Restore Console (`/admin/backups`). |
| FR-17 | The 19-module Admin Console shall display the official TSL WebP logo across all surfaces, decouple sidebar and main workspace scrolling, implement standardized paginated `AdminDataTable` views with bulk actions, structured CMS Navigation/Footer editing, live `PartnersSponsorsManager`, universal accessible `<ConfirmDialog>` modals (zero `window.confirm`), and Maintenance Mode. |
| FR-18 | The platform shall persist Ghana Act 843 cookie preferences (`cookie_consents`, GPC/DNT-aware), RFC 8058 one-click email and SMS opt-outs (`/unsubscribe`, `opt_out_logs`), and WCAG 2.2 AA accessibility feedback (`accessibility_feedback`) inside `/admin/compliance`. |
| FR-19 | Edge endpoints and `/admin/analytics` shall serve dynamic `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, `/llms-full.txt`, 9-tool `/api/mcp`, UCP catalog, `/api/render` (`Person` JSON-LD + item-specific `og:image`), plus live Supabase DB & `tsl-media` Storage metrics (`admin_get_db_storage_metrics`), SEO completeness checks, real p50/p75 Core Web Vitals, 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels. |

---

## 13. Non-Functional Requirements Specification (NFRS)

| Quality Dimension | Engineering Target and Compliance Standard |
| :--- | :--- |
| Performance and Core Web Vitals | Desktop Lighthouse Performance >= 90 (verified 98–100/100 baseline), Mobile >= 80; LCP <= 2.5s; CLS <= 0.1; INP <= 200ms; self-hosted WOFF2 fonts (`font-display: optional`, 1-year immutable caching); WebP assets served from `tsl-media` CDN with lazy loading below the fold; zero `Cache-Control: no-store` on public pages; live CWV tracking in `/admin/analytics`. |
| Security, Anti-Abuse and Secret Isolation | HTTPS with HSTS, strict CSP (`script-src 'self' https://challenges.cloudflare.com`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` preserving `camera=(self)`; 1 MB default API payload cap (15 MB cap strictly on `super_admin` restore); RLS enabled on 100% of public tables (`41/41`, `141` policies) and `tsl-media` Storage objects; zero `raw_user_meta_data` trust; column-level revocation blocking `secret_config` from `anon`/`authenticated`; fail-closed outbound mail guard; Zod validation across all write APIs; zero visible Admin links on public chrome. |
| Privacy and Regulatory Compliance | Aligned with Ghana Data Protection Act, 2012 (Act 843): persistent `cookie_consents` ledger honoring GPC and DNT, RFC 8058 one-click email/SMS opt-out ledger (`opt_out_logs`), dedicated `/privacy`, `/cookies`, `/terms`, and `/unsubscribe` routes, minimal public delegate PII on `/verify/:code`, zero private staff emails in AI discovery/MCP feeds, and immutable administrative audit logging. |
| Accessibility and Modern Web Platform Standards | Full WCAG 2.1 / 2.2 Level AA compliance: minimum 4.5:1 body contrast and 3:1 UI contrast, single `<main>` landmark and skip link, native `<dialog>` modals, `:user-invalid` validation with synced ARIA states, floating `<AccessibilityPanel>`, container-query responsive tables, `prefers-reduced-motion` handling, minimum 44px touch targets, and universal accessible `<ConfirmDialog>` modals. |
| Maintainability, Continuity and Post-Launch SLA | Zero TypeScript errors across `src/` and `api/`, checksum-tracked idempotent SQL migrations (`001`–`012`), automated DB verification (`scripts/verify-db.mjs`: `54/54` pass), automated live API verification (`scripts/test-api-endpoints.mjs`: `68/68` pass), keep-alive Admin Console state with silent tab-focus auth resilience, zero-flash Maintenance Mode, 29-table SHA-256 Backup & Restore console, Master Outbound Email Kill Switch, illustrated `TSL Sustainability Platform Training Manual` (`SFE-TSL-2026-TM`), 30-day post-launch warranty, and one unified optional **Annual Maintenance and Support SLA (`GHS 4,800.00 / year`)**. |

---

## 14. Database Architecture, Storage Policies, Security Matrix and RPC Inventory

The Supabase PostgreSQL 17.12 schema comprises **41 normalized tables** in `public` across idempotent migrations `001` through `012` (`19 MB` live footprint, `41/41` 100% RLS enabled, `141` policies, `172`+ indexes with zero unindexed foreign keys, `3` `security_invoker = true` views, `13` Realtime-published tables, and the `tsl-media` Storage bucket with `4` Storage RLS policies).

| Domain Group | Tables Included | Access Control Summary |
| :--- | :--- | :--- |
| Core Identity, RBAC and Configuration (6) | `user_profiles`, `roles`, `role_permissions`, `site_settings`, `cms_sections`, `audit_logs` | Public `SELECT` on published CMS/settings; `private.has_permission()` gated writes; `roles` and `role_permissions` blocked from `anon` and editable strictly by `super_admin` via `admin_set_role_permissions()`; `private.guard_super_admin_changes()` protects `super_admin` governance; `audit_logs` staff-read only. |
| Advisory, Academy, Events and Partners (7) | `services`, `academy_programs`, `events` (with per-event payment mode columns), `badge_templates` (with 8-standard international print columns), `certificate_templates` (with event-type & multi-signatory columns), `ad_campaigns`, `partners_sponsors` | Public `SELECT` on published/active records; permission-scoped admin writes; Realtime enabled across public CMS tables including `partners_sponsors`. |
| Registrations, Invoices, Attendance and Credentials (6) | `event_registrations`, `registration_attendees` (with 6-digit `checkin_pin`), `invoices` (`INV-TSL-YYYY-NNNN`), `payment_transactions`, `attendance_logs`, `issued_certificates` | Public registration via `POST /api/public-submit` and `create_event_registration` RPC; invoices staff-only via RLS with safe delegate lookup via `api/invoices.ts` (`public_get`); payment updates server-verified; public certificate verification strictly through `verify_certificate` RPC. |
| Editorial, Gallery, Careers and Inquiries (6) | `news_articles`, `gallery_albums`, `gallery_media`, `career_openings`, `career_applications`, `inquiries` | Public `SELECT` on published listings; direct `anon` INSERT revoked (`009`), routing all public writes through CAPTCHA-guarded `POST /api/public-submit`. |
| CRM, Custom Templates and Marketing Broadcasts (4) | `contacts`, `notification_templates` (5 Email + 3 GSM-7 SMS seeded), `marketing_campaigns`, `campaign_deliveries` | Case-insensitive unique `contacts.email` (`009`); `notification_templates` strictly staff-only (`zero anon`); broadcasts governed by fail-closed anti-abuse guard and opt-out rules. |
| Modular Provider Configuration (2) | `payment_providers`, `notification_providers` | `secret_config` column revoked from `anon`/`authenticated`; safe checkout metadata exposed via `public_payment_providers` (`security_invoker = true`); admin views report secret presence without returning raw keys to browser clients. |
| Act 843 Compliance, Opt-Outs and Accessibility (3) | `cookie_consents`, `opt_out_logs`, `accessibility_feedback` | Public submissions routed through server APIs; read-only compliance ledgers (`cookie_consents`, `opt_out_logs`) and `accessibility_feedback` triage restricted to permitted admin roles. |
| Outbound Email Anti-Abuse and Form Security (4) | `email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, `email_anti_abuse_logs` | `captcha_challenges` and `form_rate_limits` strictly server-only (`SUPABASE_SECRET_KEY`); settings and logs restricted to `super_admin`/`admin` with zero `anon` access. |
| Resilience, Telemetry and Observability (3) | `system_backups`, `analytics_events`, `web_vitals_metrics` | `system_backups` restricted to `settings.manage`/`super_admin`; `analytics_events` and `web_vitals_metrics` written exclusively via `POST /api/telemetry` (`service_role`) and readable only by authorized admin roles (`zero anon`). |
| Supabase Storage Bucket (`storage.objects`) | `tsl-media` (public bucket, 15 MB limit, WebP/image/PDF MIME allowlist, `56` WebP files / `12.24 MB`) | 4 explicit Storage RLS policies: public `SELECT` (`tsl_media_public_select`) and staff-only `INSERT`/`UPDATE`/`DELETE`. |

### Key Database Functions, Triggers and RPCs

| Function / Trigger | Execution Role and Purpose |
| :--- | :--- |
| `public.search_tsl_content(query_text, max_results)` | Hybrid weighted full-text (`ts_rank_cd`) and trigram (`similarity`) search with escaped LIKE wildcards (`009`). |
| `public.create_event_registration(...)` | Row-locked transactional registration enforcing per-event payment modes, early-bird/3+ 10% group discounts, capacity sync, unique QR codes, and unique 6-digit feature-phone `checkin_pin` (`008`, `anon` revoked in `009`). |
| `public.generate_invoice_number()` | Sequence-backed (`tsl_invoice_seq`) generator issuing sequential `INV-TSL-YYYY-NNNN` invoice numbers (`011`). |
| `public.verify_certificate(cert_code)` | Public certificate lookup returning verification status (`valid`, `revoked`, `not_found`), non-sensitive award metadata, and embedded safe `rendered_metadata.template` layout for direct preview/print (`011`). |
| `public.check_media_references(p_urls text[])` | Staff-only dependency scanner across all content, template, profile, and settings tables preventing accidental deletion of referenced Gallery media (`008`, `009`). |
| `public.admin_get_db_storage_metrics()` | Hardened `SECURITY DEFINER` RPC (`settings.view`/`service_role` guard) returning live PostgreSQL size, connections, per-table metrics, RLS %, and `tsl-media` Storage breakdown (`011`). |
| `public.admin_set_role_permissions(p_role, p_permissions)` | Atomic `super_admin` RPC updating role-permission mappings without intermediate gaps (`009`). |
| `public.track_ad_event`, `subscribe_newsletter`, `log_auth_event` | Controlled analytics counter, Act 843 opt-in upsert, and authenticated security audit event logger. |
| `private.has_permission` & `private.guard_super_admin_changes` | InitPlan-cached RBAC evaluator and trigger protecting `super_admin` governance and the last active `super_admin`. |

---

## 15. Post-Warranty Annual Maintenance and Support SLA Specification

Following the included 30-calendar-day post-launch engineering warranty, TSL Sustainability may engage SectorFusion Enterprise under one single unified **Annual Maintenance and Support SLA (`GHS 4,800.00 / year`)**, matching Section 13.3 of Commercial Proposal `SFE-TSL-2026-001`.

| SLA Component | Committed Technical Service Level |
| :--- | :--- |
| Routine Platform Updates | Up to 25 routine CMS, event, template, partner, or media updates per month executed upon written client request. |
| Incident and Defect Response | 2-business-day standard bug resolution SLA; same-day critical incident response during flagship TSL workshops, cohorts, and summits; 24-hour priority email and WhatsApp support channel. |
| Security, Database and Storage Maintenance | Monthly dependency and security patching; Supabase PostgreSQL 17 RLS, index, and dead-tuple health review; `tsl-media` Storage capacity monitoring; Cloudflare, SSL, SPF/DKIM/DMARC, and outbound email anti-abuse log oversight. |
| Backup Integrity and Gateway Compatibility | Quarterly dry-run verification of SHA-256 Backup & Restore snapshots; proactive API version maintenance across Paystack, Hubtel, Flutterwave, Brevo, Resend, and Ghana SMS gateways. |
| SEO, Core Web Vitals and AI Discoverability Audits | Quarterly review of `/admin/analytics` SEO completeness, Core Web Vitals (`LCP`, `INP`, `CLS`), Google Search Console, `/sitemap.xml`, `/llms.txt`, and 9-tool `/api/mcp` discovery endpoints. |
| Template Enhancements and Governance | Up to 2 minor badge, invoice, notification, or certificate template enhancements per year plus bi-annual executive technical review call. |

---

## 16. Acceptance Criteria and Verification Matrix

Production handover requires documented verification across twelve objective quality gates (all engineering gates verified green on 13 December 2026):

| Gate | Objective Verification Standard | Verified Status |
| :--- | :--- | :--- |
| 1. Zero Legacy Defect Regression | Zero Renovix contacts, zero 404s across 9 services and `/payment`, `/esg` populated, `/events` sub-2.5s LCP, native adaptive checkout replacing `preregistration.online`, zero visible Admin links on public chrome. | Verified Live |
| 2. Database, Storage and RLS Integrity | `node scripts/verify-db.mjs` passes **54 / 54 checks**: `41/41` public tables RLS-enabled, `141` policies, `172` indexes (`0` unindexed FKs), `11` Realtime tables, `tsl-media` bucket + 4 Storage RLS policies, and `anon` blocked on all private tables and admin RPCs. | **54 / 54 PASS** |
| 3. Serverless API Verification | `node scripts/test-api-endpoints.mjs` passes **68 / 68 checks** across all `18` serverless API endpoints (including Invoices, Backup & Restore, Monitoring, Telemetry, Custom Templates, Anti-Abuse, Payments, Calendar, Opt-Out, Robots, Sitemap, LLMs, 9-tool MCP, UCP, and Render). | **68 / 68 PASS** |
| 4. Outbound Email Anti-Abuse and Custom Templates | All 7 public forms enforce `<PublicFormGuard>` + `POST /api/public-submit`; zero automated outbound replies to unverified external submitters; fail-closed Master Kill Switch blocks dispatches (`403 master_switch_blocked`); `/admin/templates` renders all `8` seeded Email/SMS templates with GSM-7 segment math; RFC 8058 `/unsubscribe` verified. | Verified Live |
| 5. Supabase Storage WebP Media and Reference Guard | All `56/56` platform assets (`12.24 MB`) return `HTTP 200 image/webp` from `tsl-media`; zero legacy external hotlinks remain; client-side WebP uploaders and `check_media_references()` protected deletions verified. | Verified Live |
| 6. Per-Event Payment Modes and Premium Invoices | Online + Invoice, Invoice-Only, and Complimentary/Free registration modes verified; sequential `INV-TSL-YYYY-NNNN` A4 Invoices verified in `InvoiceModal` (delegate `public_get` and Admin reconciliation/email). | Verified Live |
| 7. International Badges, Kiosk and Multi-Signatory Certificates | All `6` seeded international badge templates (`8` standards: CR80 PVC, ISO A6 Summit, 4"x6" Thermal, 4"x3" Lanyard, 90x125mm, 62x100mm Adhesive, Custom mm) verified in `/admin/events?tab=badges`, `/admin/attendance`, and `/admin/kiosk`; unlimited event-type certificates (`4` presets, 1–3 signatories, Digital vs. Manual Wet-Ink toggle) verified in `/admin/certificates` and printable on `/verify/:code`. | Verified Live |
| 8. Admin Console UX, Interactive RBAC and Backup/Restore | All `19` Admin modules verified (`0` `window.confirm`, `0` console errors); official TSL logo verified across all Admin views; decoupled independent sidebar/main scroll verified; Interactive Role Editor/Matrix and last-super-admin trigger verified; 29-table SHA-256 Backup Export & Dry-Run Validation verified in `/admin/backups`. | Verified Live |
| 9. Observability, DB/Storage Monitoring, CWV and Funnels | All `4` tabs of `/admin/analytics` verified with live PostgreSQL 17.12 (`19 MB`) & `tsl-media` Storage metrics, live SEO audit, real `web_vitals_metrics` (`98` samples), and live `analytics_events` (`30` events) populating SEO/AI Discovery and CTA Funnels. | Verified Live |
| 10. TypeScript, Build and Live Browser E2E | `npx tsc --noEmit` (`0` errors), `npx tsc -p tsconfig.node.json --noEmit` (`0` errors), `npm run build` (`2,628` Vite modules, exit `0`), and live Chrome CDP E2E (`0` console errors, `0` failed requests, `0` horizontal overflow) + `5` exact `3840x2160` 4K showcase captures in `docs/showcase/`. | Verified Live |
| 11. Email Authentication Cutover | Verified Brevo REST/SMTP relay delivery and SPF, DKIM, and DMARC pass headers on transactional emails sent from `@tslsustainability.com` during Phase 6 DNS cutover (zero `brevosend.com` fallback). | Cutover Gate |
| 12. Training and Handover | Recorded 2-hour administrator training session covering CMS, Partners, Custom Templates, WebP Uploaders, Event Payment Modes, Invoices, International Badge Printing, Check-In Kiosk, Multi-Signatory Certificates, Interactive RBAC, Backup & Restore, Observability/Funnels, and Outbound Email Anti-Abuse Kill Switch, plus full handover documentation. | Handover Gate |

*SectorFusion Enterprise — Verified Institutional Portfolio Reference: All 10 referenced SectorFusion Enterprise platforms (KSJI FSMS v4.0, AxonPass, SARI FC, ARKADIA FOS, Yish Materials, Free Mobile View Open-Source Extension, BlueRock Holdings, TAHAT Global, SLB Consulting, GHA GHABMIS v4.1, and GHA Boardroom & QR Attendance Suite) are documented in `docs/research/sectorfusion-projects-verified.md` and Section 11.2 of Proposal `SFE-TSL-2026-001`.*

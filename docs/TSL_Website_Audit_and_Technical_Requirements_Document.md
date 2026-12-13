# Website Audit and Technical Requirements Document (TRD) — TSL Sustainability and TSL Academy

| Field | Detail |
| :--- | :--- |
| Document Reference | `SFE-TSL-2026-001-TRD` |
| Version | `2.0 — Production-Delivered Engineering Requirements Baseline` |
| Issue and Revision Dates | `12 December 2026` (Baseline Audit) / `13 December 2026` (Production-Delivered Architecture Revision) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| Prepared By | SectorFusion Enterprise (`REG: BN555610525` / `GRA TIN: P0062456873`) |
| Subject Domain | `https://tslsustainability.com` and legacy external registration workflow (`https://preregistration.online/1128`) |
| Classification | Confidential — For Client Review and Engineering Execution |

---

## 1. Document Purpose and Scope

This document records the forensic technical audit of the legacy TSL Sustainability web presence and external event registration workflow, and establishes the complete production-delivered engineering, data, media, security, outbound email anti-abuse, integration, accessibility, and operational requirements for the TSL Sustainability and TSL Academy platform. It serves as the technical companion to the commercial proposal (`SFE-TSL-2026-001`) and defines objective acceptance criteria for engineering verification, quality assurance, and production cutover.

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
| Social Presence and Physical Event Continuity | Zero social links appear in the header, footer, or contact page (only one embedded YouTube channel `UCBFCYxm31dw2EGDFz2QGdAg` / video `95aEOvN9smM` on `/blog`). Conference photographs (`group2.jpg`, `training_1–3.jpg`, `network1–16.jpg`) confirm TSL relies heavily on printed lanyards, name badges, and certificates, yet no digital pipeline connects registration to check-in, badge printing, or certificate verification. | Manual spreadsheet reconciliation before every summit and workshop. |

### 2.2 External Event Registration Audit (`https://preregistration.online/1128`)

TSL Academy previously directed participants for its flagship December 2026 IFRS S1 and S2 workshop to a third-party registration form hosted by Smarttag Systems (`https://preregistration.online/1128`, canonical alias `https://eventregistration.online/1128`, using generic PWA manifest "Event Registration" and `#1976d2` theme colour).

| Defect Category | Verified Finding |
| :--- | :--- |
| Locked Image Copy and Missing Logistics | The headline, dates (16–17 December 2026), audience list, learning objectives, and contacts exist only inside a single raster JPEG (`6b02e3aa6d99f.jpeg`, `alt="banner"`). Phone numbers and emails are non-clickable pixels. The page omits venue, city, daily times (8:30 AM – 4:30 PM), delivery mode, facilitators, agenda, and calendar export. The OG cover image (`cover-photo/6b02e2e038e4e.png`) timed out. |
| Broken Phone and Email Validation | `<form noValidate>` disables browser email validation, accepting `"notanemail"` without error. The phone input uses `type="number" min="10"`, which blocks `+233`, spaces, and hyphens, strips leading zeros on Ghanaian numbers, and applies a numeric minimum (`10`) rather than character length. Required-field errors show only a red outline with no explanatory text. |
| Rigid Pricing and Zero Payment Checkout | The fee `<select>` offers a single unlabelled option (`5000`) with no currency code, no regular fee tier (`GHS 7,500`), no automatic corporate group calculation (10% discount for 3+ participants at `GHS 4,500` each), and no seat quantity field. No Paystack, Mobile Money, card, Hubtel, Flutterwave, Stripe, or proforma invoice workflow exists. |
| Clipped Submit Control and Zero Post-Registration Ops | Desktop layout uses a fixed height container (`md:h-[calc(100vh-100px)]`) with a bottom fade overlay that clips the Submit Registration button below the fold. No SMS confirmation, QR ticket, badge layout export, attendance scanner, or verifiable certificate pipeline exists. |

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

TSL Sustainability's position as an **ISSB Training Partner** operating **TSL Academy** places the firm directly at the centre of this mandatory 2027–2028 compliance transition. The web platform must therefore function as an authoritative advisory showcase and a controlled, abuse-resistant academy commerce and credentialing engine.

---

## 4. Target System Architecture and Technology Stack

The platform replaces the legacy PHP template with a decoupled full-stack TypeScript web application backed by Supabase PostgreSQL 17, dedicated Supabase Storage (`tsl-media`), and an edge serverless API layer.

| Architectural Layer | Selected Technology | Engineering Role |
| :--- | :--- | :--- |
| Frontend Application | React 19, TypeScript 5.9 (strict), Vite 6, React Router v7 | Modular public platform, per-event adaptive TSL Academy booking modal, QR check-in scanner, WCAG 2.2 AA accessibility controls, Act 843 cookie consent banner, and lazy-loaded 13-module Admin Console. |
| Styling and Design System | Tailwind CSS v4 (`@tailwindcss/vite`), CSS custom properties (`tokens.css`, `index.css`) | TSL corporate ESG palette (`#0C6460` Deep Teal, `#024526` Forest Green, `#EFFDFC` Soft Mint, WCAG-compliant amber accent, `#0F172A` Charcoal), `Space Grotesk` headings plus accessible sans-serif body, print stylesheets for physical badges and A4 landscape certificates. |
| Database and Real-Time Engine | Supabase PostgreSQL 17, Row-Level Security (RLS), Supabase Realtime | 34 normalized public tables across idempotent migrations `001` through `007`, RLS enabled on 100% of tables (34/34), zero unindexed foreign keys, 3 `security_invoker = true` views, hybrid FTS + `pg_trgm` search, and 10 Realtime-published CMS tables propagating updates immediately without page refresh. |
| Media Storage and Conversion Pipeline | Supabase Storage (`tsl-media` bucket) + browser Canvas WebP converter (`src/lib/mediaUpload.ts`) | Dedicated public Storage bucket with 4 explicit RLS policies on `storage.objects`, hosting 56 verified WebP assets (49 migrated assets, branded 1200x630 OG card, and 6 bespoke realistic Accra ESG editorial photographs; zero external hotlinks) plus live client-side WebP conversion across all Admin single-image and multi-photo Gallery uploaders. |
| Identity, Hardened RBAC and Security | Supabase Auth (JWT), `roles`, `role_permissions`, `private.has_permission()`, `private.guard_super_admin_changes()` | 8 operational roles (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`) and 25 granular permissions with Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix, permanent `super_admin` and last-super-admin database guards, and self-service password/invite recovery. |
| Outbound Email Anti-Abuse Architecture | `api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `PublicFormGuard.tsx`, PostgreSQL tables (`email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, `email_anti_abuse_logs`) | Protects SMTP, Private Email, and Brevo accounts from suspension via disabled automated replies to unverified external form submitters, mandatory dual-mode CAPTCHA (auto Cloudflare Turnstile + single-use cryptographic SVG arithmetic fallback), honeypot and timing validation, persistent PostgreSQL rate limiting, fail-closed outbound mail guard, Admin Master Kill Switch, daily email cap, and full audit log. |
| Edge Serverless API and AI Discovery Layer | TypeScript Serverless Functions (`api/**/*.ts` with Vercel and Netlify parity) | Server-side payment orchestration, fail-closed email/SMS dispatch (Brevo REST/SMTP relay, Resend, Custom SMTP, Ghana SMS), RFC 5545 `/calendar.ics` feed and `.ics` attachments, dynamic `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP MCP server (`/api/mcp` including `list_leadership_and_staff`), UCP catalog, and Edge Bot/Social/Markdown Renderer (`/api/render`) with item-specific `og:image`. |
| QR, PDF, and Verification Tooling | `qrcode`, `html5-qrcode`, `jsPDF` | Registration QR ticket generation, browser-camera check-in scanning, print-ready lanyard badge sheets, and downloadable PDF completion certificates. |

---

## 5. Public Frontend, Security Hygiene and 100% Real-Time CMS Specification

Every visible section, header navigation item, footer column, hero headline, metric, service, academy programme, event, gallery album, news post, career role, leadership biography, and promotional banner is managed through `site_settings`, `cms_sections`, and domain tables with zero hardcoded copy. Ten public CMS tables publish to `supabase_realtime` so edits saved in the Admin Console propagate immediately to active visitor sessions without redeployment or manual browser refresh.

### 5.1 Public Frontend Security Separation

Public website chrome enforces strict administrative boundary hygiene. Zero visible "Admin Portal" links or `/admin` anchors appear anywhere in the public `Navbar`, `Footer`, `NotFoundPage`, `MaintenanceGate`, or mobile navigation drawer. Authorized TSL staff and administrators navigate to `/admin` directly by URL, reducing casual administrative surface discovery while keeping desktop header navigation clean and free of search-control overlap across `1024px`, `1280px`, `1366px`, `1440px`, and `1536px` viewports.

### 5.2 Public Route Inventory and Live Data Sources

| Public Route | Content Scope and Dynamic Data Source |
| :--- | :--- |
| `/` (Home) | CMS-managed hero (`cms_sections`), active interactive ad/campaign placements (`ad_campaigns`), flagship IFRS S1/S2 workshop spotlight (`events`), TSL Academy overview, core advisory services grid (`services`), summit showcase, latest insights (`news_articles`), newsletter sign-up guarded by `<PublicFormGuard>`, and verified Accra office details (`site_settings`). |
| `/about` | Organization overview, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) stored in `about/team` CMS records and projected into `Person` JSON-LD and AI discovery feeds, BlueRock Holdings group context, institutional partners (Ministry of Lands and Natural Resources, MESTI, UN Global Compact Network Ghana, AGI), and past summit sponsors. |
| `/services` and `/services/:slug` | All 9 verified advisory and training services (ESG Strategy Crafting; ESG and Sustainability Reporting IFRS S1/S2; Scope 1 and 2 GHG Accounting; Limited Assurance and ISSA 5000 Readiness; Stakeholder Collaboration and Governance; Supply Chain Sustainability; ESG Performance Metrics; Green Finance Counsel; Corporate ESG and IFRS Training), each with deliverables, standards framework tags, Storage WebP imagery, and pre-filled advisory inquiry links. |
| `/esg` (ESG Knowledge Hub) | Replaces the blank legacy page with authoritative Environmental, Social, and Governance pillar guides, Ghana ICAG IFRS S1/S2 2027/2028 compliance roadmap tables, Scope 1 and 2 GHG preparation guidance, and ISSA 5000 limited assurance checklists. |
| `/academy` and `/academy/:slug` | Positions TSL Academy prominently as an ISSB Training Partner; filterable programme catalogue across `in_person`, `virtual`, and `hybrid` delivery modes; structured multi-module curricula, learning outcomes, facilitator profiles, technical memos, CAPTCHA-guarded programme inquiry modal, and upcoming cohort dates. |
| `/events` and `/events/:slug` | High-performance, WebP lazy-loaded events directory (eliminating the 36-second timeout) covering upcoming cohorts (including 16–17 December 2026 IFRS S1/S2 Intensive Workshop and January 2027 Scope 1/2 Virtual Clinic) and completed flagships (March 2026 Roundtable Breakfast Meeting, September 2025 1st Africa Global ESG Summit) with payment-mode indicators, custom invoicing instructions, RFC 5545 calendar sync (`<CalendarSyncMenu>`), speaker rosters, agendas, pricing calculators, and adaptive registration checkout. |
| `/gallery` | Enterprise image gallery organized into albums (`gallery_albums`, `gallery_media`) served as Supabase Storage WebP assets with explicit dimensions, accessible descriptive `alt` text, tag filtering, and native `<dialog>` lightbox viewing. |
| `/insights` and `/insights/:slug` | Editorial articles, summit reports (with Lite YouTube embed `95aEOvN9smM`), and IFRS/ESG technical memos with category filtering, reading metadata, item-specific social share `og:image`, and `Article` JSON-LD. |
| `/careers` and `/careers/:slug` | Publicly crawlable directory indexing all 24 authentic TSL career openings (Accra Hybrid) with department filtering, structured role detail views, `JobPosting` JSON-LD schema, and CAPTCHA-guarded online application capture (`career_applications`). |
| `/verify` and `/verify/:code` | Public certificate verification portal with camera QR scanner (`CertificateQrScannerDialog`) and manual code lookup invoking `verify_certificate(cert_code)` to confirm delegate name, programme title, issue date, and active/revoked status without exposing private contact fields. |
| `/contact` | Verified Accra headquarters (`HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana`), clickable phones (`+233 (0) 535 065 476`, `+233 (0) 555 551 917`), verified emails (`info@tslsustainability.com`, `u.abiba@tslsustainability.com`), and categorized inquiry/RFP/academy form protected by `<PublicFormGuard>` and `POST /api/public-submit`. |
| `/privacy`, `/cookies`, `/terms`, `/accessibility` | Dedicated statutory and governance pages aligned with Ghana Data Protection Act, 2012 (Act 843) and WCAG 2.2 AA, paired with persistent `<CookieConsent>` controls, floating `<AccessibilityPanel>`, and a CAPTCHA-guarded accessibility feedback intake form. |

---

## 6. Supabase Storage WebP Media Pipeline and Live Client-Side Conversion

To eliminate slow full-resolution legacy JPG payloads and third-party image hotlinking (`tslsustainability.com` and `eventregistration.online`), the platform operates a self-contained WebP media architecture on Supabase Storage:

| Component | Technical Specification |
| :--- | :--- |
| Dedicated Public Bucket (`tsl-media`) | Provisioned via `supabase/migrations/006_storage_buckets.sql` with public read delivery, 15 MB per-object limit, and strict MIME allowlist (`image/webp`, `image/jpeg`, `image/png`, `image/avif`, `image/svg+xml`, `application/pdf`). |
| Storage Row-Level Security (`storage.objects`) | Four explicit policies enforce public `SELECT` (`tsl_media_public_select`) and authenticated staff-only `INSERT`, `UPDATE` (supporting `upsert: true` replacements), and `DELETE` (`tsl_media_staff_insert`, `tsl_media_staff_update`, `tsl_media_staff_delete`) restricted via `private.has_any_role` to `super_admin`, `admin`, `content_manager`, `event_coordinator`, and `marketing_officer`. |
| Full Legacy Migration and Editorial Imagery | Migration tooling (`scripts/migrate-images-to-storage.py`, `scripts/migrate-images-to-storage.mjs`, `scripts/media-url-map.json`) converted all 49 external images plus the generated 1200x630 default OpenGraph social card (`brand/tsl-og-default.webp`) and 6 bespoke realistic Accra ESG editorial photographs (Scope 1 & 2 GHG industrial accounting, ISSA 5000 boardroom assurance, Accra green finance, supply chain ESG assessment, IFRS virtual clinic, and ICAG 2027/2028 roadmap briefing) into 56 verified `image/webp` objects organized under `brand/`, `team/`, `services/`, `academy/`, `events/`, `news/`, `gallery/`, `ads/`, `badges/`, and `certificates/`. Zero legacy external image hotlinks remain in PostgreSQL tables, SQL seed files, or frontend/API source code. |
| Live Browser-Side WebP Conversion (`src/lib/mediaUpload.ts`) | Reusable `<AdminImageUploader>` and `<AdminMultiImageUploader>` components decode uploaded JPEG, PNG, AVIF, and GIF files in-browser via `createImageBitmap` / `HTMLCanvasElement`, resize proportionally without upscaling (`maxWidth` 1200px for logos / 1920px for photography, quality 0.85), encode directly to `image/webp` (passing SVG vectors through unaltered), upload to `tsl-media`, and display exact byte-reduction telemetry. |
| Universal Admin Uploader Coverage | Live WebP uploaders replace raw image URL inputs across Global Site Settings (Primary Logo, Dark Logo, 1200x630 Default Social OG Card), CMS Sections, Advisory Services, TSL Academy Programmes, News Articles, Events Cover/Flyer Posters, Badge and Certificate Logos, Ad Campaigns, and Gallery Albums (including concurrent multi-photo batch WebP uploads directly into `gallery_media` with `audit_logs` tracking). |

---

## 7. End-to-End Event, TSL Academy, Per-Event Payment Modes and Calendar Sync

Adapted from SectorFusion Enterprise's TAHAT Global conversion architecture (`SFE-THT-2026-001-R2`) and expanded for paid, invoice-only, and complimentary executive events, the platform unifies nine operational capabilities into one auditable pipeline.

### 7.1 Interactive Real-Time Advertising and Campaign Engine (`ad_campaigns`)
Designed for urgent 8–9 day workshop and summit pushes, administrators create and activate campaigns in real time across five placement slots (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with four visual themes (`emerald`, `gold`, `slate`, `urgent`), live countdown timers (`countdown_end`), page-level targeting (`target_pages`), schedule windows (`starts_at`, `ends_at`), direct registration or CAPTCHA-guarded callback CTAs, and server-side impression and click analytics via `track_ad_event(p_ad_id, p_event_type)`.

### 7.2 Dynamic Individual and Corporate Group Registration (`create_event_registration`)
Atomic PostgreSQL booking locks the target event row, validates seat availability, enforces accessible international telephone (`type="tel"`) and email validation, supports single or multi-delegate corporate group rosters (`registration_attendees`), automatically applies active early-bird or seasonal rates (for example, `GHS 5,000` vs. `GHS 7,500` regular before deadline) and automatic group discounts (10% off for 3+ delegates at `GHS 4,500` each), and generates unique registration and attendee QR tokens. Public submissions pass through `POST /api/public-submit` with mandatory CAPTCHA, honeypot, timing, and rate-limit enforcement; event coordinators may also enter walk-in or telephone nominations directly from `/admin/events?tab=registrations`.

### 7.3 Per-Event Configurable Registration and Payment Modes
Migration `007_anti_abuse_and_event_payments.sql` adds four configuration fields to `public.events` (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, and `payment_instructions`), editable per event in `EventsOperationsManager` (with payment-mode badges and filtering across `online`, `invoice_only`, and `free`) and dynamically enforced across `create_event_registration`, `api/payments.ts`, `EventDetailPage`, and `EventRegistrationModal`:

| Event Payment Mode | Configuration Flags | Dynamic Public Registration and Server Behaviour |
| :--- | :--- | :--- |
| Online Payment and Proforma Invoice | `require_payment = true`, `online_payment_enabled = true` | Displays active global online payment gateways (filtered to `allowed_payment_providers` when an event-specific override is selected) alongside Bank Transfer / Corporate Proforma Invoice and custom `payment_instructions`. Online payment verification triggers receipt and `.ics` confirmation automatically. |
| Invoice / Bank Transfer Only | `require_payment = true`, `online_payment_enabled = false` | Hides all online payment gateways on the registration checkout and coerces `payment_provider = 'bank_transfer'` inside both `create_event_registration` and `api/payments.ts`. Displays custom invoicing instructions for Finance Officer verification before issuing staff-triggered confirmations. |
| Complimentary / Free Registration | `require_payment = false` | Converts `EventRegistrationModal` into a streamlined 2-step flow (Delegate Details + CAPTCHA directly to Instant Confirmed Pass, QR Ticket, Physical Badge code, and Calendar Sync), omitting payment checkout entirely. Records `unit_price = 0`, `discount_amount = 0`, `total_amount = 0`, `payment_status = 'waived'`, `status = 'confirmed'`, and `payment_provider = 'free_registration'`. |

### 7.4 Multi-Provider Online Payment Checkout and Proforma Invoicing (`api/payments.ts`)
Online checkout routes through the active server-configured provider (`paystack`, `hubtel`, `flutterwave`, `stripe`) respecting event-level `require_payment`, `online_payment_enabled`, and `allowed_payment_providers` rules, or generates a tracked Bank Transfer / Corporate Proforma Invoice reference (`bank_transfer`). Server-side webhook and transaction verification updates `payment_transactions` and transitions registration payment status atomically; no paid seat is confirmed solely on browser redirect.

### 7.5 Verified Multi-Channel Confirmations and RFC 5545 Calendar Sync (`api/calendar.ts`, `api/_lib/ics.ts`)
External confirmation emails and Ghanaian SMS alerts dispatch strictly after cryptographically verified online payment (`payment_status = 'paid'`) or authenticated staff confirmation in `/admin`, preventing unverified-form backscatter abuse. Verified email confirmations and dedicated calendar invites attach RFC 5545 `.ics` calendar files (`Africa/Accra` timezone, registration code, venue/virtual URL, and organizer metadata). Public visitors and delegates can also subscribe to the live `/calendar.ics` feed or download single-event (`?slug=`) and per-registration (`?registration=`) `.ics` files via `<CalendarSyncMenu>` (supporting Google Calendar, Outlook, Apple Calendar, and `.ics` download).

### 7.6 Digital QR Tickets and Physical Name Badge / Lanyard Print Sheets (`badge_templates`)
An admin-configurable badge designer supports portrait and landscape dimensions (default `90mm x 125mm`), Storage WebP TSL and partner logos, brand colours, attendee role ribbons, organization labels, and embedded check-in QR codes, exporting print-ready multi-up sheets matched to conference lanyards. Default badge templates are protected against accidental deletion.

### 7.7 QR Code Attendance Check-In and Undoable Session History (`attendance_logs`)
Coordinators use mobile or tablet cameras (`html5-qrcode`) or manual search inside `/admin/events?tab=checkin` to scan attendee badges across multi-day or multi-session events. Scans write operator-attributed entries to `attendance_logs`, displayed in a searchable, filterable Attendance Check-In Logs History table with CSV export and `<ConfirmDialog>`-protected Undo Check-In support.

### 7.8 Configurable Certificate Designer and Public Verification Portal (`certificate_templates`, `issued_certificates`)
Administrators design A4 landscape or portrait certificates with custom borders, Storage WebP ISSB Training Partner and co-host logos, signatory blocks, dynamic participant placeholders, and unique verification QR codes (with default-template delete protection). Certificates can be issued individually or in bulk for checked-in delegates, downloaded as PDFs, emailed by authorized staff, and verified publicly at `/verify/:code` (returning `valid`, `revoked`, or `not_found`).

### 7.9 Former-Participant CRM and Opt-In Marketing Engine (`contacts`, `marketing_campaigns`, `campaign_deliveries`)
Event delegates, advisory contacts, and newsletter subscribers synchronize into a segmented CRM (`email_opt_in`, `sms_opt_in`, organization, sector, attendance history). Marketing officers edit drafts, filter cohorts, and dispatch targeted Email or SMS follow-up broadcasts subject to the fail-closed outbound email guard, daily send cap, and Ghana Act 843 opt-in rules.

---

## 8. Outbound Email Anti-Abuse and Provider Protection Architecture

Unprotected web forms that send automated confirmation emails to arbitrary user-supplied email addresses create a severe operational vulnerability: automated spambots submit fabricated third-party email addresses at scale ("form-bombing" / backscatter abuse), triggering spam complaints, high bounce rates, and rapid account suspension by SMTP hosts, Private Email providers, or Brevo.

To eliminate this risk permanently, Migration `007_anti_abuse_and_event_payments.sql` and server modules (`api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `api/notifications.ts`) implement a defense-in-depth anti-abuse control plane:

| Security Control | Database / Code Implementation | Operational Protection Effect |
| :--- | :--- | :--- |
| Disabled Unverified External Replies | `email_anti_abuse_settings.disable_unverified_external_replies` (default `true`) enforced inside `assertOutboundEmailAllowed()` and `api/public-submit.ts`. | Public submissions to Contact, Academy Inquiry, Ad Callback, Career Application, Newsletter, Accessibility Feedback, and unpaid Event Registration forms NEVER trigger automated outbound emails to unverified external addresses. External confirmations send strictly after verified online payment (`payment_status = 'paid'`) or authenticated staff action. |
| Auto-Selecting Dual-Mode CAPTCHA (`GET /api/captcha`) | `src/components/ui/PublicFormGuard.tsx` wired across all 7 public forms (`ContactPage`, `AcademyInquiryDialog`, `AdCampaignEngine`, `CareerApplicationDialog`, `HomePage`/`Footer` newsletter, `AccessibilityStatementPage`, `EventRegistrationModal`). | Automatically enables Cloudflare Turnstile when `TURNSTILE_SECRET_KEY` and a site key (`TURNSTILE_SITE_KEY`, `VITE_TURNSTILE_SITE_KEY`, or `email_anti_abuse_settings.turnstile_site_key`) are configured. When Turnstile keys are absent, it falls back automatically to a server-issued single-use cryptographic SVG arithmetic challenge persisted in `public.captcha_challenges` (5-minute expiry, HMAC-SHA256 hashed token and answer, atomic `used_at` redemption, zero client/anon table access). |
| Honeypot and Minimum Fill Timing | Hidden off-screen input (`company_website_url`, `aria-hidden="true"`, `tabIndex={-1}`) plus client mount timestamp checked server-side against `min_form_fill_ms` (default 2,500 ms). | Silently detects and rejects automated form-fill scripts (`honeypot_triggered`, `timing_too_fast`) before any database write occurs. |
| Persistent PostgreSQL Rate Limiting | `public.form_rate_limits` indexed on `(ip_hash, form_type, created_at desc)` with zero `anon`/`authenticated` policies; defaults to 5 submissions per 15 minutes (`rate_limit_max_submissions`, `rate_limit_window_minutes`). | Persists across serverless cold starts and multi-instance deployments, returning HTTP 429 (`rate_limited`) on threshold breach. |
| Fail-Closed Outbound Mail Guard and Master Kill Switch | `loadAntiAbuseSettings()` and `assertOutboundEmailAllowed()` in `api/_lib/antiAbuse.ts` wired into `api/notifications.ts`; managed in `/admin/system?tab=anti-abuse` (`get_anti_abuse_status`, `save_anti_abuse_settings`). | If settings cannot be loaded from PostgreSQL, outbound mail defaults to blocked (fail-closed). Super administrators and administrators can toggle the Master Outbound Email On/Off Kill Switch (`outbound_email_enabled`, protected by `<ConfirmDialog>` and a prominent live operational/paused status banner) immediately during any security incident. |
| Daily Outbound Email Cap and Security Audit Log | `daily_outbound_email_cap` (default 250/day) displayed as a live progress meter in `/admin/system?tab=anti-abuse`; every security decision logged to `public.email_anti_abuse_logs` (`event_type`, `form_type`, `ip_hash`, `recipient_domain`, `provider_key`, `details`). | Prevents runaway mail spikes from exceeding provider quotas (such as Brevo's 300/day free tier) and provides a filterable, CSV-exportable security forensics ledger (`master_switch_blocked`, `daily_cap_blocked`, `unverified_reply_blocked`, `captcha_failed`, `honeypot_triggered`, `timing_too_fast`, `rate_limited`, `allowed`). |

---

## 9. Enterprise Admin Console, Interactive 8-Role RBAC, Self-Service Passwords and Compliance

The direct-URL Admin Console (`/admin`) spans 13 lazy-loaded operational modules (`DashboardOverview`, `CmsManager`, `ServicesManager`, `AcademyManager`, `EventsOperationsManager`, `CertificatesManager`, `MarketingCrmManager`, `AdCampaignsManager`, `ContentMediaManager`, `ComplianceManager`, `UsersManagementManager`, `MyAccountManager`, and `SystemConfigManager`) protected by server-verified JWT authentication, 8 database-backed RBAC roles (`public.roles`), and 25 granular permissions (`public.role_permissions`, checked via `private.has_permission()`).

### 9.1 Eight-Role Institutional Access Hierarchy

| Role (`public.roles`) | Rank | Operational Scope |
| :--- | :---: | :--- |
| `super_admin` | 100 | Unrestricted platform, security, role/permission governance, provider credentials, anti-abuse kill switch, maintenance mode, and audit logs. Permanently locked in the permission matrix. |
| `admin` | 85 | Full operational administration across CMS, services, academy, events, finance, marketing, anti-abuse settings, compliance, and non-super-admin staff accounts. Cannot grant, edit, or deactivate `super_admin` accounts. |
| `content_manager` | 60 | CMS sections, navigation/footer structure, advisory services, academy programmes, event listings, ads, news, image galleries, careers, inquiries, and accessibility feedback triage. |
| `event_coordinator` | 60 | Academy programmes, events (including per-event payment settings), walk-in and online registrations, badge templates, QR check-in desk, attendance logs, certificates, and event galleries. |
| `finance_officer` | 60 | Payment providers, transaction ledger, bank transfer proforma verification, revenue summaries, audit logs, and financial CSV exports. |
| `marketing_officer` | 60 | Interactive ad campaigns, participant CRM contacts, opt-in email/SMS campaigns, notification providers, media publishing, inquiries, and Act 843 cookie consent audit review. |
| `viewer` | 20 | Read-only executive and auditor oversight across dashboards, CMS, events, payments, CRM analytics, inquiries, cookie consent logs, user directory, settings, and audit logs. |
| `member` | 10 | Registered workshop delegate or portal member restricted strictly to personal profile, registrations, tickets, and issued credentials (zero Admin Console access). |

### 9.2 Interactive Role Management, Batch Assignment and Super-Admin Protection

Inside `/admin/users?tab=roles` (`UsersManagementManager` backed by `api/admin-users.ts`), super administrators operate three integrated governance workflows:

1. Interactive Role Editor (`update_role`): updates role display names and institutional descriptions stored in `public.roles` with immediate UI synchronization.
2. Batch User Assignment (`assign_role_members`): searches staff and members (`All`, `Not in role`, `In role` filters) and assigns or updates role membership in batch with itemized outcome summaries.
3. Live Toggleable Permission Matrix (`set_role_permissions`): displays all 25 granular permissions across all 8 roles in a zero-clipping desktop matrix with a sticky unsaved-changes review bar and Reset control. The `super_admin` column is permanently locked in both UI and API, and PostgreSQL trigger `private.guard_super_admin_changes()` enforces that non-`super_admin` callers can never grant, modify, or revoke `super_admin` rows and that NO caller—including `super_admin` or `service_role`—can ever demote, deactivate, or delete the last active `super_admin` account.

### 9.3 Self-Service Account Security, Bulk Actions and Universal `<ConfirmDialog>`

Staff onboarding and recovery execute through dedicated session-independent routes (`/admin/forgot-password`, `/admin/reset-password`, `/admin/accept-invite`) alongside `/admin/account` (`MyAccountManager`) for self-service profile updates and password changes, enforcing `must_change_password` flags and recording `sign_in`, `password_changed`, and `password_reset_requested` events via `public.log_auth_event`.

Every operational table implements the standardized `AdminDataTable` contract: configurable pagination (`10`, `25`, `50`, `100` rows), visible range counts, multi-field filters, `aria-sort` sorting, debounced search, tabular numeric alignment (`font-variant-numeric: tabular-nums`), filtered CSV export, and multi-select bulk actions (including bulk role updates, bulk activate/deactivate, bulk Move to Album on `gallery_media`, and bulk status updates/deletes). All destructive or high-impact actions across all 13 modules require an accessible native `<ConfirmDialog>` confirmation (zero `window.confirm`, `window.alert`, or `window.prompt` calls anywhere in the Admin Console).

### 9.4 Ghana Act 843 Cookie Consent Ledger, Accessibility Triage and Maintenance Mode

In `/admin/compliance` (`ComplianceManager`), authorized roles inspect the read-only Ghana Data Protection Act, 2012 (Act 843) `cookie_consents` audit ledger (policy version, anonymous visitor ID, category selections, SHA-256 user-agent hash, timestamp, CSV export) and manage the `accessibility_feedback` triage inbox (`new`, `in_progress`, `resolved`, `archived`, resolution notes, assignment, and single/bulk `<ConfirmDialog>` deletes).

In `/admin/cms?tab=navigation`, content managers edit Header Navigation links and Footer Column groups through structured Up/Down reorder forms (zero raw JSON editing). For operational maintenance windows, super administrators toggle the Scheduled Downtime Notice Banner or Full Maintenance Mode in `/admin/system?tab=maintenance`, shielding public routes with a branded institutional notice while preserving direct `/admin` console access.

---

## 10. Modular System Configuration Center and Provider Specifications

Administrators manage external gateway credentials and outbound mail protection inside `/admin/system` (`SystemConfigManager`) featuring dedicated tabs for Payment Providers, Email Providers, SMS Providers, **Email Security and Anti-Abuse (`?tab=anti-abuse`)**, Maintenance Mode, and System Audit Logs. All provider modules support Active/Inactive toggles, Primary Default selection, Sandbox/Live mode, one-click live `test_provider` diagnostics (`last_tested_at`, `last_test_status`, `last_test_message`), and strict server-side secret isolation (`secret_config` column privileges revoked from `anon` and `authenticated` roles).

### 10.1 Configurable Payment Providers

| Provider | Ghana Channel Coverage | Published Rate Baseline (Client Out-of-Scope) | Architectural Role |
| :--- | :--- | :--- | :--- |
| Paystack Ghana | MTN MoMo, Telecel Cash, AT Money, Local/Intl Visa & Mastercard, Apple Pay, Bank Transfer | 1.95% flat per transaction; GHS 0 setup/monthly; T+1 settlement; Payouts GHS 1 (MoMo) / GHS 8 (Bank, GHS 50 min) | Pre-configured Default Primary gateway (sandbox and live modes; HMAC-SHA512 webhook verification). |
| Hubtel Ghana | MTN MoMo, Telecel Cash, AT Money, Cards, GHQR, USSD | ~1.95% standard (1.5%–2.0% by merchant tier); Bank of Ghana licensed Enhanced PSP | Native Ghanaian alternative supporting GHQR and local settlement speed. |
| Flutterwave Ghana | MTN MoMo, Telecel Cash, AT Money, Local/Intl Cards, Multi-currency Africa | MoMo ~1.85%–2.0% (Telecel up to 2.2% on selected schedules); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; Payouts 1.5% MoMo / GHS 10 Bank | Cross-border African summit multi-currency option. |
| Stripe | Global Cards, Apple/Google Pay (no Ghana MoMo) | US standard 2.9% + $0.30 (+1.5% intl + FX) | Optional adapter only. Ghana is on Stripe's Extended Network; Ghana-registered entities cannot open direct Stripe accounts and must use Paystack or an eligible foreign subsidiary. |
| Bank Transfer / Corporate Invoice | EFT, Bank Deposit, Corporate Cheque | 0% gateway commission | Active companion checkout (and sole mode on Invoice-Only events) reconciled by Finance Officers. |

### 10.2 Configurable SMS Providers

| Provider | Billing Currency | Published Ghana SMS Baseline (Client Out-of-Scope) | Integration Notes |
| :--- | :--- | :--- | :--- |
| Arkesel | GHS (MoMo top-up) | Expiring bundles ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035 | Pre-configured Default Primary SMS gateway; REST JSON API, DLR webhooks, free sandbox. |
| Hubtel SMS | GHS | ~GHS 0.0151/SMS baseline (route dependent) | Direct Ghana telco routing; dashboard-managed Sender ID. |
| mNotify (BMS Africa) | GHS | ~GHS 0.035/SMS small top-ups scaling to ~GHS 0.027/SMS (GHS 1,000+); non-expiring credits | Reliable prepaid alternative for periodic workshop campaigns. |
| Twilio | USD | ~$0.3741 USD/segment outbound to Ghana (>10x local cost) | Optional fallback strictly for non-Ghana international summit attendees. |

*Ghana Telecom Regulatory Constraint:* Custom alphanumeric Sender IDs (maximum 11 characters, such as `TSLAcademy`) require manual carrier whitelisting across MTN, Telecel, and AT (typically several days to 2 weeks). Generic labels (`Info`, `Verify`) are rejected. Standard GSM-7 encoding bills 160 characters per segment; Unicode/emojis reduce segment capacity to 70 characters.

### 10.3 Configurable Email Providers, Brevo SMTP Relay and DNS Remediation Plan

| Provider | Free Tier | Entry Paid Tier (Client Out-of-Scope) | Protocol, Relay and Remediation Notes |
| :--- | :--- | :--- | :--- |
| Brevo (REST API v3 + SMTP Relay) | 300 emails/day (~9,000/mo cap) | Starter from ~$9/mo (5,000+/mo, no daily cap); Standard from ~$18/mo (unbranded) | Pre-configured Default Primary supporting both Brevo REST API v3 and authenticated Brevo SMTP relay (`smtp-relay.brevo.com:587`) with RFC 5545 `.ics` MIME attachments. Protected by the fail-closed anti-abuse guard and daily cap (`daily_outbound_email_cap`). Requires publishing `brevo-code` TXT, `mail._domainkey` DKIM, and SPF alignment on `tslsustainability.com` to eliminate `brevosend.com` fallback. |
| Resend | 3,000 emails/month (100/day cap; up to 3 domains) | Pro $20/mo (50,000 emails/mo) | REST API + SMTP relay (`smtp.resend.com`); uses dedicated `send.tslsustainability.com` SPF/MX subdomain plus `resend._domainkey` DKIM without bloating root SPF lookups. |
| Custom SMTP | Included with hosted domain mail | Existing client mailbox hosting | Direct TLS (`587` STARTTLS / `465` implicit TLS) dispatch via `@tslsustainability.com` mailbox for operational failover, strictly protected against unverified-form abuse. |

*Mandatory DNS Authentication Remediation on `tslsustainability.com`:* Preserve existing `MX`, hosted email SPF entries, and `google-site-verification` TXT record; merge Brevo authorization cleanly within the single-root-SPF RFC 7208 limit (<=10 DNS lookups); publish provider DKIM keys; update `_dmarc.tslsustainability.com` immediately to `v=DMARC1; p=none; rua=mailto:dmarc@tslsustainability.com;`, then advance to `p=quarantine` and `p=reject` after 14–30 days of verified alignment reports; include RFC 8058 One-Click Unsubscribe headers on marketing broadcasts while keeping spam complaints below 0.1%.

---

## 11. Dynamic Admin-Driven SEO, AI Discovery, Social OG Sharing and Staff Directory

Every crawler directive, sitemap entry, social preview card, and AI-agent catalog is generated dynamically from live Supabase PostgreSQL tables so updates published by TSL administrators across News, Events, Academy programmes, Services, Galleries, Careers, and Leadership/Staff profiles propagate immediately without redeployment.

| Endpoint or Capability | Technical Specification and Live Data Integration |
| :--- | :--- |
| Dynamic Crawler Governance (`/robots.txt` via `api/robots.ts`) | Replaces static `public/robots.txt` with a live database-backed handler reading `site_settings.seo_defaults.robots_allow_ai_bots` and `seo_defaults.robots_extra_disallow` (configured directly in `/admin/cms?tab=settings` alongside quick-inspect links), publishing canonical host pointers to `/sitemap.xml`, `/llms.txt`, and `/llms-full.txt`, and permanently disallowing `/admin/` and `/api/admin-*`. |
| Dynamic XML Sitemap (`/sitemap.xml` via `api/sitemap.ts`) | Pulls all core routes, published CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, news articles, gallery albums, and 24 career openings with live `lastmod` timestamps. |
| LLM Markdown Indexes (`/llms.txt`, `/llms-full.txt` via `api/llms.ts`) | Generates `text/markdown; charset=utf-8` concise summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership and Staff Directory (without private emails or auth PII), TSL Academy courses, active events with pricing and payment modes, careers, verification URL, and API discovery links. |
| Remote MCP Server and Manifests (`/.well-known/mcp.json`, `agent.json`, `POST /api/mcp`) | Implements JSON-RPC 2.0 over Streamable HTTP (`initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`) exposing 9 live Supabase tools: `get_organization_profile`, `list_leadership_and_staff`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and Zod-validated `submit_inquiry`. |
| Universal Commerce Protocol (`/.well-known/ucp.json`, `/api/ucp/catalog`) | Publishes structured academy courses, upcoming events, early-bird and group pricing rules, per-event payment modes (`online`, `invoice_only`, `free`), and active checkout methods for agentic commerce discovery. |
| Edge Bot, Social Crawler and Markdown Renderer (`api/render.ts`) | Detects `Accept: text/markdown` headers and social/AI crawlers (`WhatsApp`, `facebookexternalhit`, `Twitterbot`, `LinkedInBot`, `Slackbot`, `TelegramBot`, `Discordbot`, `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `ClaudeBot`), returning clean Markdown or lightweight semantic HTML with JSON-LD (`Organization`, `EducationalOrganization`, `Person` for Leadership/Staff on `/about`, `Service`, `Course`, `Event`, `Article`, `JobPosting`). |
| Dynamic Item-Specific Social Share `og:image` (`api/render.ts` & `src/lib/mediaDefaults.ts`) | Resolves each entity's dedicated Supabase Storage WebP cover or poster image (such as an event banner, article cover, service photo, or album cover) into `og:image` and `twitter:image` (`summary_large_image`), falling back cleanly through Admin-configured `seo_defaults.og_image` (`brand/tsl-og-default.webp`, 1200x630) and organization logo (`brand/tsl-logo.webp`). |
| Browser-Side WebMCP (`src/lib/webmcp.ts`) and Hybrid Search (`search_tsl_content`) | Feature-detects `navigator.modelContext` to register interactive browser tools with graceful fallback, paired with PostgreSQL weighted full-text (`ts_rank_cd`) plus `pg_trgm` fuzzy similarity search across services, academy programmes, events, insights, and careers. |

---

## 12. Functional Requirements Specification (FRS)

| ID | Functional Requirement |
| :--- | :--- |
| FR-01 | Every public page shall render dynamically from `site_settings`, `cms_sections`, and domain tables with live Supabase Realtime subscription updates and zero hardcoded marketing text. |
| FR-02 | The public header and footer shall eliminate all Renovix placeholders, display verified TSL Sustainability contact details, enforce non-overlapping desktop search layout across `1024px`–`1536px`, and expose zero visible Admin Portal links on public chrome (direct `/admin` URL access only). |
| FR-03 | All 9 ESG advisory and training services shall resolve to dedicated detail pages (`/services/:slug`) with deliverables, applicable frameworks (IFRS S1/S2, GRI, GHG Protocol, ISSA 5000), Storage WebP imagery, and pre-populated advisory inquiry links. |
| FR-04 | `/esg` shall publish full structured guidance on Environmental, Social, and Governance pillars alongside Ghana's ICAG IFRS S1/S2 2027/2028 mandatory roadmap, Scope 1 and 2 GHG accounting, and ISSA 5000 limited assurance. |
| FR-05 | TSL Academy (`/academy`) shall highlight TSL's ISSB Training Partner accreditation and support filtering across `in_person`, `virtual`, and `hybrid` delivery modes with full syllabus, cohort views, and CAPTCHA-guarded programme inquiries. |
| FR-06 | The Interactive Ad and Campaign Engine (`ad_campaigns`) shall render active placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) according to page targeting and schedule windows, display live countdowns, protect callback requests via `<PublicFormGuard>`, and record impressions/clicks via `track_ad_event`. |
| FR-07 | Event registration shall execute atomically via `create_event_registration`, validating capacity, enforcing `type="tel"` and RFC-compliant email validation, supporting individual and corporate group rosters, calculating early-bird pricing and 3+ delegate 10% group discounts, and dynamically adapting to per-event payment modes (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`). |
| FR-08 | Payment checkout (`api/payments.ts`) shall enforce per-event payment settings, route online payments through allowed active gateways (`paystack`, `hubtel`, `flutterwave`, `stripe`) or generate a `bank_transfer` proforma reference, and confirm paid transactions exclusively via server-side verification/webhooks. |
| FR-09 | All 7 public submission forms shall pass through `<PublicFormGuard>` and `POST /api/public-submit` enforcing dual-mode CAPTCHA (auto Turnstile or server-issued single-use cryptographic SVG arithmetic challenge), honeypot, fill-timing, and persistent PostgreSQL rate limits, and shall never fire automated external reply emails to unverified submitters (`disable_unverified_external_replies = true` default). |
| FR-10 | All outbound emails in `api/notifications.ts` shall pass through the fail-closed anti-abuse guard (`assertOutboundEmailAllowed`), honouring the Admin Master Outbound Email Kill Switch (`outbound_email_enabled`), daily outbound email cap (`daily_outbound_email_cap`), and logging every security event to `email_anti_abuse_logs`. Verified paid or staff-triggered confirmations shall attach RFC 5545 `.ics` invites. |
| FR-11 | Public visitors and delegates shall access a live subscribable RFC 5545 `/calendar.ics` feed and single-event/registration `.ics` downloads via `<CalendarSyncMenu>`. |
| FR-12 | All platform media assets shall be hosted as WebP in the public `tsl-media` Supabase Storage bucket (with staff-only write RLS) eliminating legacy external hotlinks, and all Admin image fields (including multi-photo batch Gallery uploads) shall convert uploads live to WebP client-side before storage. |
| FR-13 | Event coordinators shall register walk-in/manual delegates, configure print-ready physical name badge layouts (`badge_templates` with default-delete protection), scan attendee QR codes via browser camera (`html5-qrcode`) into `attendance_logs` (with undoable history), and issue verifiable certificates (`certificate_templates`, `issued_certificates`). |
| FR-14 | Public visitors and employers shall verify any issued certificate at `/verify/:code` (via manual entry or camera QR scan) through `verify_certificate`, returning authentic delegate and programme metadata or revocation status without exposing private contact data. |
| FR-15 | All 24 career openings shall render as crawlable public listings with `JobPosting` JSON-LD and store CAPTCHA-verified candidate submissions in `career_applications`. |
| FR-16 | Administrators shall govern 8 RBAC roles and 25 permissions via the Interactive Role Editor, Batch User Assignment, and live toggleable Permission Matrix in `/admin/users?tab=roles`, protected by permanent `super_admin` and last-super-admin database triggers, alongside self-service Forgot/Reset/Accept-Invite/Change Password flows. |
| FR-17 | Every Admin module shall implement standardized paginated `AdminDataTable` controls, multi-select bulk actions, structured CMS Navigation/Footer editing, universal accessible `<ConfirmDialog>` delete confirmations (zero `window.confirm`), provider live `test_provider` diagnostics, CRM broadcasts, audit trails, and Maintenance / Scheduled Downtime Mode. |
| FR-18 | The platform shall persist Ghana Act 843 cookie preferences (`cookie_consents`), provide a floating WCAG 2.2 AA `<AccessibilityPanel>` and public accessibility reporting form (`accessibility_feedback`), and expose both inside `/admin/compliance`. |
| FR-19 | Edge serverless endpoints shall dynamically serve database-backed `/robots.txt` (`api/robots.ts` with Admin AI-bot and disallow controls), `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent.json`, `/.well-known/ucp.json`, `/api/ucp/catalog`, 9-tool `POST /api/mcp` (including `list_leadership_and_staff`), and `/api/render` (incorporating Leadership/Staff `Person` JSON-LD and item-specific `og:image` with `brand/tsl-og-default.webp` fallback). |

---

## 13. Non-Functional Requirements Specification (NFRS)

| Quality Dimension | Engineering Target and Compliance Standard |
| :--- | :--- |
| Performance and Core Web Vitals | Desktop Lighthouse Performance >= 90, Mobile >= 80; LCP <= 2.5s; CLS <= 0.1 (explicit `width`/`height` on all images); INP <= 200ms (tasks < 50ms); WebP assets delivered from `tsl-media` Storage CDN with lazy loading below the fold (`fetchpriority="high"` reserved strictly for hero LCP images); eliminate `Cache-Control: no-store` on public pages to preserve browser bfcache. |
| Security, Anti-Abuse and Secret Isolation | HTTPS with HSTS; strict security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` preserving `camera=(self)` for QR check-in); Row-Level Security enabled on 100% of public PostgreSQL tables (34/34) and `tsl-media` Storage objects; zero `raw_user_meta_data` authorization trust; column-level revocation blocking `secret_config` from `anon` and `authenticated` roles; fail-closed outbound mail guard preventing SMTP/Private Email/Brevo suspension; Zod server-side input validation across all write APIs; zero visible Admin links on public chrome. |
| Privacy and Regulatory Compliance | Aligned with the Ghana Data Protection Act, 2012 (Act 843): persistent `cookie_consents` ledger with policy versioning and hashed user-agent telemetry, explicit Email and SMS opt-in records (`email_opt_in`, `sms_opt_in`), dedicated `/privacy`, `/cookies`, and `/terms` pages, minimal public exposure of delegate PII on `/verify/:code`, zero private staff emails leaked in AI discovery/MCP feeds, and immutable administrative audit logging. |
| Accessibility and Modern Web Platform Standards | Full WCAG 2.1 / 2.2 Level AA compliance: minimum 4.5:1 body text contrast and 3:1 UI contrast (replacing legacy `#FF6D00` and black-on-teal defects); single `<main>` landmark and skip link; native `<dialog>` modals with Safari light-dismiss pointer fallback; `:user-invalid` post-interaction form validation paired with synced `aria-invalid` and live announcements; floating `<AccessibilityPanel>` display adjustments; responsive container-query tables; case-by-case `prefers-reduced-motion` handling; minimum 44px–48px touch targets; universal accessible `<ConfirmDialog>` modals. |
| Maintainability and Operational Resilience | Strict TypeScript compilation (`npx tsc --noEmit` across `src/` and `api/`), checksum-tracked idempotent SQL migrations (`001` through `007` via `scripts/apply-migrations.mjs`), automated PostgreSQL and Storage verification suite (`scripts/verify-db.mjs`), end-to-end serverless API verification suite (`scripts/test-api-endpoints.mjs`), and one-toggle Maintenance Mode plus Master Outbound Email Kill Switch for controlled incident response. |

---

## 14. Database Architecture, Storage Policies, Security Matrix and RPC Inventory

The Supabase PostgreSQL 17 schema comprises **34 normalized tables** in `public` across idempotent migrations `001_initial_schema.sql` through `007_anti_abuse_and_event_payments.sql` (plus `private` helper/trigger functions, `extensions` schema containing `pgcrypto`, `pg_trgm`, and `unaccent`, and the `tsl-media` Storage bucket), with Row-Level Security enabled on 100% of public tables (34/34), zero unindexed foreign keys, 3 `security_invoker = true` views, and 10 Realtime-published CMS tables.

| Domain Group | Tables Included | Access Control Summary |
| :--- | :--- | :--- |
| Core Identity, RBAC and Configuration (6) | `user_profiles`, `roles`, `role_permissions`, `site_settings`, `cms_sections`, `audit_logs` | Public `SELECT` on published CMS/settings; `private.has_permission()` gated writes; `roles` and `role_permissions` blocked from `anon` and editable strictly by `super_admin`; `private.guard_super_admin_changes()` protects `super_admin` governance and the last active `super_admin`; `audit_logs` staff-read only. |
| Advisory, Academy and Events (6) | `services`, `academy_programs`, `events` (with `require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`), `badge_templates`, `certificate_templates`, `ad_campaigns` | Public `SELECT` on published/active records; role-scoped admin writes; Realtime enabled on public CMS tables. |
| Registrations, Attendance and Credentials (5) | `event_registrations`, `registration_attendees`, `payment_transactions`, `attendance_logs`, `issued_certificates` | Atomic public registration via `POST /api/public-submit` and `create_event_registration` RPC; payment updates server-verified; coordinator/finance admin access; public certificate verification strictly through `verify_certificate` RPC. |
| Editorial, Gallery, Careers and Inquiries (6) | `news_articles`, `gallery_albums`, `gallery_media`, `career_openings`, `career_applications`, `inquiries` | Public `SELECT` on published listings; public write submissions routed through CAPTCHA-guarded `POST /api/public-submit` with status-forging blocked; admin workflow management. |
| CRM and Marketing Broadcasts (3) | `contacts`, `marketing_campaigns`, `campaign_deliveries` | Public opt-in via CAPTCHA-guarded `POST /api/public-submit` / `subscribe_newsletter` RPC; marketing/super admin management. |
| Modular Provider Configuration (2) | `payment_providers`, `notification_providers` | `secret_config` column revoked from `anon`/`authenticated`; safe public checkout metadata exposed via `public_payment_providers` (`security_invoker = true`); admin views (`admin_payment_providers`, `admin_notification_providers`) and `admin_get_provider_secret_status()` report configured-key presence without returning raw secrets to browser clients. |
| Act 843 Compliance and Accessibility (2) | `cookie_consents`, `accessibility_feedback` | `anon` insert-only on safe columns (with `SELECT` blocked from `anon`); read-only `cookie_consents` review and full `accessibility_feedback` triage restricted to permitted admin roles. |
| Outbound Email Anti-Abuse and Form Security (4) | `email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, `email_anti_abuse_logs` | `captcha_challenges` and `form_rate_limits` strictly server-only (`SUPABASE_SECRET_KEY`, zero `anon`/`authenticated` policies); `email_anti_abuse_settings` and `email_anti_abuse_logs` restricted to `super_admin`/`admin` with zero `anon` access. |
| Supabase Storage Bucket (`storage.objects`) | `tsl-media` (public bucket, 15 MB limit, WebP/image/PDF MIME allowlist) | 4 explicit Storage RLS policies: public `SELECT` (`tsl_media_public_select`) and staff-only `INSERT`/`UPDATE`/`DELETE` (`tsl_media_staff_insert`, `tsl_media_staff_update`, `tsl_media_staff_delete`). |

### Key Database Functions, Triggers and RPCs

| Function / Trigger | Execution Role and Purpose |
| :--- | :--- |
| `public.search_tsl_content(query_text, max_results)` | Hybrid weighted full-text (`ts_rank_cd`) and trigram (`similarity`) search across published services, academy programmes, events, news articles, and career openings. |
| `public.create_event_registration(...)` | Row-locked transactional registration enforcing `events.require_payment` (waived/confirmed free registration), `events.online_payment_enabled` (`bank_transfer` coercion on invoice-only events), early-bird pricing, 3+ delegate 10% group discounts, capacity synchronization, and unique attendee QR codes. |
| `public.verify_certificate(cert_code)` | Public certificate lookup returning verification status (`valid`, `revoked`, `not_found`) and non-sensitive award metadata without exposing recipient email addresses. |
| `public.track_ad_event(p_ad_id, p_event_type)` | Controlled impression and click counter increment for active `ad_campaigns` while blocking direct anonymous table updates. |
| `public.subscribe_newsletter(...)` | Controlled Ghana Act 843 opt-in upsert into `contacts` invoked behind anti-abuse guards. |
| `public.log_auth_event(p_action, p_summary, p_metadata)` | Authenticated self-service audit logger recording `sign_in`, `password_changed`, and `password_reset_requested` events in `audit_logs` and clearing `must_change_password` upon update. |
| `private.has_permission(required_permission)` | InitPlan-cached `SECURITY DEFINER` RBAC evaluator backing RLS policies across 8 roles and 25 permissions. |
| `private.guard_super_admin_changes()` | `BEFORE INSERT OR UPDATE OR DELETE` trigger on `user_profiles` blocking non-`super_admin` modification of `super_admin` rows and preventing any caller from demoting, deactivating, or deleting the last active `super_admin`. |

---

## 15. Acceptance Criteria and Verification Matrix

Production handover requires documented verification across eleven objective quality gates:

| Gate | Objective Verification Standard |
| :--- | :--- |
| 1. Zero Legacy Defect Regression | Zero Renovix contacts, zero 404s across all 9 services and `/payment`, `/esg` populated, `/events` loads cleanly under 2.5s LCP, `/register` and `preregistration.online` fully replaced by native adaptive checkout, and zero visible Admin Portal links on public chrome. |
| 2. Database, Storage and RLS Integrity | `scripts/verify-db.mjs` passes 100% of checks: 34/34 public tables RLS-enabled, zero unindexed FKs, 10/10 Realtime tables active, `tsl-media` bucket + 4 Storage RLS policies verified, `anon` blocked from `secret_config`, `notification_providers`, `roles`, `role_permissions`, `cookie_consents`, `accessibility_feedback`, `email_anti_abuse_settings`, `captcha_challenges`, `form_rate_limits`, and `email_anti_abuse_logs`. |
| 3. Outbound Email Anti-Abuse and Fail-Closed Protection | All 7 public forms enforce `<PublicFormGuard>` + `POST /api/public-submit` (verified honeypot block, timing block, rate-limit HTTP 429, and Turnstile / single-use SVG math CAPTCHA). Confirmed zero automated outbound replies sent to unverified external form submitters, Admin Master Kill Switch immediately blocks outbound dispatch fail-closed, daily cap enforced, and all events logged to `email_anti_abuse_logs`. |
| 4. Supabase Storage WebP Media and Live Uploaders | 100% of platform media assets (56/56: 49 migrated legacy images, branded OG card, and 6 bespoke realistic Accra ESG editorial photographs) return `HTTP 200 image/webp` from `tsl-media`, zero legacy external image URLs remain across DB or codebase, and `<AdminImageUploader>` plus multi-photo `<AdminMultiImageUploader>` convert uploads client-side to WebP cleanly. |
| 5. Per-Event Payment Modes and End-to-End Event Commerce | Verified Online + Invoice mode (individual and 3-delegate 10% group discount, Paystack sandbox/live verification, automatic `.ics` receipt), Invoice-Only mode (`online_payment_enabled = false` hiding gateways and enforcing `bank_transfer`), Complimentary/Free mode (`require_payment = false` 2-step instant pass), walk-in registration, QR badge print sheets, camera QR check-in + undo log, and certificate verification at `/verify/:code`. |
| 6. Interactive RBAC, Self-Service Passwords and Admin Safety | Verified Interactive Role Editor, Batch User Assignment, live toggleable 8-role x 25-permission matrix with locked `super_admin` column and last-super-admin database trigger, Forgot/Reset/Accept-Invite/Change Password flows, module-wide bulk actions, and zero `window.confirm` dialogs (universal `<ConfirmDialog>`). |
| 7. Real-Time CMS, Calendar Sync and Maintenance Mode | Live edits to `cms_sections`, structured Navigation/Footer, and `ad_campaigns` propagate without reload; `/calendar.ics` feed and `.ics` email attachments parse as valid RFC 5545; Maintenance Mode shields public routes while preserving `/admin`. |
| 8. Dynamic SEO, AI Discovery, Social OG and Staff Directory | Verified HTTP 200 for dynamic `/robots.txt` (reflecting Admin `robots_allow_ai_bots` and extra disallow rules), `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent.json`, `/.well-known/ucp.json`, `/api/ucp/catalog`, 9-tool `POST /api/mcp` including `list_leadership_and_staff`, `/api/render` `Person` JSON-LD on `/about`, and item-specific `og:image` with `brand/tsl-og-default.webp` fallback. |
| 9. Email Authentication Cutover | Verified Brevo REST/SMTP relay delivery and SPF, DKIM, and DMARC pass headers on transactional emails sent from `@tslsustainability.com` (zero `brevosend.com` fallback). |
| 10. Performance, WCAG 2.2 AA and Ghana Act 843 Compliance | Verified Lighthouse Desktop Performance >= 90, SEO >= 95, Accessibility >= 95, WCAG 2.2 AA contrast and non-overlapping Navbar across `375px`–`1536px`, persistent `cookie_consents` ledger, `<AccessibilityPanel>` controls, `accessibility_feedback` triage, and zero TypeScript build errors. |
| 11. Training and Handover | Recorded 2-hour administrator training session covering CMS, WebP Uploaders, Event Payment Modes, Walk-In & QR Check-In, Certificates, Interactive RBAC, Outbound Email Anti-Abuse Kill Switch, and System Configuration Center, plus full technical handover documentation. |

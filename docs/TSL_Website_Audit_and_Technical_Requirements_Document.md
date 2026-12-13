# Website Audit and Technical Requirements Document (TRD) — TSL Sustainability and TSL Academy

| Field | Detail |
| :--- | :--- |
| **Document Reference** | `SFE-TSL-2026-001-TRD` |
| **Version** | `1.0 — Engineering Requirements Baseline` |
| **Issue Date** | `12 December 2026` |
| **Prepared For** | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| **Prepared By** | SectorFusion Enterprise (`REG: BN555610525` / `TIN: P0062456873`) |
| **Subject Domain** | `https://tslsustainability.com` and external registration workflow (`https://preregistration.online/1128`) |
| **Classification** | Confidential — For Client Review and Engineering Execution |

---

## 1. Document Purpose and Scope

This document records the forensic technical audit of the existing TSL Sustainability web presence and external event registration workflow, and establishes the complete engineering, data, security, integration, and operational requirements for redeveloping the TSL Sustainability and TSL Academy web platform. It serves as the technical companion to the commercial proposal (`SFE-TSL-2026-001`) and defines verifiable acceptance criteria for implementation, quality assurance, and production cutover.

---

## 2. Forensic Audit of the Existing Platform

SectorFusion Enterprise conducted a direct browser, source-code, network, and DNS inspection of `https://tslsustainability.com`, its active external workshop registration portal (`https://preregistration.online/1128`), a live December 2026 workshop email campaign, and authoritative DNS records for `tslsustainability.com` on 12 December 2026.

### 2.1 Live Website Audit (`https://tslsustainability.com`)

The production website runs on Apache and PHP CodeIgniter (`ci_session`, returning `Cache-Control: no-store, no-cache, must-revalidate`, which prevents browser back-forward caching) assembled on an unmodified third-party HTML template (**Renovix – Business Consulting HTML Template**, `rs-theme`), loading legacy jQuery, Bootstrap, Owl Carousel, Slick, GLightbox, and unused DataTables, pdfmake, and JSZip bundles.

| Audit Area | Verified Live Defect | Operational and Reputational Impact |
| :--- | :--- | :--- |
| **Language and Metadata** | Every page declares `<html lang="zxx">` ("No linguistic content"), repeats identical `<title>TSL - Welcome</title>`, and leaves `<meta name="description" content="">` blank. | Search engines cannot classify document language or page intent; social shares lack titles, previews, and canonical URLs. |
| **Crawlability and Structured Data** | `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/apple-touch-icon.png` all return **HTTP 404**. Zero OpenGraph, Twitter Card, canonical tags, or JSON-LD schemas exist. Duplicate content is served on `/` and `/home`. | Poor search indexing (Desktop Lighthouse SEO score: **60/100** on `/home`) and total invisibility to AI search engines and citation crawlers. |
| **Template Placeholder Leakage** | The top header on every page retains unmodified Renovix placeholder contact links: `mailto:info@renovix.biz` and `tel:+14888444999`. Body copy on `/home` contains a typo: `mailto:info@tslsustainability.co`. | Corporate inquiries directed to non-existent external addresses and foreign phone numbers; undermines institutional authority. |
| **Navigation and Broken Relative URLs** | All 10 navigation `<li>` items carry `class="active"` simultaneously. Relative links (`href="home"`, `href="about"`, `href="request"`) break completely on nested paths (`/blog/news`, `/blog/events`), causing header links, footer links, and CSS stylesheets to return 404. | Visitors clicking nested articles encounter unstyled, broken navigation dead ends. |
| **Malformed Footer HTML and Contrast** | Malformed markup (`<div class="col-lg-6>">`) hides all 5 footer navigation links. Black copyright text (`#000000`) on `#0C6460` teal yields a **3.0:1** contrast ratio (fails WCAG AA 4.5:1 minimum). Desktop Lighthouse Accessibility score on `/home` is **88/100** (fails `color-contrast` and `landmark-one-main`). | Footer navigation is inaccessible; site fails WCAG 2.1 Level AA compliance. |
| **Services Catalogue (8/8 404 Errors)** | All 8 service cards on `/services` link to non-existent Renovix HTML files (`business-analysis.html`, `business-planning.html`, `financial-advices.html`, `project-reporting.html`), returning **HTTP 404**. | Prospective advisory clients cannot read a single service detail page. |
| **Events Page Load Timeout and Payment 404** | `/events` exceeded **36 seconds load time** (triggering browser navigation timeout) because 43+ unoptimized, non-lazy-loaded full-resolution JPGs are loaded simultaneously, including a 21.7-megapixel (`3854 x 5628`) poster (`uploads/esg_roundtable.jpg`). Additionally, `style.css` sets `img { max-width: 100%; height: 200%; }`, and the `"Make Payment"` button links to `/payment` (**HTTP 404**). | Visitors abandon the events page on standard Ghanaian mobile and office broadband connections; online payment fails completely. |
| **On-Site Registration Page (`/register`)** | Renders a live placeholder hero (`https://via.placeholder.com/1500x500`), a blocked Wikimedia Visa graphic (`ERR_BLOCKED_BY_ORB`), a Data Policy link pointing back to `/`, mismatched First/Last Name `<label>` bindings, and colliding copy from two expired events (16 December 2025 Roundtable and 18–19 March 2026 Workshop at GHS 6,500). | Unusable registration workflow forcing TSL to outsource active workshop bookings to external links. |
| **Blank ESG Page (`/esg`)** | Zero body content exists below the hero banner (empty `#EFFDFC` canvas). | Core subject-matter domain of the firm presents an empty page. |
| **TSL Academy Page (`/academy`)** | Leaves a 50% empty left column on desktop, omits TSL's **ISSB Training Partner** accreditation (which appears only inside an off-site Smarttag JPEG), and contains no course catalogue, delivery-mode filters, syllabus downloads, online enrollment, or certificate verification. | Academy programmes cannot be discovered, evaluated, or booked natively. |
| **News/Blog, Careers, and Request Forms** | `/blog` holds only one post (`ESG Summit2025`), throws `Uncaught ReferenceError: $ is not defined`, and fails to filter categories. `/careers` hides all 24 open positions inside a JavaScript-populated `<select>` menu (invisible to search engines) and logs a blocked jQuery SRI error. `/request` throws `Uncaught ReferenceError: form is not defined`. | Zero search visibility for 24 open roles; broken interactive forms and console script failures. |
| **Mobile Layout and Contrast** | On mobile (`375 x 812`), the fixed-height green hero box on `/home` clips so white fee text overflows onto bright photographs; `#FF6D00` orange text on white produces a **2.82:1** contrast ratio (fails WCAG AA). | Primary workshop calls to action become unreadable on mobile devices. |
| **Social Presence and Physical Event Continuity** | Zero social links appear in the header, footer, or contact page (only one embedded YouTube channel `UCBFCYxm31dw2EGDFz2QGdAg` / video `95aEOvN9smM` on `/blog`). Conference photographs (`group2.jpg`, `training_1–3.jpg`, `network1–16.jpg`) confirm TSL relies heavily on printed lanyards, name badges, and certificates, yet no digital pipeline connects registration to check-in, badge printing, or certificate verification. | Manual spreadsheet reconciliation before every summit and workshop. |

### 2.2 External Event Registration Audit (`https://preregistration.online/1128`)

TSL Academy currently directs participants for its flagship December 2026 IFRS S1 and S2 workshop to a third-party registration form hosted by Smarttag Systems (`https://preregistration.online/1128`, canonical alias `https://eventregistration.online/1128`, using generic PWA manifest `"Event Registration"` and `#1976d2` theme colour).

| Defect Category | Verified Finding |
| :--- | :--- |
| **Locked Image Copy and Missing Logistics** | The headline, dates (16–17 December 2026), audience list, learning objectives, and contacts exist only inside a single raster JPEG (`6b02e3aa6d99f.jpeg`, `alt="banner"`). Phone numbers and emails are non-clickable pixels. The page omits venue, city, daily times (8:30 AM – 4:30 PM), delivery mode, facilitators, agenda, and calendar export. The OG cover image (`cover-photo/6b02e2e038e4e.png`) timed out. |
| **Broken Phone and Email Validation** | `<form noValidate>` disables browser email validation, accepting `"notanemail"` without error. The phone input uses `type="number" min="10"`, which blocks `+233`, spaces, and hyphens, strips leading zeros on Ghanaian numbers, and applies a numeric minimum (`10`) rather than character length. Required-field errors show only a red outline with no explanatory text. |
| **Rigid Pricing and Zero Payment Checkout** | The fee `<select>` offers a single unlabelled option (`5000`) with no currency code, no regular fee tier (`GHS 7,500`), no automatic corporate group calculation (10% discount for 3+ participants at `GHS 4,500` each), and no seat quantity field. No Paystack, Mobile Money, card, Hubtel, Flutterwave, Stripe, or proforma invoice workflow exists. |
| **Clipped Submit Control and Zero Post-Registration Ops** | Desktop layout uses a fixed height container (`md:h-[calc(100vh-100px)]`) with a bottom fade overlay that clips the `Submit Registration` button below the fold. No SMS confirmation, QR ticket, badge layout export, attendance scanner, or verifiable certificate pipeline exists. |

### 2.3 Email Campaign and Live DNS Authentication Audit (`tslsustainability.com`)

Inspection of TSL Academy's December 2026 email campaign (`docs/Screenshot 2026-12-12 174051.png`) revealed that reminders were dispatched from **`SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`** rather than an `@tslsustainability.com` address. A live DNS-over-HTTPS query of `tslsustainability.com` identified the exact technical root cause:

| Record Type | Host | Live Verified Record | Audit Diagnosis |
| :--- | :--- | :--- | :--- |
| **NS** | `tslsustainability.com` | `ns1.name.com` – `ns4.name.com` | Managed at Name.com (300-second TTL). |
| **MX** | `tslsustainability.com` | `10 tslsustainability.com.` | Direct root-domain hosted mail routing. |
| **TXT (SPF)** | `tslsustainability.com` | `v=spf1 +ip4:169.60.39.100 +ip4:52.118.136.140 +include:_spf.hostedemail.com ~all` | Authorizes hosted mail servers only; **does not authorize Brevo or Resend**. |
| **TXT (DKIM)** | `default._domainkey.tslsustainability.com` | 2048-bit RSA key (`default` selector) | Present for hosting mail server only; **missing Brevo (`mail._domainkey`) and Resend (`resend._domainkey`) selectors**. |
| **TXT (DMARC)** | `_dmarc.tslsustainability.com` | `v=DMARC1; p=none;` | Monitor-only policy with **no `rua=` aggregate reporting mailbox** and no enforcement progression. |
| **TXT (Verification)** | `tslsustainability.com` | `google-site-verification=1lFm0AupjiznQOwtevJZ8LtemmPId2TUO98OHfLn9G8` | Existing Search Console token; must be retained during DNS updates or Cloudflare migration. |

Without authenticated Brevo/Resend DNS records on `tslsustainability.com`, automated workshop reminders fail domain alignment under Google and Yahoo's 2024+ sender rules and fall back to shared vendor domains, degrading inbox placement and executive trust.

---

## 3. Ghana Industry and Regulatory Context

The platform architecture directly serves the compliance cycle driven by the **Institute of Chartered Accountants, Ghana (ICAG)** under the Companies Act, 2019 (Act 992) and the ICAG Act, 2020 (Act 1058), which formally adopted **IFRS S1** (*General Requirements for Disclosure of Sustainability-related Financial Information*) and **IFRS S2** (*Climate-related Disclosures*) issued by the ISSB.

| Implementation Phase | Effective Date | Covered Entities in Ghana | Key Statutory Requirements |
| :--- | :--- | :--- | :--- |
| **Phase 1: Voluntary Adoption** | Annual periods beginning on or after **1 January 2024** (2024–2026) | Early-adopting preparers and regulated institutions | Voluntary reporting to establish controls; aligns with Bank of Ghana climate-related financial risk directives. |
| **Phase 2 (Group 1): Mandatory SPIEs** | Annual periods beginning on or after **1 January 2027** | Significant Public Interest Entities: GSE-listed firms, regulated banks, insurers, corporate trustees, registered pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement and automobile manufacturing, non-renewable power generation | Mandatory IFRS S1 and S2 reporting across Governance, Strategy, Risk Management, and Metrics and Targets; disclosures placed in the Annual Report after the Directors' Report and before the Independent Auditor's Report, signed by two directors and the Chief Sustainability Officer (or equivalent). |
| **Phase 2/3 (Group 2): Mandatory OMAs** | Annual periods beginning on or after **1 January 2028** | Other Mandatory Adopters incorporated under Act 992 not exempted | Broad corporate preparer compliance across Ghana's private sector. |
| **Public Sector Entities** | Tied to IPSASB issuances | Government bodies, SOEs, and public not-for-profit entities | Phased alignment upon issuance of IPSASB sustainability standards. |

Under IFRS S2 and the GHG Protocol Corporate Standard, reporting entities must establish auditable **Scope 1** (direct owned or controlled) and **Scope 2** (indirect purchased electricity, heating, or cooling) greenhouse gas inventories, with Scope 3 phased in based on materiality and transition reliefs. Independent third-party assurance under **ISSA 5000** (*International Standard on Sustainability Assurance 5000*) is voluntary in an entity's first year of adoption and **mandatory from Year 2 onward**, progressing from **limited assurance** toward **reasonable assurance** performed by ICAG-licensed practitioners.

TSL Sustainability's position as an **ISSB Training Partner** operating **TSL Academy** places the firm directly at the centre of this mandatory 2027–2028 compliance transition. The web platform must therefore function as an authoritative advisory showcase and a high-conversion academy commerce and credentialing engine.

---

## 4. Target System Architecture and Technology Stack

The platform replaces the legacy PHP template with a decoupled full-stack TypeScript web application backed by Supabase PostgreSQL and an edge serverless API layer.

| Architectural Layer | Selected Technology | Engineering Role |
| :--- | :--- | :--- |
| **Frontend Application** | React 19, TypeScript 5.9 (strict), Vite 6, React Router | Modular public platform, TSL Academy booking portal, QR check-in scanner, and protected Admin Console. |
| **Styling and Design System** | Tailwind CSS v4 (`@tailwindcss/vite`), CSS custom properties (`tokens.css`, `index.css`) | TSL corporate ESG palette (`#0C6460` Deep Teal, `#024526` Forest Green, `#EFFDFC` Soft Mint, WCAG-compliant amber accent, `#0F172A` Charcoal), `Space Grotesk` headings + accessible sans-serif body, print stylesheets for badges and A4 landscape certificates. |
| **Database and Real-Time Engine** | Supabase PostgreSQL 17, Row-Level Security (RLS), Supabase Realtime | 26 normalized tables, 108 RLS policies, 117 indexes, 10 Realtime-enabled CMS tables propagating updates immediately without page refresh. |
| **Authentication and RBAC** | Supabase Auth (JWT), `user_profiles` role verification | Six operational roles (`super_admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `member`) enforced server-side and in PostgreSQL RLS without trusting `raw_user_meta_data`. |
| **Edge Serverless API Layer** | TypeScript Serverless Functions (`api/**/*.ts` on Vercel / Netlify compatible routing) | Server-side payment orchestration, email and SMS dispatch, dynamic `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, Streamable HTTP MCP server (`/api/mcp`), UCP discovery/catalog, and AEO/GEO Edge Bot and Markdown Renderer (`/api/render`). |
| **QR, PDF, and Verification Tooling** | `qrcode`, `html5-qrcode`, `jsPDF` | Registration QR ticket generation, browser-camera check-in scanning, print-ready name badge/lanyard sheets, and downloadable PDF certificates. |
| **CDN, WAF, and DNS** | Cloudflare (Universal SSL, HSTS, OWASP WAF, DDoS) or Vercel Edge + Name.com DNS remediation | Sub-second global asset delivery, edge caching, bot-aware markdown routing, and authenticated SPF/DKIM/DMARC records on `tslsustainability.com`. |

---

## 5. Public Frontend and 100% Real-Time CMS Specification

Every visible section, navigation link, footer column, hero headline, metric, service, academy programme, event, gallery album, news post, career role, and promotional banner is managed through `site_settings`, `cms_sections`, and domain tables with **zero hardcoded copy**. Subscribing public views to Supabase Realtime (`supabase_realtime` publication across 10 core tables) ensures that edits saved in the Admin Console propagate immediately to connected visitors without requiring a code deployment or manual browser refresh.

| Public Route | Content Scope and Dynamic Data Source |
| :--- | :--- |
| `/` (Home) | CMS-managed hero (`cms_sections`), active interactive ad/campaign placements (`ad_campaigns`), flagship IFRS S1/S2 workshop spotlight (`events`), TSL Academy overview, core advisory services grid (`services`), summit showcase, latest insights (`news_articles`), and verified Accra office details (`site_settings`). |
| `/about` | Organization overview, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama), BlueRock Holdings group context, institutional partners (Ministry of Lands and Natural Resources, MESTI, UN Global Compact Network Ghana, AGI), and past summit sponsors. |
| `/services` and `/services/:slug` | All 9 verified advisory and training services (ESG Strategy Crafting; ESG and Sustainability Reporting IFRS S1/S2; Scope 1 and 2 GHG Accounting; Limited Assurance and ISSA 5000 Readiness; Stakeholder Collaboration and Governance; Supply Chain Sustainability; ESG Performance Metrics; Green Finance Counsel; Corporate ESG and IFRS Training), each with deliverables, standards framework tags, and pre-filled advisory inquiry links. |
| `/esg` (ESG Knowledge Hub) | Replaces the blank legacy page with authoritative Environmental, Social, and Governance pillar guides, Ghana ICAG IFRS S1/S2 2027/2028 compliance roadmap tables, Scope 1 and 2 GHG preparation guidance, and ISSA 5000 limited assurance checklists. |
| `/academy` and `/academy/:slug` | Positions TSL Academy prominently as an **ISSB Training Partner**; filterable programme catalogue across `in_person`, `virtual`, and `hybrid` delivery modes; structured multi-module curricula, learning outcomes, facilitator profiles, technical memos, and upcoming cohort dates. |
| `/events` and `/events/:slug` | High-performance, lazy-loaded events directory (eliminating the 36-second timeout) covering upcoming paid cohorts (including 16–17 December 2026 IFRS S1/S2 Intensive Workshop and January 2027 Scope 1/2 Virtual Clinic) and completed flagships (March 2026 Roundtable Breakfast Meeting, September 2025 1st Africa Global ESG Summit) with full speaker rosters, agendas, partners, pricing calculators, and integrated registration checkout. |
| `/gallery` | Enterprise image gallery organized into albums (`gallery_albums`, `gallery_media`) with responsive WebP/lazy loading, explicit aspect dimensions, accessible descriptive `alt` text, tag filtering, and native `<dialog>` lightbox viewing. |
| `/insights` and `/insights/:slug` | Editorial articles, summit reports (with YouTube embed `95aEOvN9smM`), and IFRS/ESG technical memos with category filtering, reading metadata, and `Article` JSON-LD. |
| `/careers` and `/careers/:slug` | Publicly crawlable directory indexing all **24 authentic TSL career openings** (Accra Hybrid) with department filtering, structured role detail views, `JobPosting` JSON-LD schema, and online application capture (`career_applications`). |
| `/verify` and `/verify/:code` | Public certificate verification portal invoking the `verify_certificate(cert_code)` RPC to confirm delegate name, programme title, issue date, and active/revoked status from QR scan or manual entry. |
| `/contact` | Verified Accra headquarters (`HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana`), clickable phones (`+233 (0) 535 065 476`, `+233 (0) 555 551 917`), verified emails (`info@tslsustainability.com`, `u.abiba@tslsustainability.com`), and categorized inquiry/RFP form (`general`, `academy_training`, `esg_advisory`, `assurance`, `event_sponsorship`, `callback`) with source-page and ad-campaign attribution. |

---

## 6. End-to-End Event, TSL Academy and Promotional Lifecycle Specification

Adapted from SectorFusion Enterprise's TAHAT Global conversion architecture (`SFE-THT-2026-001-R2`) and expanded for paid executive education, the platform unifies eight sequential stages into one auditable workflow.

### 6.1 Interactive Real-Time Advertising and Campaign Engine (`ad_campaigns`)
Designed for urgent 8–9 day workshop and summit pushes (such as TSL Academy's seasonal IFRS S1/S2 offer), administrators create and activate campaigns in real time across five placement slots (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with four visual themes (`emerald`, `gold`, `slate`, `urgent`), live countdown timers (`countdown_end`), page-level targeting (`target_pages`), schedule windows (`starts_at`, `ends_at`), direct registration or callback CTAs, and server-side impression and click analytics via `track_ad_event(p_ad_id, p_event_type)`.

### 6.2 Dynamic Individual and Corporate Group Registration (`create_event_registration`)
Atomic database booking locks the target event row, validates seat availability, enforces proper international telephone (`type="tel"`) and email validation, supports single or multi-delegate corporate group rosters (`registration_attendees`), automatically applies active early-bird or seasonal rates (for example, `GHS 5,000` vs. `GHS 7,500` regular before deadline) and automatic group discounts (10% off for 3+ delegates at `GHS 4,500` each), and generates unique registration and attendee QR tokens.

### 6.3 Multi-Provider Online Payment Checkout and Proforma Invoicing (`api/payments.ts`)
Checkout connects directly to the active payment gateway (`paystack`, `hubtel`, `flutterwave`, `stripe`) or generates a tracked Bank Transfer / Corporate Proforma Invoice reference (`bank_transfer`) for institutional treasury payments. Server-side webhook verification updates `payment_transactions` and transitions registration payment status atomically; no seat or payment is confirmed solely on browser redirect.

### 6.4 Automated Multi-Channel Confirmation (`api/notifications.ts`)
Upon registration or verified payment, the serverless dispatcher sends branded HTML email confirmations (from authenticated `@tslsustainability.com` via Brevo, Resend, or Custom SMTP) and Ghanaian domestic SMS alerts (via Arkesel, Hubtel SMS, mNotify, or Twilio) containing booking codes, payment receipts, venue or virtual access links, and QR pass references.

### 6.5 Digital QR Tickets and Physical Name Badge / Lanyard Print Sheets (`badge_templates`)
An admin-configurable badge designer supports portrait and landscape dimensions (default `90mm x 125mm`), TSL and partner logos, brand colours, attendee role ribbons, organization labels, and embedded check-in QR codes. Event coordinators export print-ready multi-up PDF and print sheets formatted directly for conference lanyards and table nameplates.

### 6.6 QR Code Attendance Check-In and Session Logging (`attendance_logs`)
Coordinators use mobile or tablet cameras (`html5-qrcode`) or manual search inside the Admin Console to scan attendee badges on Day 1 and Day 2 (or across multiple workshop sessions). Atomic scans record timestamps, session labels, and operator IDs while updating attendee check-in status live.

### 6.7 Configurable Certificate Designer and Public Verification Portal (`certificate_templates`, `issued_certificates`)
Administrators design A4 landscape or portrait certificates with custom borders, TSL Academy and ISSB Training Partner or co-host logos, signatory blocks, dynamic participant placeholders, and unique verification QR codes. Certificates can be issued individually or in bulk for checked-in delegates, downloaded as PDFs, emailed directly, and verified publicly at `/verify/:code` (returning `valid`, `revoked`, or `not_found`).

### 6.8 Former-Participant CRM and Opt-In Marketing Engine (`contacts`, `marketing_campaigns`, `campaign_deliveries`)
Event delegates, advisory contacts, and newsletter subscribers synchronize into a segmented CRM (`email_opt_in`, `sms_opt_in`, organization, sector, attendance history). Marketing officers filter cohorts (for example, past IFRS S1/S2 preparers or banking executives) and send targeted Email or SMS follow-up campaigns with per-recipient delivery status tracking and unsubscribe compliance.

---

## 7. Enterprise Admin Dashboard, RBAC, Data Tables and Maintenance Mode

The protected Admin Console (`/admin`) enforces strict authentication and role-based authorization across six defined roles:

| Role | Operational Scope |
| :--- | :--- |
| `super_admin` | Full system access including user/role governance, provider API credentials, maintenance mode, and audit logs. |
| `content_manager` | Full CMS management of pages, services, academy programmes, news/memos, gallery albums, and careers. |
| `event_coordinator` | Event setup, registration rosters, badge templates, QR check-in desk, attendance logs, and certificate issuance. |
| `finance_officer` | Payment transaction ledger, corporate bank transfer approvals, invoicing, revenue summaries, and financial CSV exports. |
| `marketing_officer` | Interactive ad campaigns, CRM contact segments, newsletter subscribers, and Email/SMS broadcast campaigns. |
| `member` | Self-service profile access, personal registrations, tickets, and issued certificates (zero admin access). |

### 7.1 Standardized Enterprise Data Table Contract
Every tabular management module in the Admin Console (Registrations, Attendees, Payments, Events, Academy Programmes, Inquiries, CRM Contacts, Career Applications, Issued Certificates, Ad Campaigns, and Audit Logs) implements one consistent enterprise data table specification:

| Data Table Control | Required Behaviour |
| :--- | :--- |
| Pagination and Page-Size Controls | Configurable page sizes (`10`, `25`, `50`, `100` rows per page) with visible item range indicators (`Showing 1–25 of 142`) and keyboard-accessible first, previous, next, and last navigation. |
| Multi-Field Filtering and Live Search | Simultaneous status, category, event, payment provider, and date-range filters combined with debounced full-text search. |
| Column Sorting and CSV Export | Explicit ascending and descending indicators (`aria-sort`), tabular numeric alignment (`font-variant-numeric: tabular-nums`) on currency and counts, and one-click filtered CSV export. |
| Responsive Container Queries | Semantic `<table>`, `<caption>`, `<thead>`, and `<th scope="col">` inside a keyboard-focusable scrollable region (`container-type: inline-size`) that stacks cleanly on narrow admin viewports without breaking header semantics. |

### 7.2 Audit Logging and System Maintenance Mode
All administrative writes, payment verifications, provider diagnostic tests, and configuration changes write chronological records to `audit_logs` capturing actor ID, actor email, action, entity type, entity ID, summary, and JSON metadata.

For planned operational windows, super administrators control two distinct states inside `site_settings`. Enabling the non-blocking Scheduled Downtime Notice Banner (`downtime_banner_active`, `downtime_banner_text`, scheduled start and end timestamps) notifies visitors ahead of upcoming maintenance. Enabling Full Maintenance Mode (`maintenance_mode`, `maintenance_title`, `maintenance_message`) intercepts public routes with a branded institutional maintenance screen while keeping `/admin` accessible to authenticated administrators for verification and rollback.

---

## 8. Modular System Configuration Center and Provider Specifications

Administrators manage external gateway credentials inside a dedicated **System Configuration Center** supporting **Active/Inactive toggles**, **Primary Default selection**, **Sandbox/Live environment mode**, **Live Test Diagnostics** (`test_provider` updating `last_tested_at`, `last_test_status`, and `last_test_message`), and **Strict Server-Side Secret Isolation** (public views and `anon` keys can never read `secret_config`).

### 8.1 Configurable Payment Providers
| Provider | Ghana Channel Coverage | Published Rate Baseline (Client Out-of-Scope) | Architectural Role |
| :--- | :--- | :--- | :--- |
| **Paystack Ghana** | MTN MoMo, Telecel Cash, AT Money, Local/Intl Visa & Mastercard, Apple Pay, Bank Transfer | **1.95%** flat per transaction; GHS 0 setup/monthly; T+1 settlement; Payouts GHS 1 (MoMo) / GHS 8 (Bank, GHS 50 min) | Pre-configured **Default Primary** gateway; HMAC-SHA512 webhook verification. |
| **Hubtel Ghana** | MTN MoMo, Telecel Cash, AT Money, Cards, GHQR, USSD | **~1.95%** standard (1.5%–2.0% by merchant tier); Bank of Ghana licensed Enhanced PSP | Native Ghanaian alternative supporting GHQR and local settlement speed. |
| **Flutterwave Ghana** | MTN MoMo, Telecel Cash, AT Money, Local/Intl Cards, Multi-currency Africa | MoMo **~1.85%–2.0%** (Telecel up to 2.2% on selected schedules); Local Cards **~2.3%–2.6%**; Intl Cards **4.8%**; Payouts 1.5% MoMo / GHS 10 Bank | Cross-border African summit multi-currency option. |
| **Stripe** | Global Cards, Apple/Google Pay (no Ghana MoMo) | US standard **2.9% + $0.30** (+1.5% intl + FX) | Optional adapter only. **Ghana is on Stripe's Extended Network**; Ghana-registered entities cannot open direct Stripe accounts and must use Paystack or an eligible foreign subsidiary. |
| **Bank Transfer / Corporate Invoice** | EFT, Bank Deposit, Corporate Cheque | **0%** gateway commission | Active companion checkout for high-value corporate group nominations verified by Finance Officers. |

### 8.2 Configurable SMS Providers
| Provider | Billing Currency | Published Ghana SMS Baseline (Client Out-of-Scope) | Integration Notes |
| :--- | :--- | :--- | :--- |
| **Arkesel** | GHS (MoMo top-up) | Expiring bundles **~GHS 0.0219–0.0288/SMS**; Non-expiring **~GHS 0.025–0.031/SMS**; OTP ~GHS 0.035 | Pre-configured **Default Primary** SMS gateway; REST JSON API, DLR webhooks, free sandbox. |
| **Hubtel SMS** | GHS | **~GHS 0.0151/SMS** baseline (route dependent) | Direct Ghana telco routing; dashboard-managed Sender ID. |
| **mNotify (BMS Africa)** | GHS | **~GHS 0.035/SMS** small top-ups scaling to **~GHS 0.027/SMS** (GHS 1,000+); non-expiring credits | Reliable prepaid alternative for periodic workshop campaigns. |
| **Twilio** | USD | **~$0.3741 USD/segment** outbound to Ghana (>10x local cost) | Optional fallback strictly for non-Ghana international summit attendees. |

*Ghana Telecom Regulatory Constraint:* Custom alphanumeric Sender IDs (maximum 11 characters, such as `TSLAcademy`) require manual carrier whitelisting across MTN, Telecel, and AT (typically several days to 2 weeks). Generic labels (`Info`, `Verify`) are rejected. Standard GSM-7 encoding bills 160 characters per segment; Unicode/emojis reduce segment capacity to 70 characters.

### 8.3 Configurable Email Providers and DNS Remediation Plan
| Provider | Free Tier | Entry Paid Tier (Client Out-of-Scope) | Protocol and Remediation Notes |
| :--- | :--- | :--- | :--- |
| **Brevo** | **300 emails/day** (~9,000/mo cap) | Starter from **~$9/mo** (5,000+/mo, no daily cap); Standard from **~$18/mo** (unbranded) | Pre-configured **Default Primary** (aligns with existing TSL account). Requires publishing `brevo-code` TXT, `mail._domainkey` DKIM, and SPF alignment on `tslsustainability.com` to eliminate `brevosend.com` fallback. |
| **Resend** | **3,000 emails/month** (100/day cap; up to 3 domains) | Pro **$20/mo** (50,000 emails/mo) | REST API + SMTP relay (`smtp.resend.com`); uses dedicated `send.tslsustainability.com` SPF/MX subdomain plus `resend._domainkey` DKIM without bloating root SPF lookups. |
| **Custom SMTP** | Included with hosted domain mail | Existing client mailbox hosting | Direct Nodemailer/TLS (`587`/`465`) dispatch via `@tslsustainability.com` mailbox for low-volume operational alerts or failover. |

*Mandatory DNS Authentication Remediation on `tslsustainability.com`:* Preserve existing `MX`, hosted email SPF entries, and `google-site-verification` TXT record; merge Brevo authorization cleanly within the single-root-SPF RFC 7208 limit (<=10 DNS lookups); publish provider DKIM keys; update `_dmarc.tslsustainability.com` immediately to `v=DMARC1; p=none; rua=mailto:dmarc@tslsustainability.com;`, then advance to `p=quarantine` and `p=reject` after 14–30 days of verified alignment reports; include RFC 8058 One-Click Unsubscribe headers on marketing broadcasts while keeping spam complaints below 0.1%.

---

## 9. 2026 Technical SEO, MCP-Ready and AI-Discoverable Architecture

To position TSL Sustainability and TSL Academy for both conventional search engines and generative AI discovery engines (AEO/GEO), the serverless edge layer exposes eight live machine-readable interfaces directly from Supabase:

| Endpoint or Capability | Technical Specification and Live Data Integration |
| :--- | :--- |
| Dynamic XML Sitemap (`/sitemap.xml`) | Generated by `api/sitemap.ts` across all published services, academy programmes, events, insights, gallery albums, 24 career openings, and core routes with live `lastmod` timestamps. |
| LLM Markdown Indexes (`/llms.txt`, `/llms-full.txt`) | Generated by `api/llms.ts` as `text/markdown; charset=utf-8` summaries and full catalogues covering ESG services, ICAG IFRS S1/S2 alignment, TSL Academy courses, active event pricing tiers, careers, verification URL, and API discovery links. |
| Remote MCP Server and Manifests (`/.well-known/mcp.json`, `agent.json`, `POST /api/mcp`) | Implements JSON-RPC 2.0 over Streamable HTTP (`initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`) exposing eight Supabase-backed tools: `get_organization_profile`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and Zod-validated `submit_inquiry`. |
| Universal Commerce Protocol (`/.well-known/ucp.json`, `/api/ucp/catalog`) | Publishes structured academy courses, upcoming paid events, early-bird and group pricing rules, and active checkout methods for agentic commerce discovery. |
| Edge Bot and Markdown Renderer (`api/render.ts`) | Detects `Accept: text/markdown` headers and AI or social crawlers (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`), returning clean Markdown or pre-rendered semantic HTML `<head>` metadata plus JSON-LD (`Organization`, `EducationalOrganization`, `Course`, `Event`, `Article`, `JobPosting`) and semantic `<main>` body from live Supabase records. |
| Browser-Side WebMCP (`src/lib/webmcp.ts`) | Feature-detects `navigator.modelContext` and registers client-side interactive tools (`search_tsl_catalog`, `filter_academy_programs`, `open_event_registration`, `verify_certificate_code`, `request_consultation`) with safe no-op fallback on browsers without WebMCP support. |
| PostgreSQL Hybrid Search (`search_tsl_content` RPC) | Combines weighted stored `tsvector` full-text ranking (`ts_rank_cd`) with `pg_trgm` fuzzy similarity across services, academy programmes, events, news articles, and career openings so partial terms, acronyms (`IFRS`, `ISSA`, `GHG`), and minor typos return accurate ranked results. |
| Core Technical SEO Hygiene | Enforces `<html lang="en">`, unique per-route `<title>`, `<meta name="description">`, canonical URLs resolving `/` vs. `/home` duplication, OpenGraph and Twitter cards, and verified `/robots.txt`. |

---

## 10. Functional Requirements Specification (FRS)

| ID | Functional Requirement |
| :--- | :--- |
| **FR-01** | Every public page shall render dynamically from `site_settings`, `cms_sections`, and domain tables with live Supabase Realtime subscription updates and zero hardcoded marketing text. |
| **FR-02** | The public header and footer shall eliminate all Renovix placeholders, display verified TSL Sustainability contact details, clickable Accra phone numbers, verified emails, and social channels, and highlight only the active route. |
| **FR-03** | All 9 ESG advisory and training services shall resolve to dedicated detail pages (`/services/:slug`) with deliverables, applicable frameworks (IFRS S1/S2, GRI, GHG Protocol, ISSA 5000), and pre-populated advisory inquiry links. |
| **FR-04** | `/esg` shall publish full structured guidance on Environmental, Social, and Governance pillars alongside Ghana's ICAG IFRS S1/S2 2027/2028 mandatory roadmap, Scope 1 and 2 GHG accounting, and ISSA 5000 limited assurance. |
| **FR-05** | TSL Academy (`/academy`) shall highlight TSL's **ISSB Training Partner** accreditation and support filtering across `in_person`, `virtual`, and `hybrid` delivery modes with full syllabus and cohort views. |
| **FR-06** | The Interactive Ad and Campaign Engine (`ad_campaigns`) shall render active placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) according to page targeting and schedule windows, display live countdowns, and record impressions/clicks via `track_ad_event`. |
| **FR-07** | Event registration shall execute atomically via `create_event_registration`, validating capacity, enforcing `type="tel"` and RFC-compliant email validation, supporting individual and corporate group rosters, and automatically calculating early-bird pricing and 3+ delegate 10% group discounts. |
| **FR-08** | Payment checkout shall route through the active server-configured provider (`paystack`, `hubtel`, `flutterwave`, `stripe`) or generate a `bank_transfer` proforma reference, confirming payment exclusively via server-side verification/webhooks. |
| **FR-09** | Confirmed registrations and payments shall trigger automated email and SMS notifications via active configured providers and log every dispatch in `campaign_deliveries` / `audit_logs`. |
| **FR-10** | Event coordinators shall configure print-ready physical name badge layouts (`badge_templates`), print multi-up badge sheets with QR codes, scan attendee QR codes via browser camera (`html5-qrcode`) into `attendance_logs`, and issue verifiable certificates (`certificate_templates`, `issued_certificates`). |
| **FR-11** | Public visitors and employers shall verify any issued certificate at `/verify/:code` via `verify_certificate`, returning authentic delegate and programme metadata or revocation status without exposing private attendee contact data. |
| **FR-12** | All 24 career openings shall render as crawlable public listings with `JobPosting` JSON-LD and store candidate submissions in `career_applications`. |
| **FR-13** | Administrators shall manage users, RBAC roles, provider configurations (with live `test_provider` diagnostics), CRM segments, Email/SMS marketing broadcasts (respecting opt-ins), audit trails, and Maintenance / Scheduled Downtime Mode from `/admin`. |
| **FR-14** | Edge serverless endpoints shall serve live `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent.json`, `/.well-known/ucp.json`, `/api/ucp/catalog`, `POST /api/mcp`, and bot/markdown `/api/render` responses. |

---

## 11. Non-Functional Requirements Specification (NFRS)

| Quality Dimension | Engineering Target and Compliance Standard |
| :--- | :--- |
| **Performance and Core Web Vitals** | Desktop Lighthouse Performance >= 90, Mobile >= 80; LCP <= 2.5s; CLS <= 0.1 (explicit `width`/`height` on all images); INP <= 200ms (tasks < 50ms); lazy-loaded below-the-fold gallery and event assets (`fetchpriority="high"` reserved strictly for hero LCP images); eliminate `Cache-Control: no-store` on public pages to preserve browser bfcache. |
| **Security and Secret Isolation** | HTTPS with HSTS; strict security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` preserving `camera=(self)` for QR check-in); Row-Level Security enabled on 100% of PostgreSQL tables (26/26); zero `raw_user_meta_data` authorization trust; column-level revocation blocking `secret_config` from `anon` and `authenticated` roles; Zod server-side input validation across all write APIs. |
| **Privacy and Regulatory Compliance** | Aligned with the **Ghana Data Protection Act, 2012 (Act 843)**: explicit consent records for Email and SMS marketing (`email_opt_in`, `sms_opt_in`), privacy and cookie disclosures, minimal public exposure of delegate PII on `/verify/:code`, and role-restricted access to attendee rosters and financial records. |
| **Accessibility and Modern Web Platform Standards** | Full **WCAG 2.1 / 2.2 Level AA** compliance: minimum `4.5:1` body text contrast and `3:1` UI contrast (replacing legacy `#FF6D00` and black-on-teal defects); single `<main>` landmark and skip link; native `<dialog>` with `showModal()` and Safari `closedby` pointer fallback; `:user-invalid` post-interaction form validation paired with synced `aria-invalid` and a centralized `aria-live="polite"` announcer; responsive container-query tables; case-by-case `prefers-reduced-motion` handling with pause/play controls on auto-advancing spotlights; minimum 48px form/touch targets. |
| **Maintainability and Operational Resilience** | Strict TypeScript compilation (`npx tsc --noEmit` across `src/` and `api/`), checksum-tracked idempotent SQL migrations (`scripts/apply-migrations.mjs`), automated database verification suite (`scripts/verify-db.mjs`), and one-toggle Maintenance Mode for controlled operational windows. |

---

## 12. Database Architecture, Security Matrix and RPC Inventory

The live Supabase PostgreSQL 17 schema comprises **26 tables** in `public` (plus `private` helper functions and `extensions` schema containing `pgcrypto`, `pg_trgm`, and `unaccent`), **108 RLS policies**, **117 indexes** (zero unindexed foreign keys), **3 `security_invoker = true` views**, and **10 Realtime-published tables**.

| Domain Group | Tables Included | Access Control Summary |
| :--- | :--- | :--- |
| **Core CMS and Configuration (4)** | `user_profiles`, `site_settings`, `cms_sections`, `audit_logs` | Public `SELECT` on published CMS/settings; `super_admin`/`content_manager` write; `audit_logs` admin-read only. |
| **Advisory, Academy and Events (6)** | `services`, `academy_programs`, `events`, `badge_templates`, `certificate_templates`, `ad_campaigns` | Public `SELECT` on published/active records; role-scoped admin writes; Realtime enabled on public CMS tables. |
| **Registrations, Attendance and Credentials (5)** | `event_registrations`, `registration_attendees`, `payment_transactions`, `attendance_logs`, `issued_certificates` | Atomic public registration via `create_event_registration` RPC; payment updates server-verified; coordinator/finance admin access; public certificate verification strictly through `verify_certificate` RPC. |
| **Editorial, Gallery, Careers and Inquiries (6)** | `news_articles`, `gallery_albums`, `gallery_media`, `career_openings`, `career_applications`, `inquiries` | Public `SELECT` on published listings; controlled public `INSERT` on applications and inquiries; admin workflow management. |
| **CRM and Marketing Broadcasts (3)** | `contacts`, `marketing_campaigns`, `campaign_deliveries` | Public opt-in via `subscribe_newsletter` RPC; marketing/super admin management. |
| **Modular Provider Configuration (2)** | `payment_providers`, `notification_providers` | `secret_config` column revoked from `anon`/`authenticated`; safe public checkout metadata exposed via `public_payment_providers` view (`security_invoker = true`); admin views (`admin_payment_providers`, `admin_notification_providers`) and `admin_get_provider_secret_status()` report configured-key presence without returning raw secrets to browser clients. |

### Key Database Functions and RPCs
- `search_tsl_content(query_text text, max_results int)`: Hybrid weighted full-text (`ts_rank_cd`) and trigram (`similarity`) search across services, academy programmes, events, news articles, and careers.
- `create_event_registration(...)`: Row-locked transactional registration calculating early-bird pricing, 3+ group discounts, seat count synchronization, and unique attendee QR codes.
- `verify_certificate(cert_code text)`: Public certificate lookup returning verification status and non-sensitive award details.
- `track_ad_event(p_ad_id uuid, p_event_type text)`: Safe impression and click counter increment for active `ad_campaigns`.
- `subscribe_newsletter(...)`: Controlled opt-in upsert into `contacts`.

---

## 13. Acceptance Criteria and Verification Matrix

Production handover requires documented verification across all eight quality gates:

| Gate | Objective Verification Standard |
| :--- | :--- |
| **1. Zero Legacy Defect Regression** | Zero Renovix contacts, zero 404s across all 9 services and `/payment`, `/esg` populated, `/events` loads under 2.5s LCP, `/register` and `preregistration.online` fully replaced by native checkout. |
| **2. Database and RLS Integrity** | `scripts/verify-db.mjs` passes 100% of checks: 26/26 tables RLS-enabled, zero unindexed FKs, 10/10 Realtime tables active, `anon` blocked from `secret_config` and `notification_providers` (HTTP 401/403). |
| **3. End-to-End Event Commerce** | Successful sandbox test covering individual and 3-delegate group registration (verifying automatic 10% group discount), Paystack webhook confirmation, Bank Transfer proforma approval, Email/SMS dispatch, QR badge print preview, camera QR check-in, and certificate verification at `/verify/:code`. |
| **4. Real-Time CMS and Ad Engine** | Live edit to `cms_sections` and `ad_campaigns` in `/admin` reflects on an open public browser window without page reload; Maintenance Mode toggle cleanly shields public routes while keeping `/admin` operational. |
| **5. 2026 AI and SEO Discovery** | HTTP 200 verification for `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent.json`, `/.well-known/ucp.json`, `/api/ucp/catalog`, `POST /api/mcp` (`tools/list` and `tools/call`), and `Accept: text/markdown` edge responses. |
| **6. Email Authentication Cutover** | Verified SPF, DKIM, and DMARC pass headers on test transactional emails sent from `@tslsustainability.com` (zero `brevosend.com` fallback). |
| **7. Performance and Accessibility** | Verified Lighthouse Desktop Performance >= 90, SEO >= 95, Accessibility >= 95, WCAG 2.1/2.2 AA contrast pass across desktop (`1440px`) and mobile (`375px`), and zero TypeScript build errors. |
| **8. Training and Handover** | Recorded 2-hour administrator training session covering CMS, Event Desk, Finance Verification, QR Check-In, Certificate Issuance, and Configuration Center, plus full technical handover documentation. |

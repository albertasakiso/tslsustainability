# Technical and Financial Proposal — TSL Sustainability and TSL Academy Platform Redevelopment

| Field | Detail |
| :--- | :--- |
| Document Reference | `SFE-TSL-2026-001` |
| Version | `2.1 — Final Production-Delivered Technical and Financial Proposal` |
| Companion Technical Baseline | `SFE-TSL-2026-001-TRD` (Website Audit and Technical Requirements Document v2.1) |
| Issue and Revision Dates | `12 December 2026` (Original Issue) / `13 December 2026` (Final Production Specification Update) |
| Proposal Validity | Valid for 30 Calendar Days from Original Issue (through `11 January 2027`) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| Prepared By | SectorFusion Enterprise (`REG: BN555610525` / `GRA TIN: P0062456873`) — Apiligu Asakiso, Chief Executive Officer |
| Proposed Development Investment | **GHS 37,087.50** *(Indicative Reference: USD 2,472.50 at GHS 15.00/USD planning basis; binding contract currency is GHS)* |
| Milestone Payment Schedule | 44.2% Commencement (`GHS 16,387.50`) / 27.9% Staging UAT (`GHS 10,350.00`) / 27.9% Production Handover (`GHS 10,350.00`) |
| Delivery Timeline | 6 Weeks (Phased Execution from Commencement Sign-Off) |
| Optional Annual Maintenance SLA | Single Unified Annual Maintenance and Support SLA: **`GHS 4,800.00 / year`** (Post-Warranty) |
| Classification | Confidential — For Client Executive Review and Sign-Off Only |

---

## 1. Executive Summary and Strategic Mandate

SectorFusion Enterprise submits this formal Technical and Financial Proposal for the end-to-end redevelopment and production delivery of the digital platform for **TSL Sustainability Ltd** and its executive capacity-building division, **TSL Academy** (`https://tslsustainability.com`). Building on our established group engineering continuity across BlueRock Holdings BRH (`SFE-BRH-2026-001`), SLB Consulting Limited (`SFE-SLB-2026-002-R5`), and TAHAT Global Ltd (`SFE-THT-2026-001-R2`), this platform replaces TSL Sustainability's legacy PHP template and fragmented third-party event workflow with a single, self-managed institutional platform engineered specifically for ESG advisory and executive education in Ghana.

Direct forensic inspection of `tslsustainability.com`, `preregistration.online/1128`, live December 2026 email campaigns, and authoritative Name.com DNS records confirmed severe operational failures: every page exposes unmodified Renovix placeholder contacts (`info@renovix.biz`, `+14888444999`) and declares `<html lang="zxx">`; all 8 service links and `/payment` return HTTP 404; `/events` exceeds 36 seconds load time; `/esg` contains no body copy; `/register` displays a `via.placeholder.com` banner and colliding expired events; external workshop bookings lack online payment, valid Ghana phone/email checks, and group discounts; and campaign emails fall back to `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`.

The delivered enterprise platform resolves every documented defect and consolidates six integrated institutional capabilities under one Supabase PostgreSQL 17.12 and serverless TypeScript architecture:

| Platform Pillar | Delivered Institutional Capabilities |
| :--- | :--- |
| 1. 100% Real-Time CMS Website, Partners & Sponsors, Public Security Hygiene and WebP Media Pipeline | Zero hardcoded public copy across 21 public routes (`38` seeded CMS sections) covering Home, About and Leadership, 9 Advisory Services, ESG Knowledge Hub, TSL Academy, Events, Image Galleries, Insights, 24 crawlable Career Openings, Certificate Verification, Unsubscribe, Legal/Accessibility routes, and Contact/RFP intake. Eleven CMS tables—including `partners_sponsors` (`8` institutional/sponsor tiers)—synchronize live via Supabase Realtime. Public chrome carries zero visible Admin Portal links (staff access `/admin` directly by URL). All `56` platform images (`12.24 MB`, `100% image/webp`, covering 49 migrated legacy assets, the branded 1200x630 OpenGraph card, and 6 original realistic Accra ESG editorial photographs) reside in the `tsl-media` Supabase Storage bucket, paired with live browser-side WebP conversion across all Admin uploaders and a protected Media Reference Dependency Inspector (`check_media_references`). |
| 2. TSL Academy Commerce, Premium Invoices, International Thermal/PVC Badges, Check-In Kiosk and Multi-Signatory Certificates | Five-placement Advertising and Campaign Engine wired to atomic individual, corporate group, and walk-in registration (automatic early-bird and 3+ delegate 10% group discounts), per-event configurable payment modes (Online + Invoice, Invoice-Only, Complimentary/Free), Paystack/Hubtel/Flutterwave/Stripe and Bank Transfer checkout, institutional A4 **Premium Invoices & Payment Receipts** (`INV-TSL-YYYY-NNNN` with GRA header, delegate/discount math, Ghana bank settlement details, QR seal, Finance reconciliation, email dispatch, and self-service delegate print), RFC 5545 `/calendar.ics` and `.ics` attachments, **International Physical/Thermal Name Tag Printing** across `8` standards (ISO 7810 CR80 PVC, ISO A6 Summit, 4"x6" Thermal, 4"x3" Lanyard, 90x125mm, 62x100mm Adhesive Thermal Label, Custom mm; Single Thermal/PVC + Multi-Up A4 Crop Marks), QR passes plus 6-digit feature-phone check-in PINs, full-screen Check-In Kiosk (`/admin/kiosk`), and **Unlimited Custom Event-Type Certificates** (`4` layout presets, `1–3` signatories with uploadable transparent signatures and a master Digital vs. Manual Wet-Ink Signing toggle, publicly verifiable and printable at `/verify/:code`). |
| 3. Custom Email/SMS Templates, Outbound Email Anti-Abuse and Provider Protection Architecture | Admin **Custom Email & SMS Templates Studio** (`/admin/templates`, `8` seeded TSL templates: 5 Email + 3 GSM-7 SMS) with clickable `{{merge_tag}}` insertion, sandboxed HTML preview, live GSM-7/UCS-2 segment math, and test sending. Neutralizes SMTP, Private Email, and Brevo provider suspension risks from bot form-bombing by disabling automated outgoing replies to unverified external form submitters (`disable_unverified_external_replies = true`), enforcing mandatory dual-mode CAPTCHA across all 7 public forms (automatic Cloudflare Turnstile with server-issued single-use cryptographic SVG arithmetic fallback), honeypots, fill-timing checks, persistent PostgreSQL rate limiting, direct `anon` PostgREST write revocations, a fail-closed outbound mail guard, an Admin Master Outbound Email On/Off Kill Switch, a daily send cap, RFC 8058 One-Click Unsubscribe, and a queryable security audit log. |
| 4. Enterprise Admin Console, Interactive 8-Role RBAC and Backup/Restore Resilience | Direct-URL **19-module** administrative console displaying the official TSL WebP logo across all admin surfaces with decoupled independent sidebar and main workspace scrolling. Enforces 8 database-backed RBAC roles (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`) and 25 granular permissions (`94` role permission grants), Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix with permanent `super_admin` and last-super-admin database triggers, self-service password/invite flows, standardized paginated tables with bulk actions, universal accessible `<ConfirmDialog>` modals, Maintenance Mode, and an enterprise **Backup & Restore Console** (`/admin/backups`) executing `super_admin`-only 29-table SHA-256 snapshot exports and dry-run-validated chunked restores. |
| 5. Supabase DB & Storage Monitoring, Dynamic SEO, AI Discovery, Core Web Vitals and CTA/SEO Funnels | Live **Observability, SEO, Performance & Funnels Console** (`/admin/analytics` via `/api/monitoring` and `/api/telemetry`) combining live PostgreSQL 17.12 database/table/connection metrics and `tsl-media` Storage quota/MIME/file tracking (`admin_get_db_storage_metrics`), automated SEO & AI-discovery completeness checks, real p50/p75 Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`), 6-source SEO & AI Discovery Funnels (`organic_search`, `ai_search`, `direct`, `social`, `referral`, `campaign`), and 7-stage CTA-to-Attendance Funnels. Paired with dynamic `/robots.txt`, `/sitemap.xml` (`66` live URLs), `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP MCP server (`/api/mcp`), A2A Agent Card, UCP catalog, Edge Renderer (`/api/render`), browser WebMCP, and hybrid FTS + `pg_trgm` search. |
| 6. Ghana Act 843 Data Protection and WCAG 2.2 AA Governance | Persistent Act 843 cookie consent ledger (`cookie_consents`, honoring Global Privacy Control and Do Not Track), RFC 8058 one-click email and SMS opt-out portal (`/unsubscribe`, `opt_out_logs`, reviewed in `/admin/compliance`), dedicated `/privacy`, `/cookies`, `/terms`, and `/accessibility` pages, floating WCAG 2.2 AA `<AccessibilityPanel>` display controls, public accessibility reporting and Admin triage inbox (`accessibility_feedback`), and verified colour contrast across desktop and mobile breakpoints. |

| Architectural Layer | Production Technology and Commercial Baseline |
| :--- | :--- |
| Frontend and Accessibility | React 19; TypeScript 5.9 (Strict); Vite 6 (`2,628` bundled modules); Tailwind CSS v4; WCAG 2.1/2.2 AA; Browser WebP Conversion; Native `PerformanceObserver` CWV Telemetry |
| Database, Storage and Real-Time | Supabase PostgreSQL 17.12 (`41` Public Tables across Migrations `001`–`011`, `41/41` 100% RLS, `141` Policies, `172` Indexes, Zero Unindexed FKs, `3` `security_invoker` Views, `11` Realtime Tables, `tsl-media` Bucket with `56` WebP Assets / `12.24 MB`) |
| Serverless Security, Ops and AI Layer | `18` TypeScript Serverless APIs (`68/68` live API tests pass; `54/54` DB verification checks pass): Invoices, Backup & Restore, Monitoring, Telemetry, Fail-Closed Email/SMS Templates & Anti-Abuse, Dual-Mode CAPTCHA, Payments, RFC 5545 `.ics`, Opt-Out, Dynamic `/robots.txt`, Sitemap, LLMs, 9-Tool MCP, UCP, Edge OG/Markdown Renderer |
| Commercial Baseline | **GHS 37,087.50** (`USD 2,472.50` indicative ref); 6-Week Phased Schedule; `44.2% / 27.9% / 27.9%` Milestones; 30-Day Post-Launch Engineering Warranty; Single Unified Annual Maintenance SLA (`GHS 4,800.00/yr`) |

---

## 2. Ghana Industry and Regulatory Context

Under the Companies Act, 2019 (Act 992) and the Institute of Chartered Accountants, Ghana Act, 2020 (Act 1058), **ICAG** formally approved Ghana's phased adoption roadmap for the International Sustainability Standards Board (ISSB) standards—**IFRS S1** (*General Requirements for Disclosure of Sustainability-related Financial Information*) and **IFRS S2** (*Climate-related Disclosures*). Both standards structure corporate disclosures across Governance, Strategy, Risk Management, and Metrics and Targets.

| ICAG Adoption Phase | Mandatory Effective Date | Covered Entities in Ghana | Statutory Reporting and Assurance Rules |
| :--- | :--- | :--- | :--- |
| Phase 1: Voluntary Adoption | 1 January 2024 – 2026 | Early-adopting companies and regulated financial institutions | Voluntary adoption aligned with ISSB effective dates and Bank of Ghana climate-risk directives. |
| Phase 2 (Group 1): Significant Public Interest Entities (SPIEs) | 1 January 2027 | GSE-listed firms, regulated banks, insurers, corporate trustees, pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement, automobile manufacturing, non-renewable power | Mandatory inclusion in the Annual Report positioned after the Directors' Report and before the Independent Auditor's Report, signed by two directors and the Chief Sustainability Officer (or designated executive). |
| Phase 2/3 (Group 2): Other Mandatory Adopters (OMAs) | 1 January 2028 | Remaining companies incorporated under Act 992 outside statutory exemptions | Full mandatory adoption across private-sector corporate preparers using IFRS S1/S2 transition reliefs where applicable. |
| GHG Accounting and Independent Assurance (ISSA 5000) | Voluntary Year 1; Mandatory Year 2 onward | All adopting entities under ICAG guidelines | GHG Protocol Scope 1 (direct) and Scope 2 (purchased electricity/energy) inventories required under IFRS S2; external assurance under ISSA 5000 progresses from limited to reasonable assurance via ICAG-licensed practitioners. |

As an **ISSB Training Partner** convening regional decision-makers through the *Africa Global ESG and Sustainability Reporting Summit* and executing intensive preparer cohorts (including the 16–17 December 2026 *IFRS S1 and S2 Sustainability Reporting for Preparers* workshop priced at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ participants), TSL Sustainability requires institutional digital infrastructure capable of converting statutory demand directly into enrolled cohorts, reconciled corporate invoices, physical conference credentials, and verifiable certificates without external vendor friction.

---

## 3. Forensic Audit of Existing Platform, Registration and DNS Posture

Full line-by-line technical evidence is documented in the companion TRD (`SFE-TSL-2026-001-TRD`). The table below contrasts every verified live defect recorded on 12 December 2026 against the production-delivered architecture.

| Audit Dimension | Verified Legacy State (12 December 2026) | Delivered Production Platform (`SFE-TSL-2026-001`) |
| :--- | :--- | :--- |
| Core Technology and Caching | Apache/PHP CodeIgniter on unmodified Renovix HTML template; `Cache-Control: no-store` breaks browser bfcache; unused DataTables, pdfmake, and JSZip bundles loaded. | React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, Supabase PostgreSQL 17.12, and 18 edge serverless APIs with immutable asset caching, self-hosted WOFF2 fonts, and route code splitting. |
| SEO, Language and AI Discovery | `<html lang="zxx">`, duplicate `<title>TSL - Welcome</title>`, empty meta descriptions, HTTP 404 on `/robots.txt`, `/sitemap.xml`, `/llms.txt`; Lighthouse Desktop SEO 60/100. | `<html lang="en">`, unique per-route metadata, dynamic database-backed `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, `/llms-full.txt`, 9-tool MCP, UCP catalog, Edge Renderer with item-specific `og:image`, and live SEO & Core Web Vitals monitoring in `/admin/analytics`. |
| Brand Integrity, Chrome and Navigation | Top header exposes `mailto:info@renovix.biz` and `tel:+14888444999`; `/home` contains typo `info@tslsustainability.co`; relative URLs 404 on `/blog/*`; malformed footer hides 5 links. | Single-source `site_settings` syncing verified Accra contacts globally; structured CMS navigation/footer editors; overflow-safe desktop navigation across `1024px`–`1536px`; zero visible Admin links on public chrome; live Partners & Sponsors directory. |
| Services and ESG Content | 8 of 8 `/services` cards link to missing `.html` files (HTTP 404); `/esg` has zero body content below the hero. | 9 complete advisory detail pages (`/services/:slug`) with Storage WebP imagery and an authoritative `/esg` Knowledge Hub covering ICAG 2027/2028 rules, Scope 1/2 GHG, and ISSA 5000. |
| Events Performance, Media and Checkout | `/events` exceeded 36 seconds load time loading 43+ unoptimized JPGs including a 21.7MP poster; `/payment` returns HTTP 404; `/register` displays `via.placeholder.com/1500x500` and expired 2025/2026 events. | Sub-2.5s LCP events hub backed by `tsl-media` WebP storage (`56` WebP files), per-event configurable payment modes (Online + Invoice, Invoice-Only, Free), early-bird and 3+ 10% group pricing, institutional A4 Invoices (`INV-TSL-YYYY-NNNN`), and RFC 5545 `.ics` calendar sync. |
| TSL Academy, Badges and External Form | `/academy` omits ISSB Training Partner status and has no catalogue; external `preregistration.online/1128` traps copy in one JPEG, breaks Ghana phone entry (`type="number"`), disables email checks (`noValidate`), clips submit button, and has no checkout or credentialing. | Native TSL Academy portal across In-Person, Virtual, and Hybrid programmes, CAPTCHA-protected booking, QR tickets + 6-digit feature-phone PINs, international physical/thermal name tag printing (8 standards), full-screen Check-In Kiosk, and unlimited multi-signatory PDF certificates verifiable at `/verify/:code`. |
| Email Auth, Templates and Anti-Abuse Risk | Campaign emails sent from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`; `tslsustainability.com` SPF and DKIM omit Brevo/Resend; DMARC `p=none` lacks `rua`; open forms risk provider suspension from bot abuse. | Authenticated `@tslsustainability.com` delivery via Brevo REST/SMTP relay, Resend, or Custom SMTP with SPF/DKIM/DMARC remediation, Custom Email & SMS Template Studio (`8` seeded templates), RFC 8058 One-Click Unsubscribe, disabled unverified external form replies, dual-mode CAPTCHA, rate limits, and Admin Master Kill Switch. |
| Careers, Contrast and Accessibility | 24 roles hidden inside a JS `<select>` (uncrawlable); JS console errors on `/blog`, `/careers`, `/request`; Lighthouse Accessibility 88/100; `#FF6D00` (2.82:1) and black-on-teal (3.0:1) fail WCAG AA. | All 24 Accra Hybrid roles indexed with `JobPosting` JSON-LD; zero console errors; WCAG 2.2 AA contrast tokens (>=4.5:1); floating `<AccessibilityPanel>`, Act 843 cookie consent & opt-out ledger, and accessibility feedback inbox. |

---

## 4. Target Architecture, Real-Time CMS, Partners & Sponsors and WebP Media Pipeline

### 4.1 100% Real-Time CMS Public Website, Partners & Sponsors and Security Separation

Every public page reads directly from Supabase PostgreSQL (`site_settings`, `38` seeded `cms_sections` rows across migrations `004` and `010`, `partners_sponsors`, and domain tables) with zero hardcoded marketing copy. **Eleven** public CMS tables subscribe to Supabase Realtime so updates saved in `/admin` propagate live to connected browser sessions without redeployment or page reload.

Migration `011_enterprise_templates_partners_observability.sql` adds a dedicated `public.partners_sponsors` table and `/admin/partners` module supporting eight institutional tiers (`strategic_partner`, `regulatory_partner`, `training_partner`, `platinum_sponsor`, `gold_sponsor`, `silver_sponsor`, `institutional_sponsor`, `media_partner`), event-level association, WebP logo uploads, and display ordering. Five verified TSL ecosystem partners (IFRS Sustainability Alliance / ISSB Training Partner, BlueRock Holdings BRH, SLB Consulting Limited, TAHAT Global Ltd, and Institute of Chartered Accountants, Ghana) are seeded cleanly without fabricated corporate logos and rendered across Home, About, Events, and Event Detail views.

To maintain strict administrative separation, public website chrome (`Navbar`, `Footer`, `NotFoundPage`, `MaintenanceGate`, and mobile drawers) displays zero visible "Admin Portal" links or `/admin` anchors. Authorized TSL staff navigate directly to `/admin`.

| Public Route Group | Dynamic Content Scope and Authentic TSL Coverage |
| :--- | :--- |
| Home (`/`) | CMS hero, five-placement interactive ad engine, flagship December 2026 IFRS S1/S2 workshop spotlight, TSL Academy overview, 9 advisory services showcase, verified Partners & Sponsors showcase, summit highlights, latest insights, and CAPTCHA-guarded newsletter sign-up. |
| About and Leadership (`/about`) | Firm profile, BlueRock Holdings group context, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) projected dynamically into `Person` JSON-LD and AI discovery feeds, and live tier-grouped Partners & Sponsors. |
| Advisory Services (`/services`, `/:slug`) | 9 complete service pages: ESG Strategy Crafting, IFRS S1 & S2 Reporting, Scope 1 & 2 GHG Accounting, Limited Assurance & ISSA 5000 Readiness, Stakeholder Governance, Supply Chain Sustainability, ESG Metrics, Green Finance Counsel, and Corporate Training. |
| ESG Knowledge Hub (`/esg`) | Environmental, Social, and Governance pillar guides, ICAG Ghana 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, and ISSA 5000 limited assurance checklists. |
| TSL Academy (`/academy`, `/:slug`) | Prominent ISSB Training Partner positioning across 6 structured In-Person, Virtual, and Hybrid courses with curricula, learning outcomes, faculty metadata, technical memos, and CAPTCHA-guarded programme inquiries. |
| Events and Galleries (`/events`, `/gallery`) | WebP lazy-loaded directory with pagination and multi-facet filtering for upcoming workshops and completed flagships, per-event payment indicators, event-specific sponsors, RFC 5545 `<CalendarSyncMenu>`, and tagged photo albums (`3` albums, `34` media items) with native `<dialog>` lightbox. |
| Insights, Careers, Verify, Unsubscribe and Governance | Editorial memos and summit media (YouTube `95aEOvN9smM`), all 24 authentic Accra Hybrid openings with `JobPosting` JSON-LD, CAPTCHA-guarded `/contact` desk, QR/manual `/verify/:code` portal with live official certificate preview and print, RFC 8058 `/unsubscribe` opt-out page, and statutory `/privacy`, `/cookies`, `/terms`, and `/accessibility` routes. |

### 4.2 Supabase Storage WebP Media Pipeline, Live Conversion and Reference Guard

Migration `006_storage_buckets.sql` establishes the dedicated public Supabase Storage bucket (`tsl-media`, 15 MB per-file limit, strict MIME allowlist) governed by four explicit Row-Level Security policies on `storage.objects`: public read (`SELECT`) and authenticated staff-only write (`INSERT`, `UPDATE`, and `DELETE`).

All 49 legacy external images previously hotlinked from `tslsustainability.com` and `eventregistration.online`, the generated 1200x630 branded social OpenGraph card (`brand/tsl-og-default.webp`), and 6 original realistic Accra ESG editorial photographs—**56 verified `image/webp` assets (`12.24 MB`)** in total—are served cleanly from `tsl-media` with zero remaining external legacy image hotlinks anywhere in PostgreSQL or source code.

For ongoing editorial updates, every image field in the Admin Console embeds `<AdminImageUploader>` (powered by `src/lib/mediaUpload.ts`), converting uploaded JPEG, PNG, AVIF, and GIF files into aspect-preserved WebP inside the browser before uploading to `tsl-media`, while `<AdminMultiImageUploader>` handles concurrent batch Gallery uploads. To prevent accidental broken media references, `public.check_media_references(p_urls text[])` (migrations `008` and `009`) scans all content, template, profile, and configuration tables before any gallery album or asset can be deleted, surfacing live `In Use` badges and blocking unsafe deletes (with an audited `super_admin` override).

---

## 5. End-to-End TSL Academy, Premium Invoices, International Badges, Kiosk and Multi-Signatory Certificates

Extending our TAHAT Global conversion architecture (`SFE-THT-2026-001-R2`), the platform manages the complete executive training, summit, invoicing, badge printing, check-in, and certification lifecycle:

| Lifecycle Stage | Operational Modules and Engineering Controls |
| :--- | :--- |
| 1. Interactive Real-Time Advertising and Campaign Engine (`ad_campaigns`) | Supports urgent workshop and summit campaigns across five non-intrusive placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with four themes (`emerald`, `gold`, `slate`, `urgent`), countdown timers, page targeting, active windows, direct registration or CAPTCHA-guarded callback CTAs, and server-side impression/click analytics via `track_ad_event`. |
| 2. Dynamic Individual, Corporate Group and Walk-In Registration (`create_event_registration`) | Row-locked PostgreSQL booking enforces seat capacity, accessible Ghanaian telephone (`+233`) and email validation, single or multi-delegate corporate rosters, automatic early-bird rates (`GHS 5,000` vs. `GHS 7,500` regular) and 3+ delegate 10% group discounts (`GHS 4,500` each), unique attendee QR tokens, and **6-digit feature-phone check-in PINs** (`checkin_pin`) for non-smartphone delegates. Staff can also register walk-in or telephone delegates directly inside `/admin/events?tab=registrations`. |
| 3. Per-Event Payment Modes and Multi-Provider Checkout (`api/payments.ts`) | Per-event controls (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`) support Online + Proforma Invoice, Invoice-Only, and Complimentary/Free registration modes. Routes online checkout through active allowed gateways (Paystack sandbox/live, Hubtel, Flutterwave, Stripe) with server-side webhook verification alongside Bank Transfer reconciliation. |
| 4. Premium Institutional Invoices and Payment Receipts (`public.invoices`, `api/invoices.ts`, `InvoiceModal`) | Sequential invoice generation (`INV-TSL-YYYY-NNNN` via `generate_invoice_number()`) producing A4 print-ready institutional Invoices and Payment Receipts featuring the official TSL WebP logo, corporate header, Bill-To organization details, itemized delegate lines with early-bird and 10% group discount math, status seal (`PAID`, `PROFORMA — PAYMENT DUE`, `PARTIALLY PAID`, `WAIVED`), Paystack/Bank Transfer settlement instructions, and a verification QR code. Delegates can view and print their official invoice right on the registration confirmation screen (`public_get`), while Finance Officers reconcile statuses and email HTML invoices (`send_invoice_email`) from `/admin/events?tab=registrations`. |
| 5. RFC 5545 Calendar Sync and `.ics` Attachments (`api/calendar.ts`, `api/_lib/ics.ts`) | Publishes a live subscribable `/calendar.ics` feed (`Africa/Accra` timezone) and single-event/registration `.ics` downloads via `<CalendarSyncMenu>` (Google Calendar, Outlook, Apple Calendar), while verified confirmation emails attach RFC 5545 `.ics` files automatically. |
| 6. International Physical/Thermal Name Tag Printing (`BadgePrintEngine`, `badge_templates`) | Supports **8 international conference and hardware print standards** (`6` pre-seeded templates + custom mm): ISO 7810 CR80 PVC Landscape (`85.6 x 53.98 mm`) and Portrait (`53.98 x 85.6 mm`), ISO A6 High-Profile Executive Summit Credential (`105 x 148 mm`), 4"x6" Fanfold Thermal Conference Badge (`101.6 x 152.4 mm`), 4"x3" Executive Lanyard Insert (`101.6 x 76.2 mm`), 90x125mm TSL Conference Pouch, 62x100mm Adhesive Thermal Stick-On Label, and Custom `mm`. Dynamic `@page` print CSS outputs either **Single Thermal / Direct-to-Card PVC** (Brother, Zebra, Star, Evolis) or **Multi-Up A4 Cut-Sheets with hairline guillotine crop marks**, featuring 7 WCAG-AA role color bands (`Delegate`, `Speaker`, `VIP`, `Sponsor`, `Faculty`, `Staff`, `Media`), lanyard slot guides, optional event sponsor strip, QR code, and 6-digit PIN. |
| 7. Dedicated Pass Desk and Full-Screen Check-In Kiosk (`/admin/attendance`, `/admin/kiosk`) | Coordinators search passes by Name, Phone, Registration Code, QR, or 6-digit PIN, dispatch feature-phone pass SMS messages, batch-print physical name tags, and operate a distraction-free full-screen Check-In Kiosk combining browser/handheld QR scanning (`html5-qrcode`) with a touch-friendly manual PIN check-in desk, instant badge printing, and undoable `attendance_logs` history. |
| 8. Unlimited Multi-Signatory Custom Certificates and Verification (`/admin/certificates`, `/verify/:code`) | Supports unlimited custom templates tailored per event type (`workshop`, `summit`, `masterclass`, `webinar`, `clinic`, `conference`, `training`) across `4` layout presets (`Classic Institutional`, `Modern Executive`, `Gold Seal Summit`, `Minimal Academic`), configurable A4 orientation, colours, embossed seal, CPD hours, and **1–3 Signatories** supporting transparent PNG/WebP digital signature uploads, per-signatory Digital vs. Manual Wet-Ink mode, and a master **Digital Signatures / Manual Wet-Ink Signing** switch. Public `/verify/:code` lookups validate active/revoked status and allow recipients and employers to preview and print the official rendered certificate cleanly. |

### 5.1 Per-Event Payment Configuration Matrix

| Configured Event Mode | Event Database Flags | Public Checkout and Backend Enforcement |
| :--- | :--- | :--- |
| Online Payment and Proforma Invoice | `require_payment = true`, `online_payment_enabled = true` | Displays active online gateways (filtered to `allowed_payment_providers` if set) alongside Bank Transfer / Proforma Invoice, custom `payment_instructions`, and instant `INV-TSL-YYYY-NNNN` Invoice viewing/printing. Cryptographically verified online payment triggers receipt and `.ics` email dispatch. |
| Invoice / Bank Transfer Only | `require_payment = true`, `online_payment_enabled = false` | Hides online checkout gateways in the registration modal and coerces `payment_provider = 'bank_transfer'` server-side; issues a tracked `INV-TSL-YYYY-NNNN` proforma invoice with corporate settlement instructions for Finance Officer verification. |
| Complimentary / Free Registration | `require_payment = false` | Switches registration into a streamlined 2-step flow (Details + CAPTCHA directly to Confirmed QR Pass, 6-digit PIN, Badge code, and Calendar Sync), skipping checkout and recording `total_amount = 0`, `payment_status = 'waived'`, `status = 'confirmed'`, and `payment_provider = 'free_registration'`. |

---

## 6. Custom Email/SMS Templates, Outbound Email Anti-Abuse and Provider Protection

### 6.1 Custom Email and SMS Template Studio (`/admin/templates`, `public.notification_templates`)

TSL staff author and update transactional and campaign messaging directly in `/admin/templates` without developer assistance. Eight formal TSL templates ship pre-seeded—five Email templates (`event_registration_confirmed`, `payment_invoice_receipt`, `training_enrollment_confirmed`, `certificate_issued`, `event_reminder`) and three GSM-7 SMS templates (`event_pass_pin_sms`, `payment_confirmed_sms`, `event_broadcast_sms`). The studio provides clickable `{{merge_tag}}` insertion chips (`participant_name`, `event_title`, `event_date`, `event_location`, `registration_code`, `checkin_pin`, `invoice_number`, `amount_paid`, `certificate_code`, `verify_url`, `unsubscribe_url`), sandboxed HTML rendering previews (`preview_template`), real-time GSM-7 vs. UCS-2 SMS character and segment math (`analyzeSmsSegments`), per-trigger default assignment, and staff test dispatches (`test_template`) routed strictly through the anti-abuse guard.

### 6.2 Outbound Email Anti-Abuse and Provider Protection Architecture

Websites that automatically send confirmation emails to unverified addresses submitted on public forms are routinely exploited by botnets for form-bombing and backscatter abuse, causing hosted SMTP, Private Email, or Brevo providers to suspend legitimate domain mail across `@tslsustainability.com`. SectorFusion Enterprise engineered a multi-layer protection architecture (`migrations 007`–`009`, `api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `api/notifications.ts`, `api/unsubscribe.ts`, and `PublicFormGuard.tsx`):

| Protection Layer | Engineered Control and Runtime Guarantee |
| :--- | :--- |
| Disabled Unverified External Auto-Replies | `email_anti_abuse_settings.disable_unverified_external_replies` defaults to `true`. All 7 public forms persist submissions strictly through `POST /api/public-submit` (direct `anon` PostgREST inserts revoked in Migration `009`) without firing automated emails to unverified external addresses. External confirmations dispatch only after cryptographically verified online payment (`payment_status = 'paid'`) or an explicit authenticated staff action in `/admin`. |
| Mandatory Auto-Selecting Dual-Mode CAPTCHA | Every public form embeds `<PublicFormGuard>` backed by `GET /api/captcha`. When `TURNSTILE_SECRET_KEY` and a Turnstile site key are configured, Cloudflare Turnstile activates automatically. When Turnstile credentials are absent, the server issues a single-use cryptographic SVG arithmetic challenge stored in `public.captcha_challenges` (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic `used_at` claim, zero `anon`/`authenticated` access). |
| Honeypot, Timing and Persistent Rate Limits | Rejects automated scripts via off-screen honeypot trapping (`company_website_url`), minimum form-fill timing (`min_form_fill_ms`, default 2,500 ms), and persistent PostgreSQL sliding-window IP-hash rate limits (`form_rate_limits`, default 5 submissions per 15 minutes per form type, returning HTTP 429). |
| Fail-Closed Outbound Guard and Master Kill Switch | `assertOutboundEmailAllowed()` wraps every email send in `api/notifications.ts` (including template tests and invoice emails). If settings cannot be queried from PostgreSQL, outbound mail fails closed and halts. Administrators control an immediate **Master Outbound Email On/Off Kill Switch** (`outbound_email_enabled`, protected by `<ConfirmDialog>`) plus a configurable `daily_outbound_email_cap` (default 250/day) inside `/admin/system?tab=anti-abuse`. |
| RFC 8058 Opt-Out and Security Audit Ledger | Campaign emails embed RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers and signed `/unsubscribe` links; marketing SMS appends an explicit opt-out URL, logging every withdrawal to `public.opt_out_logs`. Every blocked and permitted anti-abuse event logs to `public.email_anti_abuse_logs` with filters and CSV export. |

---

## 7. Enterprise Admin Console, Interactive 8-Role RBAC and Backup/Restore Console

The direct-URL Admin Console (`/admin`) spans **19 lazy-loaded operational modules** plus 3 session-independent auth views (`AdminLogin`, `AdminForgotPassword`, `AdminResetPassword`). Every admin surface displays the official TSL WebP logo (`brand/tsl-logo.webp`), and the desktop shell decouples sidebar navigation scrolling from main workspace scrolling so navigation remains pinned and independently scrollable on long configuration screens.

Authorization enforces server-verified JWT authentication, **8 database-backed RBAC roles** (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`), and **25 granular permissions** (`94` seeded role-permission grants checked via `private.has_permission()`).

| Governance Module | Delivered Operational Capabilities |
| :--- | :--- |
| Interactive Role Management and Permission Matrix (`/admin/users?tab=roles`) | Super administrators operate an Interactive Role Editor (`update_role`), Batch User Assignment (`assign_role_members`), and a live toggleable 8-role x 25-permission matrix (`admin_set_role_permissions` atomic RPC) with unsaved-changes review. Both UI and PostgreSQL trigger `private.guard_super_admin_changes()` permanently lock `super_admin` permissions and prevent any caller from demoting, deactivating, or deleting the last active `super_admin` account. |
| Enterprise Backup and Restore Console (`/admin/backups`, `api/backup-restore.ts`) | Strictly gated to `super_admin` JWT verification. Exports a deterministic, canonical JSON snapshot across an explicit FK-ordered **29-table application allowlist** (excluding `auth.*`, `user_profiles`, `roles`, `role_permissions`, provider `secret_config`, `captcha_challenges`, and `form_rate_limits`), computes a SHA-256 integrity hash, and logs snapshot metadata to `public.system_backups` and `audit_logs`. Safe Restore performs server-side `validate` dry-run verification (confirming SHA-256 hash integrity and displaying a side-by-side 29-table live vs. incoming row diff) gated behind `<ConfirmDialog>` (`confirm_restore: true`) before executing chunked FK-ordered upserts without locking out administrators. |
| Self-Service Authentication, Data Tables and Universal `<ConfirmDialog>` | Dedicated `/admin/forgot-password`, `/admin/reset-password`, `/admin/accept-invite`, and `/admin/account` flows with `must_change_password` enforcement and `log_auth_event` auditing. Standardized paginated `AdminDataTable` views (`10 / 25 / 50 / 100`), multi-field filters, `aria-sort` sorting, CSV exports, bulk actions, structured Navigation/Footer editors, and zero native `window.confirm`/`window.alert` calls across all 19 modules. |
| System Configuration, Maintenance and Audit Logs | Unified `/admin/system` panels for Payment, Email, SMS, **Email Security & Anti-Abuse (`?tab=anti-abuse`)**, live `test_provider` diagnostics, chronological `audit_logs`, and one-toggle Scheduled Downtime Banner and Full Maintenance Mode preserving direct `/admin` access. |

---

## 8. Supabase DB & Storage Monitoring, Dynamic SEO, AI Discovery, Core Web Vitals and Funnels

### 8.1 Unified Observability, SEO, Performance and Funnel Console (`/admin/analytics`)

Backed by `GET /api/monitoring?range=7d|30d|90d`, `POST /api/telemetry`, `public.admin_get_db_storage_metrics()`, `public.analytics_events`, and `public.web_vitals_metrics`, administrators inspect four real-time operational dashboards inside `/admin/analytics`:

1. **Supabase Database and Storage Monitoring:** Reports live PostgreSQL 17.12 database size (`19 MB` baseline), active vs. max connections, 100% RLS coverage (`41/41` tables), sortable per-table row estimates, table/index byte sizes, dead tuples, and last autovacuum timestamps, paired with `tsl-media` Storage object count (`56` files), total storage usage (`12.24 MB`), quota progress bar, MIME breakdown (`100% image/webp`), and top 10 largest objects.
2. **SEO and AI Discovery Completeness:** Live audit across published CMS sections, services, academy programmes, events, insights, galleries, careers, partners, and `site_settings` displaying meta title/description completeness gauges, WebP OG image coverage, live `/sitemap.xml` URL count (`66`), `/robots.txt` AI-bot policy status, `/llms.txt` and 9-tool `/api/mcp` status, and actionable SEO gap checks.
3. **Performance and Core Web Vitals:** Consent-independent, zero-PII Real User Monitoring collected via native browser `PerformanceObserver` (`src/lib/telemetry.ts`) aggregating p50 and p75 `LCP`, `INP`, `CLS`, `FCP`, and `TTFB` against Google Core Web Vitals thresholds (`Good`, `Needs Improvement`, `Poor`) with device breakdown and per-route p75 tables.
4. **SEO / AI Discovery Funnels and CTA-to-Attendance Funnels:** Consent-aware behavioral funnel tracking (`tsl_consent` analytics check; respects Global Privacy Control and Do Not Track) classifying incoming referrals and UTMs across six acquisition buckets (`organic_search`, `ai_search` covering ChatGPT/Perplexity/Claude/Gemini/Copilot, `direct`, `social`, `referral`, `campaign`) and charting both the **SEO & AI Discovery Funnel** (Landing Views -> CTA Clicks -> Form Submissions -> Registrations) and the **7-Stage CTA-to-Attendance Funnel** (`Page View` -> `CTA Click` -> `Form Open` -> `Form Submit` -> `Registered` -> `Paid` -> `Checked In`), alongside Top CTAs and Top SEO Landing Pages.

### 8.2 Dynamic Admin-Driven SEO, AI Discovery and Social OG Endpoints

| Endpoint / Protocol | Live Database Specification |
| :--- | :--- |
| Dynamic `/robots.txt` (`api/robots.ts`) | Live database-backed crawler policy governed in `/admin/cms?tab=settings` (`robots_allow_ai_bots`, `robots_extra_disallow`), publishing `/sitemap.xml`, `/llms.txt`, and `/llms-full.txt` directives and permanently disallowing `/admin/` and private `/api/*` endpoints. |
| Dynamic `/sitemap.xml` (`api/sitemap.ts`) | Indexes `66` live URLs across core routes, CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, insights, gallery albums, and 24 career openings with live `lastmod` timestamps. |
| `/llms.txt` and `/llms-full.txt` (`api/llms.ts`) | Generates structured Markdown summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership and Staff Directory (excluding private emails and auth PII), TSL Academy courses, event pricing and payment modes, and careers. |
| `/.well-known/mcp.json`, `agent.json` and `POST /api/mcp` | Streamable-HTTP JSON-RPC 2.0 public MCP server exposing 9 live tools: `get_organization_profile`, `list_leadership_and_staff`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and Zod-validated `submit_inquiry`. |
| `/.well-known/ucp.json` and `/api/ucp/catalog` | Universal Commerce Protocol discovery and live structured catalogue publishing active academy courses, upcoming events, pricing/group tiers, per-event payment modes, and active checkout methods. |
| Edge Bot, Social Crawler and Markdown Renderer (`api/render.ts`) | Serves clean Markdown on `Accept: text/markdown` and lightweight semantic HTML with JSON-LD (`Organization`, `EducationalOrganization`, `Person` for Leadership/Staff on `/about`, `Service`, `Course`, `Event`, `Article`, `JobPosting`) plus item-specific social share `og:image` / `twitter:image` (`summary_large_image`) falling back cleanly to `brand/tsl-og-default.webp` (1200x630). |
| Browser WebMCP and Hybrid Search | Feature-detected `navigator.modelContext` registration (`src/lib/webmcp.ts`) paired with PostgreSQL weighted full-text (`ts_rank_cd`) plus trigram (`pg_trgm`) search across all published collections. |

---

## 9. Configurable Payment, SMS and Email Providers (with DNS Remediation Plan)

All third-party payment, SMS, and email services execute behind modular server-side adapters with strict `secret_config` column revocation so TSL Sustainability retains vendor independence and direct ownership of all merchant accounts and usage commissions.

| Provider | Category | Verified Rate Baseline (Client Out-of-Scope) | Architectural Integration Role |
| :--- | :--- | :--- | :--- |
| Paystack Ghana | Payment | 1.95% flat (MTN/Telecel/AT MoMo + Cards); GHS 0 monthly; T+1 settlement; GHS 1 MoMo / GHS 8 Bank payout. | Default primary online checkout (sandbox & live modes; HMAC-SHA512 webhooks). |
| Hubtel Ghana | Payment | ~1.95% standard (1.5%–2.0% by tier); Bank of Ghana Enhanced PSP; supports GHQR and USSD. | Configurable Ghanaian alternative. |
| Flutterwave Ghana | Payment | MoMo ~1.85%–2.0% (Telecel up to 2.2%); Local Cards ~2.3%–2.6%; Intl Cards 4.8%; 1.5% MoMo / GHS 10 Bank payout. | Pan-African multi-currency summit option. |
| Stripe | Payment | US standard 2.9% + $0.30 (+1.5% intl + FX); Ghana is on Extended Network (no direct Ghana accounts). | Optional adapter for eligible foreign USD/EUR subsidiary only. |
| Bank Transfer / Proforma | Payment | 0% gateway commission; automated `INV-TSL-YYYY-NNNN` invoice reconciled by Finance Officers. | Active companion for corporate group bookings and sole mode on Invoice-Only events. |
| Arkesel | SMS | Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035. | Default primary Ghana SMS gateway (free sandbox, DLR webhooks, feature-phone PIN passes). |
| Hubtel SMS / mNotify | SMS | Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits). | Switchable domestic Ghana SMS alternatives. |
| Twilio | SMS | ~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost). | Optional fallback solely for non-Ghana international delegates. |
| Brevo (REST API v3 + SMTP Relay) | Email | Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded). | Default primary supporting Brevo API v3 and Brevo SMTP relay (`smtp-relay.brevo.com:587`) with `.ics` attachments and Custom Templates, shielded by the fail-closed anti-abuse guard and daily cap. |
| Resend / Custom SMTP | Email | Resend: Free 3,000/mo (100/day), Pro $20/mo (50k/mo); Custom SMTP: existing hosted mail. | Switchable transactional API or TLS domain SMTP failover. |

*Mandatory Email DNS Authentication Remediation (`tslsustainability.com`):* Live DNS inspection on Name.com confirmed that `tslsustainability.com` currently lacks Brevo/Resend SPF authorization, lacks Brevo/Resend DKIM selectors, and publishes DMARC as `p=none` without an aggregate reporting address—causing December 2026 Brevo broadcasts to fall back to `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`. During cutover, SectorFusion Enterprise merges Brevo/Resend DNS records cleanly within RFC 7208 SPF lookup limits, publishes 2048-bit DKIM keys, enables DMARC aggregate reporting (`rua=mailto:dmarc@tslsustainability.com`), preserves existing MX and Google Search Console verification records, and stages progression to `p=quarantine` and `p=reject` compliant with Google and Yahoo 2024+ sender rules.

---

## 10. Database Architecture, Security, WCAG 2.2 AA and Act 843 Compliance

The platform runs on **41 normalized PostgreSQL 17.12 tables** across checksum-tracked idempotent migrations `001` through `011` with Row-Level Security enabled on 100% of public tables (`41/41`), `141` active RLS policies, `172` indexes with zero unindexed foreign keys, `3` `security_invoker = true` views, `11` Realtime-published CMS tables, and `4` explicit Storage RLS policies protecting the `tsl-media` bucket. Administrative authorization never relies on client-modifiable `raw_user_meta_data`; all policies verify active database role and permission membership via hardened `private` schema helpers (`private.has_permission()` and `private.guard_super_admin_changes()`). Provider `secret_config` columns are revoked at the PostgreSQL column level from `anon` and `authenticated` roles and accessed strictly inside serverless functions; anti-abuse tables (`captcha_challenges`, `form_rate_limits`), telemetry write paths, and `system_backups` remain isolated from public access.

Frontend engineering satisfies **WCAG 2.1 / 2.2 Level AA** and Modern Web Guidance standards: minimum 4.5:1 body contrast (replacing legacy `#FF6D00` and black-on-teal defects), native `<dialog>` modals with Safari light-dismiss pointer fallbacks, `:user-invalid` accessible validation with synced ARIA states, container-query responsive tables, `prefers-reduced-motion` discipline with pause/play controls on auto-advancing spotlights, floating `<AccessibilityPanel>` display preferences, and a public `accessibility_feedback` reporting and Admin triage inbox.

Alignment with the **Ghana Data Protection Act, 2012 (Act 843)** includes a persistent `<CookieConsent>` preference manager honoring Global Privacy Control (`navigator.globalPrivacyControl`) and Do Not Track and logged with UUID consent receipts to `public.cookie_consents`, RFC 8058 one-click email and SMS opt-out controls (`/unsubscribe`, `public.opt_out_logs`, reviewed in `/admin/compliance`), dedicated `/privacy`, `/cookies`, and `/terms` routes, zero private staff email exposure in public discovery/MCP feeds, and minimal public PII on `/verify/:code`.

---

## 11. SectorFusion Enterprise Profile, Delivery Team and Verified Portfolio

**SectorFusion Enterprise** (`REG: BN555610525`, `GRA TIN: P0062456873`) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm headquartered at **Adjringanor, East Legon, Accra, Ghana** (with operations in Accra and Tamale and remote global delivery; Contact: `+233 246 904 618` | `info@sectorfusionenterprise.com` | `https://www.sectorfusionenterprise.com`). Operating in IT and software engineering since 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1/2.2 AA standards.

### 11.1 Assigned Verified Delivery Team

| Team Member | Verified Role and Credentials | TSL Sustainability Engagement Ownership |
| :--- | :--- | :--- |
| Apiligu Asakiso | Founder, Chief Executive Officer and Principal Solutions Architect *(BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs enterprise architecture and payments)* | Executive sponsor, overall platform architecture, payment/invoice/notification/anti-abuse design, and client governance. |
| Ahmed Abdul Karim | Chief Technology Officer *(BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems and AI/LLM reliability)* | Serverless API layer (18 endpoints), Remote MCP/UCP endpoints, Backup/Restore, Observability/Funnels, and deployment reliability. |
| Hermas Songtaa Wasaal | Chief Information Security and Cloud Officer *(BSc CSE, UMaT; former Associate Researcher, AITI-KACE; Cisco CyberOps, AWS Cloud Practitioner, CCNA)* | Supabase 41-table RLS audit (`141` policies), fail-closed email anti-abuse hardening, secret isolation, Cloudflare WAF/HSTS, and SPF/DKIM/DMARC DNS cutover. |
| Fadlu Mohammed Haruna | Senior Solutions Architect and Systems Integration Lead | TSL Academy per-event payment flows, international thermal/PVC badge print engine, QR/PIN Check-In Kiosk, RFC 5545 calendar sync, and multi-signatory certificate verification. |
| Bernard Bitian Jabituk | Creative Director and Content Strategist | TSL ESG visual identity system, WCAG AA contrast tokens, original Accra ESG editorial direction, badge/invoice/certificate layouts, and ad slot UX. |
| Abdul Basid Yakubu Kpaachi | Operations and Executive Administration Lead | Authentic content and WebP media migration coordination, client UAT scheduling, 2-hour recorded admin training, and handover documentation. |
| Basiru Habib | Electrical Systems and Field Infrastructure Specialist | Optional on-site summit/workshop thermal badge printer, check-in kiosk hardware, and venue network readiness support if requested. |

### 11.2 Verified SectorFusion Enterprise Institutional Portfolio (`sectorfusionenterprise.com/projects`)

All ten portfolio systems below (eleven published deployments, including both Ghana Highway Authority suites) are published and verified live at `https://www.sectorfusionenterprise.com/projects`:

| # | Platform / Client & Live URL | Verified Technical Scope, Scale and Institutional Relevance |
| :---: | :--- | :--- |
| 1 | **KSJI Financial Secretary Management System (FSMS v4.0)** — St. Monica Adjringanor Commandery No. 1003, Accra (`ksji1003.sectorfusionenterprise.com`, July 2026) | Forensic double-entry fraternal ERP and treasury governance platform across 70 PostgreSQL tables, 49 pages, and 12 officer roles; 3-column Cash/MoMo/Bank cashbook, DB-triggered ring-fenced Welfare Sub-Wallet, Two-Tier Board of Trustees audits (<60s quarterly compilation), GHS 0.00 reconciliation variance across 185+ receipts and 33+ vouchers, and client-side WASM Tesseract.js OCR. Endorsed by Commander Vincent Bonney. |
| 2 | **AxonPass — Neural Certification Mastery & Edge Psychometrics Platform** — SectorFusion Labs, Accra (`axonpass.sectorfusionenterprise.com`, Oct 2026) | Offline-first React 19 + Supabase + Dexie.js IndexedDB PWA across 15 enterprise certification tracks (CISA, CISSP, AWS SAA-C03, NIST CSF 2.0, CISM, CRISC), 75,000 practice questions, 0ms local Edge Cognitive Reasoning Matrix, 4-parameter BKT + IRT 2PL/3PL psychometrics, Pearson VUE-style proctored simulations, 99.98% offline availability, and 94.2% pilot first-time pass rate across 48 candidates. |
| 3 | **SARI FC Digital Platform & Sports Management Ecosystem** — SARI FC, Tamale (`sarifc.netlify.app`, March 2025) | React 18 + Supabase sports governance, fan engagement, and commerce platform spanning 70+ admin sub-systems, hierarchical RBAC with TOTP 2FA, offline-capable PWA, automated matchday QR ticketing (1,000+ simultaneous ticket bookings with zero collisions), 80% faster contract/tribunal turnaround, and 92+ Mobile Lighthouse performance. Endorsed by Godwin A. Apullah, Board Member. |
| 4 | **ARKADIA Commercial Operating System (Arkadia FOS)** — SectorFusion Enterprise, Accra (`arkadiafos.sectorfusionenterprise.com`, March 2025) | Five-pillar financial and civil infrastructure contract operating system on PostgreSQL 16 (70+ tables, strict RLS, <100ms Realtime sync) covering multi-currency double-entry ledger, solvency/wealth analytics, civil contract tracking and B2B invoicing, asset depreciation, 2026 GRA PAYE/SSNIT compliance, 5-tier RBAC, cryptographic backup/restore wizards, and immutable forensic audit logs. |
| 5 | **Yish Materials Website** — Ybur Yeteye, Kumasi (`yishmaterials.netlify.app`, April 2025) | Custom corporate web application engineered with React, Next.js, PostgreSQL, and Supabase. |
| 6 | **Free Mobile View for All Devices — Open-Source Browser Extension** — SectorFusion Enterprise Open-Source Community Release (`github.com/albertasakiso/free-mobile-view`, MIT License, Oct 2026, v4.22.1) | Privacy-first Manifest V3 extension (Chrome, Edge, Brave, Opera, Vivaldi, Arc, Firefox) simulating 82+ smartphones, tablets, foldables, and TVs with zero cloud backend ($0/mo operating cost), OffscreenCanvas lossless PNG/WebP device-framed captures, client-side WebM/MP4/LZW GIF89a recording, WAI-ARIA `inert` compliance, and 52-language localization. |
| 7 | **BlueRock Holdings Website Redesign** — BlueRock Holdings BRH, Greater Accra (`bluerockholdingsbrh.com`, March 2026) | Responsive corporate web platform (React 18, TypeScript, Vite, Supabase RLS, Deno Edge Functions, Puppeteer SSG, JSON-LD) uniting group subsidiaries SLB Consulting, TSL Sustainability, and TAHAT Global. Endorsed by Dr. Shelter Lotsu, Group President. |
| 8 | **TAHAT Global Ltd. — Multi-Sector ISS Platform, B2B Procurement Hub & AI/MCP Server** — TAHAT Global Ltd., Accra (`tahatglobal.netlify.app`, Dec 2026) | Enterprise B2B platform across 6 industrial sectors on React 18 + Vite 5 + Supabase PostgreSQL 17 (47 tables, 192 RLS policies, 26 serverless APIs), 15-SKU Quote Basket, sequential RFQ/Training/Repair portals, Safety Training Academy, 37-route RBAC Admin Console (57 permissions), 35-block visual builder, SMTP/Brevo failover (12 templates), and full AI/MCP/UCP/WebMCP discovery (Desktop Lighthouse 100/100/100/100; Security Grade A+ 98/100). |
| 9 | **SLB Consulting Limited — Corporate Website & Custom CMS Platform** — SLB Consulting Limited, Accra (`slbbconsulting.com`, June 2026) | Full-stack institutional web platform (45+ pages, 18 engineering disciplines, Leaflet GPS portfolio map, 35-block no-code visual builder, 27-module admin console with 40-node RBAC, 10-template SMTP/Brevo email system, Cloudflare WAF, WCAG 2.1 AA). Endorsed by Dr.-Ing. Shelter Lotsu, Ph.D., DBA, Managing Director & Founder. |
| 10a | **GHA Executive Appointment, Secretariat & Visitor Security System (GHABMIS v4.1)** — Ghana Highway Authority, Accra & 16 Regions (`gha-ceo-booking.sectorfusionenterprise.com`, May 2026) | 42-tenant nationwide executive scheduling, secretariat routing, and lobby security platform (72 roles, 34 permissions, TOTP MFA, HMAC-SHA256 GHAHRMIS sync, QR lobby kiosks, physical badge slot accountability, Emergency Evacuation Rosters, 8 `pg_cron` jobs, 158 automated Vitest tests, Ghana Acts 843/1038/535/RTI 989 alignment). Endorsed by Surv. Mallam Issah Ishak, Chief Executive, GHA. |
| 10b | **GHA Enterprise Boardroom Governance & Contactless QR Attendance Suite** — Ghana Highway Authority, Accra & 16 Regions (`gha-boardrooms.netlify.app`, Dec 2026) | Multi-hall boardroom governance and contactless QR attendance suite across 43 PostgreSQL tables, 44 PL/pgSQL RPCs, 42 triggers, and 18 Edge Functions supporting executive preemption, 500+ concurrent atomic QR symposium check-ins, anti-passback room transfers, touchscreen signatures, and civil-service protocol Crystal Reports registers. Endorsed by Ing. Pual Y.A.P. Duah, Deputy Chief Executive (Administration), GHA. |

---

## 12. Phased 6-Week Implementation Schedule and Acceptance Gates

Development executes across six structured one-week phases commencing within 3 business days of signed acceptance and receipt of Milestone 1 deposit.

| Phase | Timeline | Core Engineering Activities and Deliverables | Milestone Gate |
| :--- | :--- | :--- | :--- |
| Phase 1: Discovery, Schema, Storage and Design System | Week 1 (Days 1–5) | Kickoff, TSL ESG WCAG AA design tokens, 41-table Supabase PostgreSQL deployment (`001`–`011`), `tsl-media` WebP storage bucket + 4 Storage RLS policies, 8-role/25-permission RBAC triggers, Paystack KYC & Ghana SMS Sender ID checklists. | Approved UI system, live DB and Storage baseline. |
| Phase 2: Public Platform, Real-Time CMS, Partners, WebP Pipeline and Ad Engine | Week 2 (Days 6–10) | Zero-hardcoding 21-route public website (`38` CMS sections), 11 Realtime CMS tables including live Partners & Sponsors, zero public Admin chrome links, 5-placement Ad Engine, live WebP Admin uploaders (single + batch Gallery), and Media Reference Dependency Guard. | Staging preview of public frontend, WebP pipeline and live CMS. |
| Phase 3: Academy Commerce, Premium Invoices, International Badges, Kiosk and Certificates | Week 3 (Days 11–15) | Individual/group/walk-in booking (early-bird + 3+ 10% group discounts), per-event payment modes, institutional A4 Invoices (`INV-TSL-YYYY-NNNN`), RFC 5545 `/calendar.ics` & `.ics` attachments, 8-standard physical/thermal badge print engine, QR + 6-digit PIN Check-In Kiosk, and unlimited multi-signatory custom certificates verifiable at `/verify/:code`. | End-to-end event lifecycle staging build. |
| Phase 4: Custom Templates, Anti-Abuse, Interactive RBAC, Backup/Restore and Compliance | Week 4 (Days 16–20) | Custom Email & SMS Template Studio (`8` seeded templates), outbound email anti-abuse architecture (disabled unverified replies, dual-mode Turnstile/SVG CAPTCHA across 7 forms, Postgres rate limits, fail-closed Master Kill Switch, daily cap), Paystack/Brevo/SMS adapters, Interactive Role Editor/Matrix, 29-table SHA-256 Backup & Restore Console, Act 843 cookie/RFC 8058 opt-out ledger, `<AccessibilityPanel>`, and Maintenance Mode. | Milestone 2: Full-Stack Staging UAT Readiness. |
| Phase 5: Observability, DB/Storage Monitoring, Dynamic SEO, AI Discovery and QA | Week 5 (Days 21–25) | Unified `/admin/analytics` console (live Supabase DB & `tsl-media` Storage metrics, SEO audit, Core Web Vitals, SEO/AI Discovery & 7-stage CTA Funnels), dynamic `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, 9-tool `/api/mcp`, UCP catalog, Edge Renderer, WebMCP, hybrid search, and multi-viewport WCAG 2.2 AA QA. | Signed UAT checklist and verified QA report (`54/54` DB, `68/68` API). |
| Phase 6: Content Migration, DNS Cutover and Training | Week 6 (Days 26–30) | Complete 56-asset WebP media and authentic content seeding, `tslsustainability.com` SPF/DKIM/DMARC authentication cutover, live production verification, 2-hour recorded admin training, and complete technical handover documentation. | Milestone 3: Live Production Launch and Handover. |

---

## 13. Financial Proposal, Payment Milestones and Annual Maintenance SLA

### 13.1 Itemized Development Investment Breakdown

Binding contract currency is **Ghana Cedis (GHS)**. Indicative USD equivalents are shown solely for executive planning at `GHS 15.00 = USD 1.00`; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.

| # | Engineering Workstream | Included Deliverables | Amount (GHS) | Indicative Ref. (USD) |
| :---: | :--- | :--- | ---: | ---: |
| 1 | Forensic Audit, Regulatory Architecture and Design System | Live-site and external-form remediation plan, ICAG IFRS S1/S2 ESG Hub IA, WCAG 2.2 AA tokens, original Accra ESG editorial direction, and print stylesheets. | 4,200.00 | 280.00 |
| 2 | Public Platform, Real-Time CMS, Partners & Sponsors, WebP Pipeline and Ad Engine | Zero-hardcoding 21-route public site (`38` CMS sections), 11 Realtime tables including live Partners & Sponsors (`/admin/partners`), zero public Admin chrome links, `tsl-media` WebP bucket (`56` WebP assets, `12.24 MB`), live browser WebP uploaders, Media Reference Guard, 24 crawlable careers, galleries, and 5-placement Ad Engine. | 7,350.00 | 490.00 |
| 3 | TSL Academy Commerce, Premium Invoices, International Badges, Kiosk and Multi-Signatory Certificates | Individual/group/walk-in checkout, early-bird & 3+ 10% group discounts, per-event payment modes, A4 Premium Invoices (`INV-TSL-YYYY-NNNN` + email/print), RFC 5545 `/calendar.ics` & `.ics` attachments, 8-standard thermal/PVC/A4 crop-mark badge printing, QR + 6-digit PIN Check-In Kiosk, and unlimited multi-signatory custom certificates with Digital/Manual Wet-Ink signing and `/verify/:code`. | 8,387.50 | 559.16 |
| 4 | Custom Email/SMS Templates, Outbound Email Anti-Abuse, Modular Providers, CRM and DNS Auth | Custom Email & SMS Template Studio (`8` seeded templates, merge tags, GSM-7 segment math), fail-closed outbound email anti-abuse architecture (disabled unverified replies, dual-mode Turnstile/SVG CAPTCHA on 7 forms, Postgres rate limits, Master Kill Switch, daily cap, audit logs), RFC 8058 opt-out, 5 payment adapters, 4 SMS gateways, 3 email providers, CRM, and `tslsustainability.com` SPF/DKIM/DMARC cutover. | 6,100.00 | 406.67 |
| 5 | Enterprise Admin Console (19 Modules), 41-Table DB, Interactive RBAC, Backup/Restore and Compliance | 41-table PostgreSQL 17.12 schema (100% RLS, `141` policies, `172` indexes), 8-role/25-permission Interactive Role Editor, Batch Assignment, Permission Matrix & last-super-admin triggers, official TSL Admin logo + decoupled sidebar scroll, 29-table SHA-256 Backup & Restore Console, Act 843 cookie/opt-out ledger, `<AccessibilityPanel>`, universal `<ConfirmDialog>`, and Maintenance Mode. | 5,350.00 | 356.67 |
| 6 | Supabase DB & Storage Monitoring, Dynamic SEO, MCP, Core Web Vitals and CTA/SEO Funnels | Live `/admin/analytics` console (Postgres 17.12 & `tsl-media` Storage metrics, live SEO completeness, real p50/p75 Core Web Vitals, 6-source SEO/AI Discovery Funnel & 7-stage CTA-to-Attendance Funnel), dynamic `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, 9-tool `/api/mcp`, UCP catalog, Edge Renderer, WebMCP, and hybrid search. | 3,200.00 | 213.33 |
| 7 | QA, Content Migration, Production Cutover and Training | Cross-browser/mobile WCAG 2.2 AA & Lighthouse verification, automated DB (`54/54`) and API (`68/68`) verification, authentic content/media seeding, production launch, 2-hour recorded admin training, and full handover documentation. | 2,500.00 | 166.67 |
| | **TOTAL DEVELOPMENT INVESTMENT** | **Complete Turnkey Platform Redevelopment (`SFE-TSL-2026-001`)** | **37,087.50** | **2,472.50** |

### 13.2 Milestone Payment Schedule

| Milestone | Allocation | Amount (GHS) | Payment Trigger and Commercial Terms |
| :--- | :---: | ---: | :--- |
| Milestone 1 — Commencement Deposit | 44.2% | 16,387.50 | Due upon signed proposal acceptance to initiate Phase 1 engineering. |
| Milestone 2 — Staging and UAT Readiness | 27.9% | 10,350.00 | Due upon Staging Platform delivery covering Real-Time CMS, Academy invoicing & payment modes, International Badge & Certificate Designers, Custom Templates, Anti-Abuse controls, Backup/Restore, and Admin Console. |
| Milestone 3 — Production Cutover and Handover | 27.9% | 10,350.00 | Coterminous with live production launch on `tslsustainability.com`, DNS email authentication cutover, 2-hour recorded training, and handover documentation. |
| **TOTAL CONTRACT INVESTMENT** | **100%** | **37,087.50** | **Payable via Bank Transfer or Corporate Mobile Money (MTN / Telecel).** |

### 13.3 Optional Annual Maintenance and Support SLA (Post-Warranty)

Every deployment includes a 30-calendar-day post-launch engineering warranty at no additional cost. Following the warranty period, SectorFusion Enterprise offers one unified annual maintenance and support plan:

| Service Plan | Annual Fee (GHS) | Included Support, Security, Observability and Operational Coverage |
| :--- | ---: | :--- |
| **Annual Maintenance and Support SLA** | **4,800.00 / year** | Up to 25 routine CMS, event, template, or media updates per month; 2-business-day standard defect resolution SLA and same-day critical response during flagship TSL workshops and summits; monthly dependency, security, and Supabase PostgreSQL RLS/index health maintenance; Cloudflare, SSL, SPF/DKIM/DMARC, and outbound email anti-abuse monitoring; quarterly Backup & Restore integrity verification and Supabase DB & Storage capacity review; payment, SMS, and email gateway API version maintenance; quarterly SEO, Core Web Vitals, Search Console, and AI-discoverability (MCP/LLMs) audit; up to 2 minor badge, invoice, or certificate template enhancements per year; 24-hour priority email/WhatsApp support; and bi-annual executive review call. |

---

## 14. Explicit Out-of-Scope and Client-Supplied Responsibilities

All third-party accounts, regulatory merchant registrations, usage fees, and physical event consumables listed below remain client-owned and excluded from SectorFusion Enterprise's development fee:

| Out-of-Scope Category | Client Responsibility and Scope Boundary | Indicative External Cost Reference |
| :--- | :--- | :--- |
| Domain and DNS Ownership | Continued renewal of `tslsustainability.com` (Name.com) and timely DNS access for SPF/DKIM/DMARC and hosting cutover. | Existing client asset (`~GHS 200–350/yr`). |
| Domain Email / SMTP | Dedicated `@tslsustainability.com` corporate mailboxes (`info@`, `u.abiba@`, `dmarc@`) and hosted mailbox SMTP credentials. | Existing client hosted mail plan. |
| Payment Gateways and Fees | Merchant onboarding, Bank of Ghana KYC, corporate bank settlement accounts, per-transaction commissions, and payout/FX charges across Paystack, Hubtel, Flutterwave, or Stripe. | Paystack 1.95%/txn; Hubtel ~1.95%; Flutterwave 1.85%–4.8%; Bank Transfer 0%. |
| SMS Credits and Sender ID | Prepaid SMS credit top-ups and Ghana carrier alphanumeric Sender ID whitelisting (MTN/Telecel/AT, 3–14 business days). | Arkesel ~GHS 0.0219–0.031/SMS; Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS. |
| Transactional Email and Optional Turnstile Plans | Direct Brevo or Resend subscriptions when sending volumes exceed free tiers; optional Cloudflare account if TSL activates Turnstile site/secret keys (built-in server cryptographic SVG CAPTCHA incurs GHS 0 external cost). | Brevo Free (300/day) to ~$9–$18+/mo; Resend Free (3,000/mo) to $20+/mo; Turnstile Free tier available. |
| Cloud Hosting Upgrades | Client-owned Vercel/Netlify, Cloudflare, Supabase, Sentry, and Better Uptime Pro upgrades if traffic, Storage, or backups exceed starter tiers. | Free tiers at launch; optional `$20–$25/mo` per service as usage scales. |
| Physical Badge Hardware | Direct-to-card PVC printers (Evolis/Zebra), thermal badge/label printers (Brother/Zebra/Star), PVC/thermal/cardstock blanks, lanyard clips, venue check-in tablets, and conference hall Wi-Fi. | Procured directly by TSL event operations. |
| Commercial Media and Legal Review | On-site event photography/videography, paid stock licenses, original editorial authoring beyond site migration, and independent legal counsel review of Act 843 Privacy/Cookie/Terms templates. | Client-supplied assets and legal counsel. |
| Phase 2 / Future Expansions | Native iOS/Android mobile apps, external ERP/accounting synchronization, or separate platforms for sister BlueRock Holdings subsidiaries. | Available under separate Change Request or Phase 2 proposal. |

---

## 15. Assumptions, Commercial Terms, Intellectual Property and Proposal Acceptance

### 15.1 Operational Assumptions

1. TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and verified partner logos), approved leadership biographies, transparent signatory signatures (where digital certificate signing is desired), and active cohort calendars within 5 business days of kickoff.
2. Client supplies `@tslsustainability.com` SMTP credentials and sandbox/live gateway API keys (plus optional Cloudflare Turnstile keys if desired) by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.
3. Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.
4. Phase 1 content is published in English; database schema and frontend structures remain clean for future localization if required.

### 15.2 Contractual Terms and Governance

| Contractual Clause | Binding Provision |
| :--- | :--- |
| Intellectual Property | Upon receipt of Milestone 3 final payment, 100% of custom source code, PostgreSQL schemas, migration scripts, design tokens, invoice/badge/certificate/notification templates, and technical documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing. |
| Confidentiality | SectorFusion Enterprise treats all attendee rosters, financial transactions, invoice records, provider credentials, anti-abuse logs, backup snapshots, and unpublished regulatory advisory materials as strictly confidential. |
| Post-Launch Warranty and Change Control | SectorFusion Enterprise provides a 30-calendar-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to implementation. Milestone payments are non-refundable once the corresponding engineering phase is delivered. |
| Governing Law and Dispute Resolution | This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through good-faith executive negotiation and thereafter by arbitration under the rules of the Ghana Arbitration Centre. |

### 15.3 Formal Proposal Acceptance

By signing below, both parties confirm agreement to the technical requirements (`SFE-TSL-2026-001-TRD`), scope of work, 6-week timeline, out-of-scope boundaries, and total development investment of **GHS 37,087.50** specified in this proposal (`SFE-TSL-2026-001`).

| Signatory Field | SectorFusion Enterprise | TSL Sustainability Ltd |
| :--- | :--- | :--- |
| Authorized Representative | APILIGU ASAKISO | DR.-ING. SHELTER LOTSU |
| Title | Chief Executive Officer | Founder and Chief Executive Officer |
| Registration / Domain | `REG: BN555610525` / `GRA TIN: P0062456873` | `tslsustainability.com` (Accra, Ghana) |
| Signature | _______________________________________ | _______________________________________ |
| Date | 13 December 2026 | _______________________________________ |

*Validity Notice: This proposal remains valid for 30 calendar days from 12 December 2026 (through 11 January 2027). Work commences within 3 business days of signed acceptance and Milestone 1 Commencement Deposit receipt.*

*SectorFusion Enterprise — Adjringanor, East Legon, Accra, Ghana | +233 246 904 618 | info@sectorfusionenterprise.com | https://www.sectorfusionenterprise.com*

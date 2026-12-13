# Technical and Financial Proposal — TSL Sustainability and TSL Academy Platform Redevelopment

| Field | Detail |
| :--- | :--- |
| Document Reference | `SFE-TSL-2026-001` |
| Version | `2.0 — Production-Delivered Technical and Financial Proposal` |
| Companion Technical Baseline | `SFE-TSL-2026-001-TRD` (Website Audit and Technical Requirements Document) |
| Issue and Revision Dates | `12 December 2026` (Original Issue) / `13 December 2026` (Production-Delivered Specification Update) |
| Proposal Validity | Valid for 30 Calendar Days from Original Issue (through `11 January 2027`) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| Prepared By | SectorFusion Enterprise (`REG: BN555610525` / `GRA TIN: P0062456873`) — Apiligu Asakiso, Chief Executive Officer |
| Proposed Development Investment | **GHS 34,500.00** *(Indicative Reference: USD 2,300.00 at GHS 15.00/USD planning basis; binding contract currency is GHS)* |
| Milestone Payment Schedule | 40% Commencement (`GHS 13,800.00`) / 30% Staging UAT (`GHS 10,350.00`) / 30% Production Handover (`GHS 10,350.00`) |
| Delivery Timeline | 6 Weeks (Phased Execution from Commencement Sign-Off) |
| Optional Annual Maintenance | Standard: `GHS 2,400.00/yr`; Professional: `GHS 4,800.00/yr`; Enterprise: `GHS 8,400.00/yr` |
| Classification | Confidential — For Client Executive Review and Sign-Off Only |

---

## 1. Executive Summary and Strategic Mandate

SectorFusion Enterprise submits this formal Technical and Financial Proposal for the end-to-end redevelopment and production delivery of the digital platform for **TSL Sustainability Ltd** and its executive capacity-building division, **TSL Academy** (`https://tslsustainability.com`). Building on our established group engineering continuity across BlueRock Holdings BRH (`SFE-BRH-2026-001`), SLB Consulting Limited (`SFE-SLB-2026-002-R5`), and TAHAT Global Ltd (`SFE-THT-2026-001-R2`), this platform replaces TSL Sustainability's legacy PHP template and fragmented third-party event workflow with a single, self-managed institutional platform engineered specifically for ESG advisory and executive education in Ghana.

Direct forensic inspection of `tslsustainability.com`, `preregistration.online/1128`, live December 2026 email campaigns, and authoritative Name.com DNS records confirmed severe operational failures: every page exposes unmodified Renovix placeholder contacts (`info@renovix.biz`, `+14888444999`) and declares `<html lang="zxx">`; all 8 service links and `/payment` return HTTP 404; `/events` exceeds 36 seconds load time; `/esg` contains no body copy; `/register` displays a `via.placeholder.com` banner and colliding expired events; external workshop bookings lack online payment, valid Ghana phone/email checks, and group discounts; and campaign emails fall back to `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`.

The delivered enterprise platform resolves every documented defect and consolidates six integrated institutional capabilities under one Supabase PostgreSQL 17 and serverless TypeScript architecture:

| Platform Pillar | Delivered Institutional Capabilities |
| :--- | :--- |
| 1. 100% Real-Time CMS Website, Public Security Hygiene and WebP Media Pipeline | Zero hardcoded public copy across Home, About and Leadership, 9 Advisory Services, ESG Knowledge Hub, TSL Academy, Events, Image Galleries, Insights, 24 crawlable Career Openings, Certificate Verification, Legal/Accessibility routes, and Contact/RFP intake. Ten CMS tables synchronize live via Supabase Realtime. Public chrome carries zero visible Admin Portal links (staff access `/admin` directly by URL). All 56 platform images (49 migrated assets, branded 1200x630 OpenGraph card, and 6 bespoke realistic Accra ESG editorial photographs) reside in the `tsl-media` Supabase Storage bucket as WebP, paired with live browser-side WebP conversion across all Admin single-image and multi-photo Gallery uploaders. |
| 2. TSL Academy Commerce, Per-Event Payment Modes, QR Operations and Calendar Sync | Adapts our TAHAT Global conversion model into a five-placement Advertising and Campaign Engine wired to atomic individual, corporate group, and walk-in registration (automatic early-bird and 3+ delegate 10% group discounts), per-event configurable payment modes (Online + Proforma Invoice, Invoice-Only, and Complimentary/Free), Paystack/Hubtel/Flutterwave/Stripe and Bank Transfer checkout, RFC 5545 `/calendar.ics` feed and `.ics` email attachments, QR tickets, physical lanyard badge print sheets, camera QR check-in with undo history, verifiable PDF certificates (`/verify/:code`), and opt-in participant CRM broadcasts. |
| 3. Outbound Email Anti-Abuse and Provider Protection Architecture | Explicitly neutralizes SMTP, Private Email, and Brevo provider suspension risks caused by bot form-bombing. Disables all automated outgoing replies to unverified external form submitters by default (`disable_unverified_external_replies = true`, firing external confirmations strictly after verified online payment or authenticated staff action), enforces mandatory dual-mode CAPTCHA across all 7 public forms (automatic Cloudflare Turnstile with server-issued single-use cryptographic SVG arithmetic fallback), honeypots, minimum fill-timing checks, persistent PostgreSQL rate limiting, a fail-closed outbound mail guard, an Admin Master Outbound Email On/Off Kill Switch, a daily send cap, and a full security audit log. |
| 4. Enterprise Admin Console and Interactive 8-Role RBAC | Direct-URL 13-module administrative console enforcing 8 database-backed RBAC roles (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`) and 25 granular permissions. Features an Interactive Role Editor, Batch User Assignment, live toggleable Permission Matrix with permanent `super_admin` and last-super-admin database guards, self-service Forgot/Reset/Accept-Invite/Change Password flows, standardized paginated data tables with bulk actions, structured Navigation/Footer editors, universal accessible `<ConfirmDialog>` delete confirmations, and Maintenance Mode. |
| 5. Dynamic Admin-Driven SEO, AI Discovery, Social OG and Staff Directory | Live database-backed `/robots.txt` (`api/robots.ts` with Admin AI-bot and disallow controls), `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP Remote MCP server (`/api/mcp` including `list_leadership_and_staff`), A2A Agent Card, UCP commerce catalog, Edge Bot/Social Crawler/Markdown Renderer (`/api/render`) emitting `Person` JSON-LD on `/about` and item-specific `og:image` tags falling back to `brand/tsl-og-default.webp`, browser WebMCP, and PostgreSQL hybrid FTS + `pg_trgm` search. |
| 6. Ghana Act 843 Data Protection and WCAG 2.2 AA Governance | Persistent Act 843 cookie consent ledger (`cookie_consents` + `/admin/compliance`), dedicated `/privacy`, `/cookies`, `/terms`, and `/accessibility` pages, floating WCAG 2.2 AA `<AccessibilityPanel>` display controls, public accessibility reporting and Admin triage inbox (`accessibility_feedback`), and verified colour contrast across desktop and mobile breakpoints. |

| Architectural Layer | Production Technology and Commercial Baseline |
| :--- | :--- |
| Frontend and Accessibility | React 19; TypeScript 5.9 (Strict); Vite 6; Tailwind CSS v4; WCAG 2.1/2.2 AA; Browser WebP Conversion |
| Database, Storage and Real-Time | Supabase PostgreSQL 17 (34 Public Tables, 100% RLS Coverage, Zero Unindexed Foreign Keys, 3 `security_invoker` Views, 10 Realtime Tables, `tsl-media` Storage Bucket) |
| Serverless Security and AI Layer | TypeScript Serverless APIs (Fail-Closed Email Anti-Abuse, Dual-Mode CAPTCHA, Payments, Brevo API/SMTP Relay, RFC 5545 `.ics`, Dynamic `/robots.txt`, Sitemap, LLMs, 9-Tool MCP, UCP, Edge OG/Markdown Renderer) |
| Commercial Baseline | GHS 34,500.00; 6-Week Phased Schedule; 40% / 30% / 30% Milestones; 30-Day Post-Launch Engineering Warranty |

---

## 2. Ghana Industry and Regulatory Context

Under the Companies Act, 2019 (Act 992) and the Institute of Chartered Accountants, Ghana Act, 2020 (Act 1058), **ICAG** formally approved Ghana's phased adoption roadmap for the International Sustainability Standards Board (ISSB) standards—**IFRS S1** (*General Requirements for Disclosure of Sustainability-related Financial Information*) and **IFRS S2** (*Climate-related Disclosures*). Both standards structure corporate disclosures across Governance, Strategy, Risk Management, and Metrics and Targets.

| ICAG Adoption Phase | Mandatory Effective Date | Covered Entities in Ghana | Statutory Reporting and Assurance Rules |
| :--- | :--- | :--- | :--- |
| Phase 1: Voluntary Adoption | 1 January 2024 – 2026 | Early-adopting companies and regulated financial institutions | Voluntary adoption aligned with ISSB effective dates and Bank of Ghana climate-risk directives. |
| Phase 2 (Group 1): Significant Public Interest Entities (SPIEs) | 1 January 2027 | GSE-listed firms, regulated banks, insurers, corporate trustees, pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement, automobile manufacturing, non-renewable power | Mandatory inclusion in the Annual Report positioned after the Directors' Report and before the Independent Auditor's Report, signed by two directors and the Chief Sustainability Officer (or designated executive). |
| Phase 2/3 (Group 2): Other Mandatory Adopters (OMAs) | 1 January 2028 | Remaining companies incorporated under Act 992 outside statutory exemptions | Full mandatory adoption across private-sector corporate preparers using IFRS S1/S2 transition reliefs where applicable. |
| GHG Accounting and Independent Assurance (ISSA 5000) | Voluntary Year 1; Mandatory Year 2 onward | All adopting entities under ICAG guidelines | GHG Protocol Scope 1 (direct) and Scope 2 (purchased electricity/energy) inventories required under IFRS S2; external assurance under ISSA 5000 progresses from limited to reasonable assurance via ICAG-licensed practitioners. |

As an **ISSB Training Partner** convening regional decision-makers through the *Africa Global ESG and Sustainability Reporting Summit* and executing intensive preparer cohorts (including the 16–17 December 2026 *IFRS S1 and S2 Sustainability Reporting for Preparers* workshop priced at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ participants), TSL Sustainability requires institutional digital infrastructure capable of converting statutory demand directly into enrolled cohorts and advisory mandates without external vendor friction.

---

## 3. Forensic Audit of Existing Platform, Registration and DNS Posture

Full line-by-line technical evidence is documented in the companion TRD (`SFE-TSL-2026-001-TRD`). The table below contrasts every verified live defect recorded on 12 December 2026 against the production-delivered architecture.

| Audit Dimension | Verified Legacy State (12 December 2026) | Delivered Production Platform (`SFE-TSL-2026-001`) |
| :--- | :--- | :--- |
| Core Technology and Caching | Apache/PHP CodeIgniter on unmodified Renovix HTML template; `Cache-Control: no-store` breaks browser bfcache; unused DataTables, pdfmake, and JSZip bundles loaded. | React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, Supabase PostgreSQL 17, and edge serverless APIs with immutable asset caching and route code splitting. |
| SEO, Language and AI Discovery | `<html lang="zxx">`, duplicate `<title>TSL - Welcome</title>`, empty meta descriptions, HTTP 404 on `/robots.txt`, `/sitemap.xml`, `/llms.txt`; Lighthouse Desktop SEO 60/100. | `<html lang="en">`, unique per-route metadata, dynamic database-backed `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool MCP, UCP catalog, and Edge Renderer with item-specific `og:image`. |
| Brand Integrity, Chrome and Navigation | Top header exposes `mailto:info@renovix.biz` and `tel:+14888444999`; `/home` contains typo `info@tslsustainability.co`; relative URLs 404 on `/blog/*`; malformed footer hides 5 links. | Single-source `site_settings` syncing verified Accra contacts globally; structured CMS navigation/footer editors; non-overlapping search across `1024px`–`1536px`; zero visible Admin links on public chrome. |
| Services and ESG Content | 8 of 8 `/services` cards link to missing `.html` files (HTTP 404); `/esg` has zero body content below the hero. | 9 complete advisory detail pages (`/services/:slug`) with bespoke Storage WebP imagery and an authoritative `/esg` Knowledge Hub covering ICAG 2027/2028 rules, Scope 1/2 GHG, and ISSA 5000. |
| Events Performance, Media and Checkout | `/events` exceeded 36 seconds load time loading 43+ unoptimized JPGs including a 21.7MP poster; `/payment` returns HTTP 404; `/register` displays `via.placeholder.com/1500x500` and expired 2025/2026 events. | Sub-2.5s LCP events hub backed by `tsl-media` WebP storage, per-event configurable payment modes (Online + Invoice, Invoice-Only, Free), early-bird and 3+ 10% group pricing, and RFC 5545 `.ics` calendar sync. |
| TSL Academy and External Form | `/academy` omits ISSB Training Partner status and has no catalogue; external `preregistration.online/1128` traps copy in one JPEG, breaks Ghana phone entry (`type="number"`), disables email checks (`noValidate`), clips submit button, and has no checkout. | Native TSL Academy portal across In-Person, Virtual, and Hybrid programmes, CAPTCHA-protected booking, QR tickets, physical lanyard badge print sheets, camera QR check-in with undo logs, and `/verify/:code` certificates. |
| Email Auth, SMS and Anti-Abuse Risk | Campaign emails sent from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`; `tslsustainability.com` SPF and DKIM omit Brevo/Resend; DMARC `p=none` lacks `rua`; open forms risk provider suspension from bot abuse. | Authenticated `@tslsustainability.com` delivery via Brevo REST/SMTP relay, Resend, or Custom SMTP with SPF/DKIM/DMARC remediation, Ghana SMS gateways, disabled unverified external form replies, dual-mode CAPTCHA, rate limits, and Admin Master Kill Switch. |
| Careers, Contrast and Accessibility | 24 roles hidden inside a JS `<select>` (uncrawlable); JS console errors on `/blog`, `/careers`, `/request`; Lighthouse Accessibility 88/100; `#FF6D00` (2.82:1) and black-on-teal (3.0:1) fail WCAG AA. | All 24 Accra Hybrid roles indexed with `JobPosting` JSON-LD; zero console errors; WCAG 2.2 AA contrast tokens (>=4.5:1); floating `<AccessibilityPanel>`, Act 843 cookie consent ledger, and accessibility feedback inbox. |

---

## 4. Target Architecture, Real-Time CMS, Public Security Hygiene and WebP Media Pipeline

### 4.1 100% Real-Time CMS Public Website and Security Separation

Every public page reads directly from Supabase PostgreSQL (`site_settings`, `cms_sections`, and domain tables) with zero hardcoded marketing copy. Ten public CMS tables subscribe to Supabase Realtime so updates saved in `/admin` propagate live to connected browser sessions without redeployment or page reload.

To maintain strict administrative separation, public website chrome (`Navbar`, `Footer`, `NotFoundPage`, `MaintenanceGate`, and mobile drawers) displays zero visible "Admin Portal" links or `/admin` anchors. Authorized TSL staff navigate directly to `/admin`.

| Public Route Group | Dynamic Content Scope and Authentic TSL Coverage |
| :--- | :--- |
| Home (`/`) | CMS hero, five-placement interactive ad engine, flagship December 2026 IFRS S1/S2 workshop spotlight, TSL Academy overview, 9 advisory services showcase, summit highlights, latest insights, and CAPTCHA-guarded newsletter sign-up. |
| About and Leadership (`/about`) | Firm profile, BlueRock Holdings group context, verified 4-member leadership team (Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, Mr. MacDonald Bubuama) projected dynamically into `Person` JSON-LD and AI discovery feeds, institutional partners, and sponsors. |
| Advisory Services (`/services`, `/:slug`) | 9 complete service pages: ESG Strategy Crafting, IFRS S1 & S2 Reporting, Scope 1 & 2 GHG Accounting, Limited Assurance & ISSA 5000 Readiness, Stakeholder Governance, Supply Chain Sustainability, ESG Metrics, Green Finance Counsel, and Corporate Training. |
| ESG Knowledge Hub (`/esg`) | Environmental, Social, and Governance pillar guides, ICAG Ghana 2027/2028 mandatory compliance matrix, Scope 1/2 GHG boundaries, and ISSA 5000 limited assurance checklists. |
| TSL Academy (`/academy`, `/:slug`) | Prominent ISSB Training Partner positioning across 6 structured In-Person, Virtual, and Hybrid courses with curricula, learning outcomes, faculty metadata, technical memos, and CAPTCHA-guarded programme inquiries. |
| Events and Galleries (`/events`, `/gallery`) | WebP lazy-loaded directory for upcoming workshops and completed flagships, per-event payment indicators, RFC 5545 `<CalendarSyncMenu>`, and tagged photo albums with native `<dialog>` lightbox. |
| Insights, Careers, Verify and Governance | Editorial memos and summit media (YouTube `95aEOvN9smM`), all 24 authentic Accra Hybrid openings with `JobPosting` JSON-LD, CAPTCHA-guarded `/contact` desk, QR/manual `/verify/:code` portal, and statutory `/privacy`, `/cookies`, `/terms`, and `/accessibility` routes. |

### 4.2 Supabase Storage WebP Media Pipeline and Live Client-Side Conversion

Migration `006_storage_buckets.sql` establishes a dedicated public Supabase Storage bucket (`tsl-media`, 15 MB per-file limit, strict MIME allowlist) governed by four explicit Row-Level Security policies on `storage.objects`: public read (`SELECT`) and authenticated staff-only write (`INSERT`, `UPDATE` for upserts, and `DELETE`).

All 49 legacy external images previously hotlinked from `tslsustainability.com` and `eventregistration.online`, the generated 1200x630 branded social OpenGraph card (`brand/tsl-og-default.webp`), and 6 bespoke realistic Accra ESG editorial photographs (covering Scope 1 & 2 GHG industrial accounting, ISSA 5000 boardroom assurance, Accra green finance, supply chain ESG assessment, IFRS virtual clinics, and the ICAG 2027/2028 roadmap briefing)—56 verified `image/webp` assets in total—are served cleanly from `tsl-media` with zero remaining external legacy image hotlinks anywhere in PostgreSQL or source code.

For ongoing editorial updates, every image field in the Admin Console embeds `<AdminImageUploader>` (powered by `src/lib/mediaUpload.ts`), converting uploaded JPEG, PNG, AVIF, and GIF files into aspect-preserved WebP inside the browser before uploading to `tsl-media` and displaying byte-reduction telemetry. Gallery administration additionally provides `<AdminMultiImageUploader>` for concurrent multi-photo batch WebP ingestion directly into `gallery_media` with audit logging.

---

## 5. End-to-End TSL Academy, Per-Event Payment Modes, QR Operations and Calendar Sync

Extending our TAHAT Global conversion architecture (`SFE-THT-2026-001-R2`), the platform manages the complete executive training and summit lifecycle from promotional launch through verifiable credentials:

| Lifecycle Stage | Operational Modules and Engineering Controls |
| :--- | :--- |
| 1. Interactive Real-Time Advertising and Campaign Engine (`ad_campaigns`) | Supports urgent 8–9 day workshop campaigns across five non-intrusive placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with four themes (`emerald`, `gold`, `slate`, `urgent`), countdown timers, page targeting, active windows, direct registration or CAPTCHA-guarded callback CTAs, and impression/click analytics via `track_ad_event`. |
| 2. Dynamic Individual, Corporate Group and Walk-In Registration (`create_event_registration`) | Row-locked PostgreSQL booking enforces seat capacity, accessible Ghanaian telephone (`+233`) and email validation, single or multi-delegate corporate rosters, automatic early-bird rates (`GHS 5,000` vs. `GHS 7,500` regular) and 3+ delegate 10% group discounts (`GHS 4,500` each), and unique attendee QR tokens. Event coordinators can also enter walk-in or telephone delegates directly inside `/admin/events?tab=registrations`. |
| 3. Per-Event Configurable Registration and Payment Modes | Migration `007_anti_abuse_and_event_payments.sql` adds per-event controls (`require_payment`, `online_payment_enabled`, `allowed_payment_providers`, `payment_instructions`) managed inside `EventsOperationsManager` (with payment-mode badges and filtering) and enforced across `create_event_registration`, `api/payments.ts`, `EventDetailPage`, and `EventRegistrationModal`. |
| 4. Multi-Provider Checkout and Proforma Reconciliation (`api/payments.ts`) | Routes online checkout through allowed active gateways (Paystack sandbox/live, Hubtel, Flutterwave, or Stripe) with mandatory server-side webhook verification, alongside Bank Transfer / Corporate Proforma Invoice reconciliation by Finance Officers. |
| 5. RFC 5545 Calendar Sync and Verified `.ics` Email Attachments (`api/calendar.ts`, `api/_lib/ics.ts`) | Publishes a live subscribable `/calendar.ics` feed (`Africa/Accra` timezone) and single-event/registration `.ics` downloads via `<CalendarSyncMenu>` (Google Calendar, Outlook, Apple Calendar), while verified confirmation and calendar-invite emails automatically attach RFC 5545 `.ics` files. |
| 6. Physical Badges, Camera QR Check-In with Undo History, Certificates and CRM | Configurable `90mm x 125mm` badge print sheets (`badge_templates` with default-delete protection), browser-camera QR scanning (`html5-qrcode`) into `attendance_logs` with a searchable Attendance Logs History table and `<ConfirmDialog>` undo capability, configurable A4 PDF certificate templates (`certificate_templates`, `issued_certificates`), public QR/manual verification at `/verify/:code`, and former-participant opt-in CRM broadcasts (`contacts`, `marketing_campaigns`, `campaign_deliveries`). |

### 5.1 Per-Event Payment Configuration Matrix

| Configured Event Mode | Event Database Flags | Public Checkout and Backend Enforcement |
| :--- | :--- | :--- |
| Online Payment and Proforma Invoice | `require_payment = true`, `online_payment_enabled = true` | Displays active online gateways (filtered to `allowed_payment_providers` if set) alongside Bank Transfer / Proforma Invoice and custom `payment_instructions`. Cryptographically verified online payment triggers receipt and `.ics` email dispatch. |
| Invoice / Bank Transfer Only | `require_payment = true`, `online_payment_enabled = false` | Hides online checkout gateways in the registration modal and coerces `payment_provider = 'bank_transfer'` server-side; displays custom corporate invoicing instructions for Finance Officer verification. |
| Complimentary / Free Registration | `require_payment = false` | Switches registration into a streamlined 2-step flow (Details + CAPTCHA directly to Confirmed QR Pass, Badge code, and Calendar Sync), skipping checkout and recording `total_amount = 0`, `payment_status = 'waived'`, `status = 'confirmed'`, and `payment_provider = 'free_registration'`. |

---

## 6. Outbound Email Anti-Abuse and Provider Protection Architecture

Websites that automatically dispatch email replies to unverified addresses submitted on public forms are routinely targeted by botnets performing form-bombing and backscatter attacks. Because unsolicited replies generate rapid bounce spikes and spam complaints against third-party mailboxes, email providers (hosted SMTP, Private Email, and Brevo) suspend offending domains or accounts—disrupting legitimate business mail across `@tslsustainability.com`.

SectorFusion Enterprise engineered a dedicated multi-layer protection architecture (`007_anti_abuse_and_event_payments.sql`, `api/_lib/antiAbuse.ts`, `api/captcha.ts`, `api/public-submit.ts`, `api/notifications.ts`, and `PublicFormGuard.tsx`) to eliminate this risk:

| Protection Layer | Engineered Control and Runtime Guarantee |
| :--- | :--- |
| Disabled Unverified External Auto-Replies | `email_anti_abuse_settings.disable_unverified_external_replies` defaults to `true`. All 7 public forms (Contact/RFP, Academy Inquiry, Ad Callback, Career Application, Newsletter, Accessibility Feedback, and Event Registration) persist submissions through `POST /api/public-submit` without firing automated emails to unverified external addresses. External confirmations dispatch strictly after cryptographically verified online payment (`payment_status = 'paid'`) or an explicit authenticated staff action in `/admin`. |
| Mandatory Auto-Selecting Dual-Mode CAPTCHA | Every public form embeds `<PublicFormGuard>` backed by `GET /api/captcha`. When `TURNSTILE_SECRET_KEY` and a Turnstile site key (`TURNSTILE_SITE_KEY`, `VITE_TURNSTILE_SITE_KEY`, or Admin-configured `turnstile_site_key`) are configured, Cloudflare Turnstile activates automatically. When Turnstile credentials are absent, the server automatically issues a single-use cryptographic SVG arithmetic challenge stored in `public.captcha_challenges` (5-minute TTL, HMAC-SHA256 hashed tokens and answers, atomic `used_at` claim, zero `anon`/`authenticated` access). |
| Honeypot, Timing and Persistent Rate Limits | Rejects automated scripts via off-screen honeypot trapping (`company_website_url`), minimum form-fill timing (`min_form_fill_ms`, default 2,500 ms), and persistent PostgreSQL sliding-window IP-hash rate limits (`form_rate_limits`, default 5 submissions per 15 minutes per form type, returning HTTP 429). |
| Fail-Closed Outbound Guard and Master Kill Switch | `assertOutboundEmailAllowed()` wraps every email dispatch in `api/notifications.ts`. If settings cannot be queried from PostgreSQL, outbound mail fails closed and halts. Administrators control an immediate **Master Outbound Email On/Off Kill Switch** (`outbound_email_enabled`, protected by `<ConfirmDialog>` and a prominent operational/paused status banner) plus a configurable `daily_outbound_email_cap` (default 250/day, shown with a live daily sent meter) inside `/admin/system?tab=anti-abuse`. |
| Dedicated Security Audit Ledger (`email_anti_abuse_logs`) | Logs every blocked and permitted anti-abuse event (`master_switch_blocked`, `daily_cap_blocked`, `unverified_reply_blocked`, `captcha_failed`, `honeypot_triggered`, `timing_too_fast`, `rate_limited`, `allowed`) inside `/admin/system?tab=anti-abuse` with event-type, form-type, and date-range filters plus CSV export. |

---

## 7. Enterprise Admin Console, Interactive 8-Role RBAC and Governance

The direct-URL Admin Console (`/admin`) spans 13 lazy-loaded operational modules enforcing server-verified JWT authentication, **8 database-backed RBAC roles** (`super_admin`, `admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, `viewer`, `member`), and **25 granular permissions** (`public.roles`, `public.role_permissions`, `private.has_permission()`).

| Governance Module | Delivered Operational Capabilities |
| :--- | :--- |
| Interactive Role Management and Permission Matrix (`/admin/users?tab=roles`) | Super administrators operate an Interactive Role Editor (`update_role` display names and descriptions), Batch User Assignment (`assign_role_members` with search and role-membership filters), and a live toggleable 8-role x 25-permission matrix (`set_role_permissions`) with a sticky unsaved-changes review bar. Both UI and PostgreSQL trigger `private.guard_super_admin_changes()` permanently lock `super_admin` permissions and prevent any caller from demoting, deactivating, or deleting the last active `super_admin` account. |
| Self-Service Authentication and Account Security | Session-independent password recovery and staff onboarding routes (`/admin/forgot-password`, `/admin/reset-password`, `/admin/accept-invite`), `/admin/account` (`MyAccountManager`) for profile editing and self-service password change, `must_change_password` enforcement, and `log_auth_event` audit logging. |
| Standardized Enterprise Data Tables and Bulk Actions | Uniform pagination (`10 / 25 / 50 / 100`), visible range indicators, multi-field filters, `aria-sort` column sorting, tabular numeric formatting, filtered CSV export, and multi-select bulk actions (including bulk role updates, user activation/deactivation, bulk Move to Album on `gallery_media`, and batch status/delete operations). |
| Universal Accessible `<ConfirmDialog>` and Structured CMS | Zero browser `window.confirm`, `window.alert`, or `window.prompt` calls anywhere in the Admin Console; all destructive actions across all 13 modules require an accessible native `<ConfirmDialog>` modal. `/admin/cms?tab=navigation` provides structured Header Navigation and Footer Column editors with Up/Down ordering (zero raw JSON editing). |
| System Configuration, Maintenance and Audit Logs | Unified panels for Payment, Email, SMS, **Email Security & Anti-Abuse (`?tab=anti-abuse`)**, live `test_provider` diagnostics, chronological `audit_logs`, and one-toggle Scheduled Downtime Banner and Full Maintenance Mode preserving `/admin` access. |

---

## 8. Dynamic Admin-Driven SEO, AI Discovery, Social OG Sharing and Staff Directory

Every search directive, sitemap entry, social preview card, and AI discovery catalog queries live Supabase PostgreSQL records dynamically—propagating Admin-published News, Events, TSL Academy programmes, Services, Galleries, Careers, and Leadership/Staff profiles immediately without code deployments.

| Endpoint / Protocol | Live Database Specification |
| :--- | :--- |
| Dynamic `/robots.txt` (`api/robots.ts`) | Replaces static `public/robots.txt`; reads Admin-configured `site_settings.seo_defaults.robots_allow_ai_bots` and `robots_extra_disallow` (editable in `/admin/cms?tab=settings`), publishes `/sitemap.xml`, `/llms.txt`, and `/llms-full.txt` directives, and permanently disallows `/admin/` and `/api/admin-*`. |
| Dynamic `/sitemap.xml` (`api/sitemap.ts`) | Indexes core routes, CMS sections, 9 advisory services, 6 TSL Academy programmes, published events, news articles, gallery albums, and 24 career openings with live `lastmod` timestamps. |
| `/llms.txt` and `/llms-full.txt` (`api/llms.ts`) | Generates structured Markdown summaries and expanded catalogues covering ESG services, ICAG IFRS S1/S2 alignment, Leadership and Staff Directory (excluding private emails and auth PII), TSL Academy courses, event pricing and payment modes, and careers. |
| `/.well-known/mcp.json`, `agent.json` and `POST /api/mcp` | Streamable-HTTP JSON-RPC 2.0 public MCP server exposing 9 live tools: `get_organization_profile`, `list_leadership_and_staff`, `list_services`, `list_academy_programs`, `list_events`, `get_event_details`, `search_tsl_content`, `verify_certificate`, and Zod-validated `submit_inquiry`. |
| `/.well-known/ucp.json` and `/api/ucp/catalog` | Universal Commerce Protocol discovery and live structured catalogue publishing active academy courses, upcoming events, pricing/group tiers, per-event payment modes, and active checkout methods. |
| Edge Bot, Social Crawler and Markdown Renderer (`api/render.ts`) | Serves clean Markdown on `Accept: text/markdown` and lightweight semantic HTML with JSON-LD (`Organization`, `EducationalOrganization`, `Person` for Leadership/Staff on `/about`, `Service`, `Course`, `Event`, `Article`, `JobPosting`) plus item-specific social share `og:image` / `twitter:image` (`summary_large_image`) falling back cleanly to `brand/tsl-og-default.webp` (1200x630) or `brand/tsl-logo.webp`. |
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
| Bank Transfer / Proforma | Payment | 0% gateway commission; automated invoice code reconciled by Finance Officers. | Active companion for corporate group bookings and sole mode on Invoice-Only events. |
| Arkesel | SMS | Expiring ~GHS 0.0219–0.0288/SMS; Non-expiring ~GHS 0.025–0.031/SMS; OTP ~GHS 0.035. | Default primary Ghana SMS gateway (free sandbox, DLR webhooks). |
| Hubtel SMS / mNotify | SMS | Hubtel ~GHS 0.0151/SMS; mNotify ~GHS 0.027–0.035/SMS (non-expiring prepaid credits). | Switchable domestic Ghana SMS alternatives. |
| Twilio | SMS | ~$0.3741 USD/segment outbound to Ghana (>10x local gateway cost). | Optional fallback solely for non-Ghana international delegates. |
| Brevo (REST API v3 + SMTP Relay) | Email | Free: 300 emails/day (~9,000/mo); Starter from ~$9/mo; Standard ~$18/mo (unbranded). | Default primary supporting Brevo API v3 and Brevo SMTP relay (`smtp-relay.brevo.com:587`) with `.ics` attachments, shielded by the fail-closed anti-abuse guard and daily cap. |
| Resend / Custom SMTP | Email | Resend: Free 3,000/mo (100/day), Pro $20/mo (50k/mo); Custom SMTP: existing hosted mail. | Switchable transactional API or TLS domain SMTP failover. |

*Mandatory Email DNS Authentication Remediation (`tslsustainability.com`):* Live DNS inspection on Name.com confirmed that `tslsustainability.com` currently lacks Brevo/Resend SPF authorization, lacks Brevo/Resend DKIM selectors, and publishes DMARC as `p=none` without an aggregate reporting address—causing December 2026 Brevo broadcasts to fall back to `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`. During cutover, SectorFusion Enterprise merges Brevo/Resend DNS records cleanly within RFC 7208 SPF lookup limits, publishes 2048-bit DKIM keys, enables DMARC aggregate reporting (`rua=mailto:dmarc@tslsustainability.com`), preserves existing MX and Google Search Console verification records, and stages progression to `p=quarantine` and `p=reject` compliant with Google and Yahoo 2024+ sender rules.

---

## 10. Database Architecture, Security, WCAG 2.2 AA and Act 843 Compliance

The platform runs on **34 normalized PostgreSQL 17 tables** across migrations `001` through `007` with Row-Level Security enabled on 100% of public tables (34/34), zero unindexed foreign keys, 3 `security_invoker = true` views, 10 Realtime-published CMS tables, and 4 explicit Storage RLS policies protecting the `tsl-media` bucket. Administrative authorization never relies on client-modifiable `raw_user_meta_data`; all policies verify active database role and permission membership via hardened `private` schema helpers (`private.has_permission()` and `private.guard_super_admin_changes()`). Provider `secret_config` columns are revoked at the PostgreSQL column level from `anon` and `authenticated` roles and accessed strictly inside serverless functions; anti-abuse tables (`captcha_challenges`, `form_rate_limits`) are strictly server-only.

Frontend engineering satisfies **WCAG 2.1 / 2.2 Level AA** and Modern Web Guidance standards: minimum 4.5:1 body contrast (replacing legacy `#FF6D00` and black-on-teal defects), native `<dialog>` modals with Safari light-dismiss pointer fallbacks, `:user-invalid` accessible validation with synced ARIA states, container-query responsive tables, `prefers-reduced-motion` discipline with pause/play controls on auto-advancing spotlights, floating `<AccessibilityPanel>` display preferences (text scaling, high contrast, link underlines, reduced motion, readable spacing), and a public `accessibility_feedback` reporting and Admin triage inbox.

Alignment with the **Ghana Data Protection Act, 2012 (Act 843)** includes a persistent `<CookieConsent>` preference manager logged to `public.cookie_consents` (reviewable read-only in `/admin/compliance`), dedicated `/privacy`, `/cookies`, and `/terms` routes, explicit Email/SMS opt-in tracking, zero private staff email exposure in public discovery/MCP feeds, and minimal public PII on `/verify/:code`.

---

## 11. SectorFusion Enterprise Profile, Delivery Team and Case Studies

**SectorFusion Enterprise** (`REG: BN555610525`, `GRA TIN: P0062456873`) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm headquartered at **Adjringanor, East Legon, Accra, Ghana** (with operations in Accra and Tamale and remote global delivery; Contact: `+233 246 904 618` | `info@sectorfusionenterprise.com` | `www.sectorfusionenterprise.com`). Operating in IT and software engineering since 2013 and expanding into enterprise institutional platforms, SectorFusion Enterprise aligns every delivery with the Ghana Data Protection Act (Act 843) and WCAG 2.1/2.2 AA standards.

### 11.1 Assigned Verified Delivery Team

| Team Member | Verified Role and Credentials | TSL Sustainability Engagement Ownership |
| :--- | :--- | :--- |
| Apiligu Asakiso | Founder, Chief Executive Officer and Principal Solutions Architect *(BSc CS, UDS; ISC2 CC; Meta Advanced React; 8+ yrs enterprise architecture and payments)* | Executive sponsor, overall platform architecture, payment/notification/anti-abuse design, and client governance. |
| Ahmed Abdul Karim | Chief Technology Officer *(BSc CS, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems and AI/LLM reliability)* | Serverless API layer, Remote MCP/UCP endpoints, dynamic `/robots.txt` and Edge Renderer, and deployment reliability. |
| Hermas Songtaa Wasaal | Chief Information Security and Cloud Officer *(BSc CSE, UMaT; former Associate Researcher, AITI-KACE; Cisco CyberOps, AWS Cloud Practitioner, CCNA)* | Supabase 34-table RLS audit, fail-closed email anti-abuse hardening, secret isolation, Cloudflare WAF/HSTS, and SPF/DKIM/DMARC DNS cutover. |
| Fadlu Mohammed Haruna | Senior Solutions Architect and Systems Integration Lead | TSL Academy per-event payment flows, QR badge/ticket pipelines, camera attendance scanner, RFC 5545 calendar sync, and certificate verification. |
| Bernard Bitian Jabituk | Creative Director and Content Strategist | TSL ESG visual identity system, WCAG AA contrast tokens, bespoke Accra ESG editorial imagery direction, badge/certificate layouts, and ad slot UX. |
| Abdul Basid Yakubu Kpaachi | Operations and Executive Administration Lead | Authentic content and WebP media migration coordination, client UAT scheduling, 2-hour recorded admin training, and handover documentation. |
| Basiru Habib | Electrical Systems and Field Infrastructure Specialist | Optional on-site summit/workshop check-in desk hardware and venue network readiness support if requested. |

### 11.2 Relevant Verified Institutional Case Studies

| Institutional Client / Platform | Verified Technical Scope and Relevance to TSL Sustainability |
| :--- | :--- |
| Ghana Highway Authority — QR Attendance and Boardroom Suite (`gha-boardrooms.netlify.app`) | React, TypeScript, Supabase, `html5-qrcode`, and `jsPDF` across 43 tables, 44 RPCs, and 18 Edge Functions; processed 500+ concurrent workshop and symposium QR check-ins atomically. Endorsed by Ing. Pual Y.A.P. Duah, Deputy Chief Executive (Administration), GHA. |
| SLB Consulting Limited — Corporate Website and Custom CMS (`slbbconsulting.com`) | React, TypeScript, Vite, Supabase RLS, 45+ pages, 35-block CMS builder, 27-module admin console, 10-template SMTP/Brevo email system, and WCAG 2.1 AA compliance. Endorsed by Dr.-Ing. Shelter Lotsu, Managing Director and Founder. |
| Ghana Highway Authority — GHABMIS v4.1 | 42-tenant nationwide executive scheduling, secretariat, and QR visitor kiosk suite deployed across Headquarters and 16 regions. |
| AxonPass and BlueRock Holdings BRH | React 19 + Supabase offline-first certification engine (`axonpass.sectorfusionenterprise.com`) and BlueRock Holdings group corporate platform (`bluerockholdingsbrh.com`) uniting SLB Consulting, TSL Sustainability, and TAHAT Global. |

---

## 12. Phased 6-Week Implementation Schedule and Acceptance Gates

Development executes across six structured one-week phases commencing within 3 business days of signed acceptance and receipt of Milestone 1 deposit.

| Phase | Timeline | Core Engineering Activities and Deliverables | Milestone Gate |
| :--- | :--- | :--- | :--- |
| Phase 1: Discovery, Schema, Storage and Design System | Week 1 (Days 1–5) | Kickoff, TSL ESG WCAG AA design tokens, 34-table Supabase PostgreSQL deployment (`001`–`007`), `tsl-media` WebP storage bucket + RLS, 8-role/25-permission RBAC triggers, Paystack KYC & Ghana SMS Sender ID checklists. | Approved UI system, live DB and Storage baseline. |
| Phase 2: Public Platform, Real-Time CMS, WebP Pipeline and Ad Engine | Week 2 (Days 6–10) | Zero-hardcoding public website (Home, About/Leadership, 9 Services, ESG Hub, Academy, Events, Galleries, Insights, 24 crawlable Careers, Legal/Accessibility, Contact), 10 Realtime CMS tables, zero public Admin chrome links, 5-placement Ad Engine, live WebP Admin uploaders (single + batch Gallery). | Staging preview of public frontend, WebP pipeline and live CMS. |
| Phase 3: Academy Commerce, Per-Event Payments, QR Ops and Calendar Sync | Week 3 (Days 11–15) | Individual/group/walk-in booking (early-bird + 3+ 10% group discounts), per-event payment modes (Online + Invoice, Invoice-Only, Free), RFC 5545 `/calendar.ics` and `.ics` attachments, physical lanyard badge print sheets, camera QR check-in with undo logs, certificate designer and `/verify/:code`. | End-to-end event lifecycle staging build. |
| Phase 4: Anti-Abuse Protection, Providers, Interactive RBAC and Compliance | Week 4 (Days 16–20) | Outbound email anti-abuse architecture (disabled unverified external replies, dual-mode Turnstile/SVG CAPTCHA across all 7 forms, honeypot, timing, Postgres rate limits, fail-closed Master Kill Switch, daily cap, `email_anti_abuse_logs`), Paystack/Brevo SMTP relay/SMS adapters with live tests, Interactive Role Editor/Assignment/Permission Matrix, self-service password flows, bulk actions, universal `<ConfirmDialog>`, Act 843 cookie consent ledger, `<AccessibilityPanel>`, and Maintenance Mode. | Milestone 2: Full-Stack Staging UAT Readiness. |
| Phase 5: Dynamic SEO, AI Discovery, Social OG and QA | Week 5 (Days 21–25) | Dynamic `/robots.txt` (Admin-governed), `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool `/api/mcp` (including `list_leadership_and_staff`), UCP catalog, Edge Renderer with `Person` JSON-LD and item-specific `og:image`, WebMCP, hybrid search, WCAG 2.2 AA and multi-viewport QA. | Signed UAT checklist and verified QA report. |
| Phase 6: Content Migration, DNS Cutover and Training | Week 6 (Days 26–30) | Complete 56-asset WebP media and authentic content seeding, `tslsustainability.com` SPF/DKIM/DMARC authentication cutover, live production verification, 2-hour recorded admin training, and complete technical handover documentation. | Milestone 3: Live Production Launch and Handover. |

---

## 13. Financial Proposal, Payment Milestones, Tax Clause and Optional Maintenance

### 13.1 Itemized Development Investment Breakdown

Binding contract currency is **Ghana Cedis (GHS)**. Indicative USD equivalents are shown solely for executive planning at `GHS 15.00 = USD 1.00`; optional USD invoicing applies the prevailing Bank of Ghana interbank mid-rate on invoice date.

| # | Engineering Workstream | Included Deliverables | Amount (GHS) | Indicative Ref. (USD) |
| :---: | :--- | :--- | ---: | ---: |
| 1 | Forensic Audit, Regulatory Architecture and Design System | Live-site and external-form remediation plan, ICAG IFRS S1/S2 ESG Hub IA, WCAG 2.2 AA tokens, bespoke Accra ESG editorial direction, and print stylesheets. | 4,200.00 | 280.00 |
| 2 | Public Platform, Real-Time CMS, WebP Media Pipeline and Ad Engine | Zero-hardcoding public site, 10 Realtime CMS tables, zero public Admin chrome links, `tsl-media` WebP Storage bucket + 56 WebP assets + live browser WebP single/batch Admin uploaders, 24 crawlable careers, galleries, and 5-placement Ad Campaign Engine. | 6,800.00 | 453.00 |
| 3 | TSL Academy Commerce, Per-Event Payments, QR Ops, Calendar and Certificates | Individual/group/walk-in registration, early-bird & 3+ 10% group discounts, per-event configurable payment modes (Online + Invoice, Invoice-Only, Free), RFC 5545 `/calendar.ics` & `.ics` attachments, QR tickets, physical badge sheets, camera QR check-in + undo logs, certificate designer, and `/verify/:code`. | 7,500.00 | 500.00 |
| 4 | Outbound Email Anti-Abuse, Modular Providers, CRM and DNS Auth | Fail-closed outbound email anti-abuse architecture (disabled unverified replies, dual-mode Turnstile/SVG CAPTCHA on all 7 forms, Postgres rate limits, Master Kill Switch, daily cap, audit logs), 5 payment adapters, 4 SMS gateways, 3 email providers (incl. Brevo SMTP relay), CRM broadcasts, and `tslsustainability.com` SPF/DKIM/DMARC cutover. | 5,500.00 | 367.00 |
| 5 | Enterprise Admin Console, 34-Table DB, Interactive 8-Role RBAC and Compliance | 34-table PostgreSQL schema (100% RLS), 8-role/25-permission Interactive Role Editor, Batch Assignment, Permission Matrix & last-super-admin guards, self-service password flows, standardized data tables with bulk actions, universal `<ConfirmDialog>`, Act 843 cookie consent ledger, `<AccessibilityPanel>`, audit logs, and Maintenance Mode. | 4,800.00 | 320.00 |
| 6 | Dynamic Admin-Driven SEO, MCP, Social OG and AI Discovery | Dynamic `/robots.txt` (`api/robots.ts`), `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, 9-tool Remote MCP (`/api/mcp` incl. `list_leadership_and_staff`), UCP catalog, Edge Renderer (`Person` JSON-LD + item-specific `og:image` with default fallback), WebMCP, and hybrid search. | 3,200.00 | 213.00 |
| 7 | QA, Content Migration, Production Cutover and Training | Cross-browser/mobile WCAG 2.2 AA & Lighthouse verification, authentic content/media seeding, production launch, 2-hour recorded admin training, and full handover documentation. | 2,500.00 | 167.00 |
| | **TOTAL DEVELOPMENT INVESTMENT** | **Complete Turnkey Platform Redevelopment (`SFE-TSL-2026-001`)** | **34,500.00** | **2,300.00** |

### 13.2 Milestone Payment Schedule and GRA Withholding Tax Clause

| Milestone | Allocation | Amount (GHS) | Payment Trigger and Commercial Terms |
| :--- | :---: | ---: | :--- |
| Milestone 1 — Commencement Deposit | 40% | 13,800.00 | Due upon signed proposal acceptance to initiate Phase 1 engineering. |
| Milestone 2 — Staging and UAT Readiness | 30% | 10,350.00 | Due upon Staging Platform delivery covering Real-Time CMS, Academy payment modes, Anti-Abuse controls, QR ops, and Admin Console. |
| Milestone 3 — Production Cutover and Handover | 30% | 10,350.00 | Coterminous with live production launch on `tslsustainability.com`, DNS email authentication cutover, 2-hour recorded training, and handover documentation. |
| **TOTAL CONTRACT INVESTMENT** | **100%** | **34,500.00** | **Payable via Bank Transfer or Corporate Mobile Money (MTN / Telecel).** |

*GRA 2026 Withholding Tax Provision:* Quoted development fees are exclusive of applicable statutory levies where required. Where TSL Sustainability Ltd deducts 7.5% Withholding Tax (WHT) on technical services under Ghana Revenue Authority rules, TSL Sustainability Ltd shall issue the official GRA Withholding Tax Credit Certificate in favour of SectorFusion Enterprise (`GRA TIN: P0062456873`) within 30 calendar days of remittance.

### 13.3 Optional Annual Maintenance and Support Plans (Post-Warranty)

Every deployment includes a 30-day post-launch engineering warranty at no additional cost. Optional annual SLA tiers are offered below:

| Annual SLA Tier | Annual Fee (GHS) | Included Support, Security and Operational Coverage |
| :--- | ---: | :--- |
| Standard SLA | 2,400.00 / yr | Up to 10 routine content/event updates/mo; 5-business-day bug SLA; monthly security patches; Cloudflare/SSL/DNS and anti-abuse health monitoring; monthly uptime/backup report; 48-hour email/WhatsApp support. |
| Professional SLA | 4,800.00 / yr | Up to 25 routine updates/mo; 2-business-day bug SLA; payment/SMS/email API version maintenance; quarterly SEO, Search Console & AI-discoverability audit; 2 new template enhancements/yr; 24-hour priority support; bi-annual review call. |
| Enterprise SLA | 8,400.00 / yr | Unlimited routine updates; same-day critical response SLA during flagship TSL summits/workshops; up to 40 hrs/yr custom feature engineering; weekly security/uptime reports; dedicated Principal Solutions Architect; monthly operational review. |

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
| Physical Badge Hardware | Colour badge printers, PVC/cardstock blanks, lanyard clips, venue check-in tablets, and conference hall Wi-Fi. | Procured directly by TSL event operations. |
| Commercial Media and Legal Review | On-site event photography/videography, paid stock licenses, original editorial authoring beyond site migration, and independent legal counsel review of Act 843 Privacy/Cookie/Terms templates. | Client-supplied assets and legal counsel. |
| Phase 2 / Future Expansions | Native iOS/Android mobile apps, external ERP/accounting synchronization, or separate platforms for sister BlueRock Holdings subsidiaries. | Available under separate Change Request or Phase 2 proposal. |

---

## 15. Assumptions, Commercial Terms, Intellectual Property and Proposal Acceptance

### 15.1 Operational Assumptions

1. TSL Sustainability Ltd provides high-resolution brand assets (TSL Sustainability, TSL Academy, ISSB Training Partner, and partner logos), approved leadership biographies, and active cohort calendars within 5 business days of kickoff.
2. Client supplies `@tslsustainability.com` SMTP credentials and sandbox/live gateway API keys (plus optional Cloudflare Turnstile keys if desired) by Week 3, and Name.com/Cloudflare DNS access prior to Week 6 production cutover.
3. Client completes UI/UX and staging sign-off reviews within 48 business hours (one consolidated revision round per milestone) to protect the 6-week launch schedule.
4. Phase 1 content is published in English; database schema and frontend structures remain clean for future localization if required.

### 15.2 Contractual Terms and Governance

| Contractual Clause | Binding Provision |
| :--- | :--- |
| Intellectual Property | Upon receipt of Milestone 3 final payment, 100% of custom source code, PostgreSQL schemas, migration scripts, design tokens, badge/certificate templates, and technical documentation transfer unconditionally to TSL Sustainability Ltd. SectorFusion Enterprise retains the right to reference the completed platform in its portfolio unless excluded in writing. |
| Confidentiality | SectorFusion Enterprise treats all attendee rosters, financial transactions, provider credentials, anti-abuse logs, and unpublished regulatory advisory materials as strictly confidential. |
| Post-Launch Warranty and Change Control | SectorFusion Enterprise provides a 30-calendar-day post-launch defect warranty covering delivered engineering code (excluding third-party outages or client-introduced edits). Material scope expansions require a written Change Request approved prior to implementation. Milestone payments are non-refundable once the corresponding engineering phase is delivered. |
| Governing Law and Dispute Resolution | This proposal and any ensuing contract are governed by the laws of the Republic of Ghana. Disputes shall be resolved first through good-faith executive negotiation and thereafter by arbitration under the rules of the Ghana Arbitration Centre. |

### 15.3 Formal Proposal Acceptance

By signing below, both parties confirm agreement to the technical requirements (`SFE-TSL-2026-001-TRD`), scope of work, 6-week timeline, out-of-scope boundaries, and total development investment of **GHS 34,500.00** specified in this proposal (`SFE-TSL-2026-001`).

| Signatory Field | SectorFusion Enterprise | TSL Sustainability Ltd |
| :--- | :--- | :--- |
| Authorized Representative | APILIGU ASAKISO | DR.-ING. SHELTER LOTSU |
| Title | Chief Executive Officer | Founder and Chief Executive Officer |
| Registration / Domain | `REG: BN555610525` / `GRA TIN: P0062456873` | `tslsustainability.com` (Accra, Ghana) |
| Signature | _______________________________________ | _______________________________________ |
| Date | 12 December 2026 | _______________________________________ |

*Validity Notice: This proposal remains valid for 30 calendar days from 12 December 2026 (through 11 January 2027). Work commences within 3 business days of signed acceptance and Milestone 1 Commencement Deposit receipt.*

*SectorFusion Enterprise — Adjringanor, East Legon, Accra, Ghana | +233 246 904 618 | info@sectorfusionenterprise.com | www.sectorfusionenterprise.com*

# Technical and Financial Proposal — TSL Sustainability and TSL Academy Platform Redevelopment

| Field | Detail |
| :--- | :--- |
| **Document Reference** | `SFE-TSL-2026-001` |
| **Version** | `1.0 — Formal Technical and Financial Proposal` |
| **Issue Date** | `12 December 2026` |
| **Prepared For** | TSL Sustainability Ltd and TSL Academy — Attention: Dr.-Ing. Shelter Lotsu, Founder and Chief Executive Officer |
| **Prepared By** | SectorFusion Enterprise (`REG: BN555610525` / `TIN: P0062456873`) — Apiligu Asakiso, Chief Executive Officer |
| **Companion Technical Baseline** | `SFE-TSL-2026-001-TRD` (Website Audit and Technical Requirements Document) |
| **Proposed Development Investment** | **GHS 34,500.00** *(Indicative Reference: USD 2,300.00 at GHS 15.00/USD planning basis; binding contract currency is GHS)* |
| **Payment Terms** | 40% Commencement (`GHS 13,800.00`) / 30% Staging UAT (`GHS 10,350.00`) / 30% Production Handover (`GHS 10,350.00`) |
| **Delivery Timeline** | 6 Weeks (Phased Execution from Commencement Sign-Off) |
| **Optional Annual Maintenance** | Standard: `GHS 2,400.00/yr` | Professional: `GHS 4,800.00/yr` | Enterprise: `GHS 8,400.00/yr` |
| **Proposal Validity** | 30 Calendar Days from Issue Date (Valid through 11 January 2027) |
| **Classification** | Confidential — For Client Executive Review and Sign-Off Only |

---

## 1. Executive Summary

SectorFusion Enterprise submits this formal Technical and Financial Proposal for the end-to-end redevelopment of the digital platform for **TSL Sustainability Ltd** and its capacity-building division, **TSL Academy** (`https://tslsustainability.com`). Building on our established group engineering engagements for BlueRock Holdings BRH (`SFE-BRH-2026-001`), SLB Consulting Limited (`SFE-SLB-2026-002-R5`), and TAHAT Global Ltd (`SFE-THT-2026-001-R2`), this engagement replaces TSL Sustainability's broken legacy PHP template and fragmented third-party event workflow with a single, self-managed institutional platform engineered specifically for ESG advisory and executive education in Ghana.

Our direct technical audit of `tslsustainability.com` and `preregistration.online/1128` identified severe operational defects that currently impede revenue capture and institutional authority: every page exposes unmodified Renovix template contact details (`info@renovix.biz`, `+14888444999`) and declares `<html lang="zxx">`; all 8 service detail links and the `/payment` endpoint return HTTP 404; `/events` exceeds 36 seconds to load; `/esg` contains no body copy; `/register` displays a `via.placeholder.com` banner and expired 2025/2026 event details; external workshop registrations lack online payment, working phone/email validation, and group-discount checkout; and campaign emails arrive from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>` because `tslsustainability.com` lacks authenticated Brevo DNS records.

The proposed platform resolves every identified defect and delivers four integrated institutional capabilities:

| Platform Pillar | Summary of Delivered Capabilities |
| :--- | :--- |
| 1. 100% Real-Time CMS-Managed Public Platform | Zero hardcoded pages; edits made in the Admin Console propagate immediately via Supabase Realtime across Home, About, Services, ESG Knowledge Hub, TSL Academy, Events, Image Galleries, Insights, all 24 crawlable Career Openings, Certificate Verification, and Contact/RFP pages. |
| 2. End-to-End TSL Academy and Event Commerce Lifecycle | An interactive real-time Advertising and Campaign Engine (adapted from our TAHAT Global conversion architecture for urgent 8–9 day workshop campaigns) connected directly to individual and corporate group registration (with automatic early-bird and 3+ delegate 10% group discounts), configurable online payment checkout, automated Email and SMS confirmations, digital QR tickets, print-ready physical name badge and lanyard sheets, camera-based QR attendance check-in, configurable verifiable certificates (`/verify/:code`), and former-participant CRM marketing campaigns. |
| 3. Modular System Configuration Center and Admin Console | Granular 6-role RBAC console featuring standardized enterprise data tables (pagination, page-size and range controls, multi-field filtering, sorting, CSV export), full audit trails, a one-toggle System Maintenance and Scheduled Downtime mode, and server-side isolated test and switch controls for Payment (Paystack, Hubtel, Flutterwave, Stripe, Bank Transfer), SMS (Arkesel, Hubtel SMS, mNotify, Twilio), and Email (Brevo, Resend, Custom SMTP) providers. |
| 4. 2026 Technical SEO, MCP-Ready and AI-Discoverable Layer | Dynamic `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `/.well-known/agent.json`, `/.well-known/ucp.json`, a public Streamable-HTTP Remote MCP server (`/api/mcp`), Edge Bot and Markdown Rendering (AEO/GEO), browser-side WebMCP (`navigator.modelContext`), and PostgreSQL hybrid full-text plus trigram search. |

---

## 2. Industry and Ghana Regulatory Context

Ghana's corporate sustainability reporting landscape is transitioning from voluntary practice to statutory enforcement under the roadmap approved by the **Institute of Chartered Accountants, Ghana (ICAG)** pursuant to the Companies Act, 2019 (Act 992) and the ICAG Act, 2020 (Act 1058).

| ICAG Adoption Phase | Mandatory Effective Date | Covered Entities | Compliance and Assurance Obligations |
| :--- | :--- | :--- | :--- |
| **Phase 1: Voluntary Adoption** | 1 January 2024 – 2026 | Early-adopting corporate entities | Voluntary IFRS S1 and S2 reporting aligned with ISSB effective dates and Bank of Ghana climate-risk guidance for regulated financial institutions. |
| **Phase 2 (Group 1): Significant Public Interest Entities (SPIEs)** | **1 January 2027** | GSE-listed firms, regulated banks, insurers, corporate trustees, pension schemes, public limited companies, mining, upstream oil and gas, refineries, cement and automobile manufacturing, non-renewable power generation | Mandatory IFRS S1 and S2 disclosure integrated into the Annual Report (positioned after the Directors' Report and before the Independent Auditor's Report) and signed by two directors plus the Chief Sustainability Officer or designated executive. |
| **Phase 2/3 (Group 2): Other Mandatory Adopters (OMAs)** | **1 January 2028** | Remaining companies incorporated under Act 992 outside statutory exemptions | Full mandatory adoption across private corporate preparers. |
| **Independent Sustainability Assurance** | Voluntary Year 1; **Mandatory Year 2 onward** | All adopting entities under ICAG rules | Governed by **ISSA 5000**, progressing from **limited assurance** to **reasonable assurance** across disclosures including GHG Protocol **Scope 1** (direct) and **Scope 2** (purchased electricity/energy) emissions, issued by ICAG-licensed practitioners. |

As an **ISSB Training Partner** convening national decision-makers through the *Africa Global ESG and Sustainability Reporting Summit* and delivering intensive preparer workshops (such as the December 2026 *IFRS S1 and S2 Sustainability Reporting for Preparers* cohort priced at GHS 7,500 regular / GHS 5,000 seasonal / GHS 4,500 group rate for 3+ participants), TSL Sustainability requires digital infrastructure that matches the regulatory stature of its advisory clients and captures corporate cohort revenue without external vendor friction.

---

## 3. Summary of Forensic Audit Findings (Current vs. Target State)

Full line-by-line technical evidence is recorded in the companion TRD (`SFE-TSL-2026-001-TRD`). The table below summarizes the verified live defects across `tslsustainability.com`, `preregistration.online/1128`, and domain email authentication alongside the target state delivered under this proposal.

| Platform Dimension | Verified Current State (Audited 12 December 2026) | Target Redeveloped State (`SFE-TSL-2026-001`) |
| :--- | :--- | :--- |
| **Core Technology and Caching** | PHP CodeIgniter on unmodified Renovix HTML template; `Cache-Control: no-store` breaks browser bfcache; unused DataTables/pdfmake/JSZip payloads. | React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, Supabase PostgreSQL 17, and edge serverless APIs with intelligent CDN caching. |
| **SEO, Language and AI Discovery** | `<html lang="zxx">`, duplicate `<title>TSL - Welcome</title>`, empty meta descriptions, 404 on `/robots.txt`, `/sitemap.xml`, `/llms.txt`; Lighthouse Desktop SEO **60/100**. | `<html lang="en">`, unique per-route metadata, JSON-LD across 6 schema types, live `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, MCP/UCP discovery, and AEO/GEO Edge Markdown Renderer. |
| **Brand Integrity and Navigation** | Header displays Renovix `mailto:info@renovix.biz` and `+14888444999`; `/home` links to typo `info@tslsustainability.co`; broken relative links 404 on `/blog/*`; malformed footer hides 5 links. | Single-source `site_settings` propagating verified TSL Accra contacts globally; clean root-relative routing; accessible footer and WCAG AA colour contrast (>=4.5:1). |
| **Services and ESG Content** | 8 of 8 `/services` cards link to non-existent `.html` files (**HTTP 404**); `/esg` has zero body content below the hero. | 9 full advisory and training detail pages (`/services/:slug`) and an authoritative `/esg` Knowledge Hub detailing ICAG IFRS S1/S2 2027/2028 rules, Scope 1/2 GHG, and ISSA 5000 assurance. |
| **Events Performance and Commerce** | `/events` exceeds **36 seconds load time** (43+ unoptimized JPGs including a 21.7MP poster); `/payment` returns **HTTP 404**; `/register` shows `via.placeholder.com/1500x500` and expired 2025/2026 events. | Sub-2.5s LCP lazy-loaded events hub with native individual/group registration, automatic early-bird and 3+ 10% group discounts, and multi-provider online payment + proforma invoicing. |
| **TSL Academy and External Form** | `/academy` omits **ISSB Training Partner** accreditation and has no catalogue; external `preregistration.online/1128` locks copy in one JPEG, breaks Ghana phone entry (`type="number"`), accepts invalid emails (`noValidate`), clips submit button, and has no checkout. | Native TSL Academy portal covering In-Person, Virtual, and Hybrid courses, full curricula, technical memos, integrated checkout, QR tickets, physical badge print sheets, camera QR check-in, and verifiable certificates (`/verify/:code`). |
| **Email Authentication and SMS** | Campaign emails arrive from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>`; `tslsustainability.com` SPF and DKIM lack Brevo/Resend records; DMARC `p=none` has no `rua` reporting; zero SMS automation. | Authenticated `@tslsustainability.com` sending via Brevo/Resend/Custom SMTP with full SPF/DKIM/DMARC remediation plus Ghana SMS alerts (Arkesel default, Hubtel SMS, mNotify, Twilio). |
| **Careers and Interactive Forms** | 24 roles trapped inside a JS `<select>` invisible to search engines; console errors on `/blog`, `/careers`, and `/request`. | All 24 real openings published as crawlable pages with `JobPosting` JSON-LD and validated application/inquiry inboxes. |

---

## 4. Master Scope of Work and Functional Modules

### 4.1 100% Real-Time CMS Public Website
Every page section, navigation item, footer column, and domain listing reads dynamically from Supabase PostgreSQL (`site_settings`, `cms_sections`, and entity tables) with Supabase Realtime subscriptions enabled across 10 core tables. Content managers publish copy changes, new workshops, announcements, or gallery albums without touching code and with immediate propagation to open user sessions. All public pages implement authentic TSL Sustainability and TSL Academy content (leadership bios for Dr.-Ing. Shelter Lotsu, Ms. Abiba Nibalanaa Umar, Ms. Hilda Sowah, and Mr. MacDonald Bubuama; 9 core services; verified summit partners and sponsors; 30+ optimized authentic event/training photographs with descriptive `alt` text; and all 24 real Accra Hybrid career roles).

### 4.2 Interactive Real-Time Advertising and Campaign Engine
Adapted from the TAHAT Global conversion architecture (`SFE-THT-2026-001-R2`) and expanded specifically for TSL Academy's rapid 8–9 day workshop promotion cycles, the campaign engine (`ad_campaigns`) allows marketing officers to configure and activate promotional slots across five non-intrusive placements: top `announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, and `inline_banner`. Each campaign supports page-level targeting, scheduled start and expiry timestamps, live countdown timers, direct registration or callback request routing, theme variants (`emerald`, `gold`, `slate`, `urgent`), and server-tracked impression and click conversion metrics.

### 4.3 End-to-End TSL Academy and Event Operations Pipeline

| Stage | Module and Operational Capabilities |
| :--- | :--- |
| 1. Course and Cohort Management | Structured academy programmes (`academy_programs`) and scheduled cohorts (`events`) supporting In-Person, Virtual, and Hybrid delivery modes, curricula, facilitators, partner logos, seat capacities, regular fees, deadline-driven early-bird pricing, and configurable group discount thresholds (default: 10% discount for 3+ delegates). |
| 2. Atomic Individual and Group Registration | Single-page accessible registration (`create_event_registration` RPC) handling single attendees or multi-delegate corporate nominations with itemized pricing breakdown, proper Ghanaian phone (`+233`) and email validation, and instant booking codes. |
| 3. Multi-Provider Checkout and Invoicing | Immediate online payment via the configured active gateway or automated Bank Transfer / Proforma Invoice generation for corporate finance departments, reconciled inside the Admin Finance Ledger. |
| 4. Automated Multi-Channel Notifications | Triggered Email and SMS receipts, booking confirmations, event reminders, and post-event certificate notices using client-configured providers. |
| 5. QR Tickets and Physical Name Badge Sheets | Configurable `badge_templates` supporting `90mm x 125mm` conference lanyard dimensions, TSL and co-host branding, attendee role ribbons, and unique QR codes exported as print-ready multi-up sheets. |
| 6. Live Camera QR Attendance Check-In | Browser-based QR scanner (`html5-qrcode`) and manual attendee lookup inside the Admin Console logging multi-day or multi-session check-ins directly into `attendance_logs`. |
| 7. Certificate Designer and Public Verification | Admin-configurable `certificate_templates` (signatories, partner logos, borders, dynamic delegate fields, verification QR codes) paired with bulk certificate issuance and public authenticity verification at `/verify/:code`. |
| 8. Former-Participant CRM and Opt-In Campaigns | Unified `contacts` directory automatically populated from workshop attendees, advisory inquiries, and newsletter sign-ups, enabling segmented Email and SMS marketing broadcasts with strict Ghana DPA opt-in enforcement and delivery logs. |

### 4.4 Enterprise Admin Dashboard, Configuration Center and Maintenance Mode

| Admin Component | Capabilities and Governance Controls |
| :--- | :--- |
| Modular 6-Role RBAC | Separate privileges for `super_admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`, and `member`, enforced across both API middleware and PostgreSQL RLS policies. |
| Standardized Enterprise Data Tables | Uniform pagination, selectable page sizes (`10 / 25 / 50 / 100`) and visible record ranges, multi-field filters, column sorting, search, and CSV exports across every admin operational table. |
| Modular System Configuration Center | Dedicated administration panels for Payment Providers, SMS Providers, and Email Providers featuring active/inactive switches, default provider selection, live/sandbox mode toggles, server-side secret encryption and isolation, and one-click live `Test Provider` diagnostics recording pass/fail timestamps. |
| Audit Trail and Maintenance Mode | Full chronological `audit_logs` plus one-click Scheduled Downtime Notice Banner and Full Maintenance Mode controls in `site_settings`. |

### 4.5 2026 Technical SEO, AI-Discoverable and MCP-Ready Infrastructure
- Dynamic `/sitemap.xml` and `/robots.txt` sourced from live Supabase tables.
- Machine-readable Markdown feeds at `/llms.txt` and `/llms-full.txt`.
- Public Remote MCP Server (`POST /api/mcp`) and discovery manifests (`/.well-known/mcp.json`, `/.well-known/agent.json`) enabling AI assistants to query live services, academy courses, events, hybrid search, certificate verification, and validated advisory inquiries.
- Universal Commerce Protocol endpoints (`/.well-known/ucp.json`, `/api/ucp/catalog`) publishing live course and event pricing.
- Edge Bot and Markdown Renderer (`api/render.ts`) serving semantic JSON-LD HTML to search/social crawlers and clean Markdown to `Accept: text/markdown` agents.
- Browser-side WebMCP (`navigator.modelContext`) registration and PostgreSQL Hybrid Full-Text + Trigram Search (`search_tsl_content`).

---

## 5. Technical Architecture, Security and Compliance Standards

| Engineering Pillar | Architecture and Controls Implemented |
| :--- | :--- |
| **Application Stack** | React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, React Router, `qrcode`, `html5-qrcode`, `jsPDF`, Zod validation, serverless TypeScript API handlers (`api/**/*.ts`). |
| **Database and RLS Hardening** | Supabase PostgreSQL 17 with **26 tables**, **108 Row-Level Security policies**, **117 performance indexes**, zero unindexed foreign keys, 10 Realtime-enabled tables, and `security_invoker = true` views. |
| **Secret Isolation** | Payment, SMS, and Email provider keys reside strictly in server-side `secret_config` columns revoked from `anon` and `authenticated` roles; browser clients receive only public keys and boolean configuration indicators. |
| **Accessibility and UI Standards** | WCAG 2.1 / 2.2 Level AA compliance engineered to Modern Web Guidance standards: native `<dialog>` top-layer modals with Safari light-dismiss fallback, `:user-invalid` accessible form validation with centralized live announcements, container-query responsive tables, `prefers-reduced-motion` discipline, and print-calibrated `@media print` badge/certificate stylesheets. |
| **Data Protection Compliance** | Engineered for alignment with the **Ghana Data Protection Act, 2012 (Act 843)**: explicit Email/SMS opt-in tracking, minimal public PII exposure on certificate verification, encrypted HTTPS/HSTS transport, and immutable administrative audit logging. |

---

## 6. Configurable Provider Architecture and Client Cost Transparency

SectorFusion Enterprise builds the complete multi-provider integration layer so TSL Sustainability is never locked into a single payment processor, SMS aggregator, or email vendor. All merchant accounts, KYC approvals, and usage fees remain directly in TSL Sustainability's name.

| Channel | Supported Configurable Providers | Verified Rate Baseline (Billed Directly by Vendor) | SFE Configuration Recommendation |
| :--- | :--- | :--- | :--- |
| **Payments** | **Paystack Ghana** (default), **Hubtel Ghana**, **Flutterwave Ghana**, **Stripe** *(Extended Network — foreign entity only)*, **Bank Transfer / Proforma** | Paystack: **1.95%** flat (MTN/Telecel/AT MoMo + Cards, GHS 0 monthly, T+1, payouts GHS 1 MoMo / GHS 8 Bank). Hubtel: **~1.95%** (MoMo, Cards, GHQR). Flutterwave: MoMo ~1.85%–2.0%, Local Cards ~2.3%–2.6%, Intl Cards 4.8%. Bank Transfer: **0%**. | Activate **Paystack Ghana** as primary online checkout alongside **Bank Transfer / Proforma Invoice** for large corporate group bookings; retain Hubtel and Flutterwave adapters ready for instant switching. |
| **SMS** | **Arkesel** (default), **Hubtel SMS**, **mNotify (BMS Africa)**, **Twilio** | Arkesel: **~GHS 0.0219–0.031/SMS**. Hubtel SMS: **~GHS 0.0151/SMS**. mNotify: **~GHS 0.027–0.035/SMS** (non-expiring). Twilio: **~$0.3741 USD/segment** to Ghana. | Activate **Arkesel** or **Hubtel SMS** with pre-registered 11-character Sender ID (`TSLAcademy`) for domestic delegates; reserve Twilio strictly for international attendees if required. |
| **Email** | **Brevo** (default), **Resend**, **Custom SMTP (`@tslsustainability.com`)** | Brevo: Free up to **300 emails/day**; Starter from **~$9/mo**; Standard **~$18/mo**. Resend: Free **3,000/mo** (100/day); Pro **$20/mo** (50,000/mo). Custom SMTP: Existing domain mail hosting. | Authenticate `tslsustainability.com` in **Brevo** (SPF, DKIM, and DMARC `rua` updates on Name.com/Cloudflare) to eliminate `brevosend.com` fallback, with **Resend** or **Custom SMTP** configured as optional switchable failover. |

---

## 7. SectorFusion Enterprise Profile, Delivery Team and Relevant Case Studies

**SectorFusion Enterprise** (`REG: BN555610525`, `TIN: P0062456873`) is a Ghanaian software engineering, enterprise systems, and cybersecurity firm headquartered at **Adjringanor, East Legon, Accra, Ghana** (with operations in Accra and Tamale and remote global delivery). Operating in IT and software engineering since 2013 and formalized into multidisciplinary enterprise delivery, SectorFusion Enterprise builds production web applications, institutional governance suites, QR attendance systems, and secure cloud platforms aligned with the Ghana Data Protection Act (Act 843) and WCAG 2.1 AA standards.

Direct corporate contact channels are `+233 246 904 618`, `info@sectorfusionenterprise.com`, and `https://www.sectorfusionenterprise.com/`.

### 7.1 Assigned Verified Delivery Team

| Team Member | Role at SectorFusion Enterprise | Engagement Responsibility for TSL Sustainability |
| :--- | :--- | :--- |
| **Apiligu Asakiso** | Founder, Chief Executive Officer and Principal Solutions Architect *(BSc Computer Science, UDS; ISC2 CC; Meta Advanced React; 8+ yrs enterprise architecture and payment integrations)* | Executive sponsor, system architecture, payment and notification orchestration, client governance, and final sign-off. |
| **Ahmed Abdul Karim** | Chief Technology Officer *(BSc Computer Science, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ yrs enterprise systems and AI/LLM reliability)* | Serverless API engineering, MCP/UCP and AI-discoverability implementation, database performance, and production deployment. |
| **Hermas Songtaa Wasaal** | Chief Information Security and Cloud Officer *(BSc Computer Science and Engineering, UMaT; former Associate Researcher, AITI-KACE; Cisco CyberOps, AWS Cloud Practitioner, CCNA)* | Supabase RLS verification, secret isolation, Cloudflare WAF/HSTS configuration, and `tslsustainability.com` SPF/DKIM/DMARC authentication cutover. |
| **Fadlu Mohammed Haruna** | Senior Solutions Architect and Systems Integration Lead | Event registration workflows, QR badge/ticket pipelines, camera attendance check-in, and certificate verification integration. |
| **Bernard Bitian Jabituk** | Creative Director and Content Strategist | TSL ESG visual design system, WCAG contrast calibration, print badge and certificate layout templates, and campaign slot UX. |
| **Abdul Basid Yakubu Kpaachi** | Operations and Executive Administration Lead | Content migration coordination, client UAT scheduling, 2-hour admin training delivery, and handover documentation. |
| **Basiru Habib** | Electrical Systems and Field Infrastructure Specialist | Optional on-site event check-in desk hardware and venue network readiness support if requested by TSL. |

### 7.2 Relevant Verified Institutional Case Studies

| Institutional Client / System | Verified Technical Scope and Relevance to TSL Sustainability |
| :--- | :--- |
| Ghana Highway Authority (GHA) — Boardroom Governance and Contactless QR Attendance Suite (`gha-boardrooms.netlify.app`) | React, TypeScript, Supabase, `html5-qrcode`, and `jsPDF` across 43 PostgreSQL tables, 44 RPCs, and 18 Edge Functions; processed 500+ concurrent workshop and symposium QR check-ins atomically. Endorsed by Ing. Pual Y.A.P. Duah, Deputy Chief Executive (Administration), GHA. |
| SLB Consulting Limited — Corporate Website and Custom CMS Platform (`slbbconsulting.com`) | Full-stack React, TypeScript, Vite, and Supabase RLS platform featuring 45+ pages, a 35-block CMS builder, 27-module admin console, 10-template automated email system (SMTP + Brevo fallback), and WCAG 2.1 AA compliance. Endorsed by Dr.-Ing. Shelter Lotsu, Ph.D., DBA, Managing Director and Founder. |
| Ghana Highway Authority — Executive Appointment, Secretariat and Visitor Security System (`GHABMIS v4.1`) | 42-tenant nationwide scheduling and QR visitor kiosk system deployed across GHA Headquarters and 16 regions. |
| AxonPass (`axonpass.sectorfusionenterprise.com`) | React 19, TypeScript, and Supabase offline-first certification and training mastery engine. |
| BlueRock Holdings BRH Corporate Platform (`bluerockholdingsbrh.com`) | Group holding platform unifying SLB Consulting, TSL Sustainability, and TAHAT Global Ltd. |

---

## 8. Implementation Methodology and 6-Week Delivery Schedule

Execution commences within **3 business days** of signed proposal acceptance and receipt of Milestone 1 payment.

| Phase | Timeline | Key Engineering Activities and Deliverables | Milestone Gate |
| :--- | :--- | :--- | :--- |
| **Phase 1: Discovery, Schema and Design System** | Week 1 (Days 1–5) | Kickoff alignment; finalize TSL ESG design tokens and WCAG AA palette; deploy 26-table Supabase PostgreSQL schema, 108 RLS policies, 117 indexes, Realtime publication, and hybrid search RPCs; initiate Ghana SMS Sender ID (`TSLAcademy`) and Paystack KYC documentation checklists with TSL. | Approved UI system, live database baseline, and confirmed content inventory. |
| **Phase 2: Public Platform and 100% Real-Time CMS** | Week 2 (Days 6–10) | Build dynamic public frontend (Home, About, 9 Services, ESG Knowledge Hub, TSL Academy, Events, Image Galleries, Insights, 24 crawlable Careers, Contact/RFP) backed by live `site_settings`, `cms_sections`, and Realtime subscriptions; implement Interactive Ad and Campaign Engine (5 placement slots + countdowns). | Staging preview of complete public website and real-time CMS propagation. |
| **Phase 3: Academy Commerce, QR Ops and Credentials** | Week 3 (Days 11–15) | Build individual and group registration checkout (`create_event_registration` with automatic early-bird and 3+ 10% group discounts), physical name badge/lanyard designer and print sheets, camera QR attendance check-in scanner, configurable certificate designer, and public `/verify/:code` portal. | Functional staging walkthrough of full event lifecycle from signup to verified certificate. |
| **Phase 4: Modular Providers, Admin Console and CRM** | Week 4 (Days 16–20) | Implement server-side Payment orchestration (Paystack, Hubtel, Flutterwave, Stripe, Bank Transfer), Email (Brevo, Resend, Custom SMTP) and SMS (Arkesel, Hubtel, mNotify, Twilio) dispatchers with live `Test Provider` diagnostics, standardized Admin Data Tables across all modules, 6-role RBAC, Audit Logs, CRM opt-in broadcasts, and Maintenance Mode. | Full-stack Staging Platform ready for Milestone 2 Client UAT. |
| **Phase 5: 2026 AI Discovery, SEO and Quality Assurance** | Week 5 (Days 21–25) | Deploy `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, MCP/UCP manifests, Streamable HTTP `/api/mcp`, AEO/GEO Edge Markdown Renderer, and browser WebMCP; execute WCAG 2.1/2.2 AA accessibility audit, cross-browser and mobile (`375px–1920px`) testing, Lighthouse optimization, and UAT remediation. | Signed UAT checklist and verified QA/performance report. |
| **Phase 6: Content Migration, DNS Cutover and Training** | Week 6 (Days 26–30) | Seed verified authentic TSL content and media; configure SPF, DKIM, and DMARC records on `tslsustainability.com`; execute production cutover with SSL/HSTS and live sandbox-to-production provider verification; deliver 2-hour recorded Admin Training and complete handover documentation package. | Live production launch, handover sign-off, and Milestone 3 acceptance. |

---

## 9. Financial Proposal and Investment Summary

### 9.1 Itemized Development Investment Breakdown

Pricing is fixed in **Ghana Cedis (GHS)**. Indicative USD equivalents are shown solely for executive budgeting reference at a planning rate of `GHS 15.00 = USD 1.00`; any optional USD settlement is converted at the prevailing Bank of Ghana interbank mid-rate on invoice date.

| # | Engineering Workstream | Core Deliverables Included | Amount (GHS) | Indicative Ref. (USD) |
| :--- | :--- | :--- | ---: | ---: |
| 1 | **Forensic Audit, Regulatory Architecture and Design System** | Live-site and external-form remediation plan, Ghana ICAG IFRS S1/S2 ESG Knowledge Hub architecture, WCAG 2.1/2.2 AA design tokens, and print stylesheets. | 4,200.00 | 280.00 |
| 2 | **Public Platform, 100% Real-Time CMS and Ad Engine** | All public pages (zero hardcoding), Supabase Realtime live sync across 10 CMS tables, 24 crawlable career listings, enterprise image galleries, and 5-placement Interactive Ad and Campaign Engine with countdowns and analytics. | 6,800.00 | 453.00 |
| 3 | **TSL Academy Commerce, QR Badges, Check-In and Certificates** | Individual/group event registration, early-bird and automatic 3+ 10% group pricing, QR tickets, physical lanyard badge designer and print sheets, camera QR check-in scanner, configurable certificate designer, and `/verify/:code` verification portal. | 7,500.00 | 500.00 |
| 4 | **Modular Payment, SMS, Email, CRM and DNS Authentication** | Server-side adapters and test diagnostics for 5 payment options, 4 SMS gateways, and 3 email providers; former-participant CRM and opt-in campaign engine; `tslsustainability.com` SPF, DKIM, and DMARC remediation. | 5,500.00 | 367.00 |
| 5 | **Enterprise Admin Console, Database, RBAC and Maintenance Mode** | 26-table PostgreSQL schema with 108 RLS policies and 117 indexes, 6-role RBAC console, standardized enterprise data tables with CSV export, immutable audit trail, and Maintenance / Scheduled Downtime Mode. | 4,800.00 | 320.00 |
| 6 | **2026 Technical SEO, MCP-Ready and AI-Discoverable Layer** | Dynamic `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/mcp.json`, `agent.json`, `ucp.json`, Streamable HTTP MCP server (`/api/mcp`), Edge Bot/Markdown Renderer, WebMCP, and PostgreSQL hybrid FTS + trigram search. | 3,200.00 | 213.00 |
| 7 | **QA, Authentic Content Migration, Launch and Training** | Cross-browser/mobile QA, WCAG AA and Lighthouse verification, authentic TSL content and media seeding, production cutover, 2-hour recorded admin training, and full technical handover documentation. | 2,500.00 | 167.00 |
| | **TOTAL DEVELOPMENT INVESTMENT** | **Complete Turnkey Platform Redevelopment (`SFE-TSL-2026-001`)** | **34,500.00** | **2,300.00** |

### 9.2 Milestone Payment Schedule

| Milestone | Allocation | Amount (GHS) | Payment Trigger |
| :--- | :---: | ---: | :--- |
| **Milestone 1 — Commencement Deposit** | 40% | 13,800.00 | Due upon signed proposal acceptance to initiate Phase 1 engineering and design. |
| **Milestone 2 — Staging and UAT Readiness** | 30% | 10,350.00 | Due upon delivery of Staging Platform featuring real-time CMS, Academy checkout sandbox, QR badge/check-in, and Admin Console for client UAT. |
| **Milestone 3 — Production Cutover and Handover** | 30% | 10,350.00 | Coterminous with live production launch on `tslsustainability.com`, DNS email authentication cutover, 2-hour recorded training, and handover documentation. |
| **TOTAL CONTRACT FEE** | **100%** | **34,500.00** | **Payable via Bank Transfer or Corporate Mobile Money (MTN / Telecel).** |

**Statutory Tax and Withholding Tax (GRA 2026 Rules):** Quoted fees are exclusive of applicable statutory levies where required. Where TSL Sustainability Ltd deducts **7.5% Withholding Tax (WHT)** on technical services under Ghana Revenue Authority rules, TSL Sustainability Ltd shall issue the official GRA Withholding Tax Credit Certificate in the name of **SectorFusion Enterprise (`TIN: P0062456873`)** within 30 days of remittance.

### 9.3 Optional Annual Maintenance and Support Plans (Post-Warranty)

Every deployment includes a **30-day post-launch defect warranty** at no additional cost. Ongoing annual maintenance is optional and selectable upon handover:

| Maintenance Plan | Annual Fee (GHS) | Key SLA Inclusions |
| :--- | ---: | :--- |
| **Standard SLA** | 2,400.00 / year | Up to 10 routine content/event updates per month; 5-business-day bug-fix SLA; monthly security and dependency patches; Cloudflare/SSL/DNS health monitoring; monthly uptime and backup verification report; 48-hour email and WhatsApp support. |
| **Professional SLA** | 4,800.00 / year | Up to 25 routine updates per month; 2-business-day bug-fix SLA; payment/SMS/email provider API version maintenance; quarterly SEO, Search Console, and AI-discoverability audit; 2 new CMS/template enhancements per year; 24-hour priority support; bi-annual review call. |
| **Enterprise SLA** | 8,400.00 / year | Unlimited routine updates; same-day critical response SLA during flagship TSL summits and workshops; up to 40 hours per year of custom feature engineering; weekly uptime and security reports; dedicated Principal Solutions Architect; monthly operational review. |

---

## 10. Explicit Out-of-Scope and Client-Supplied Responsibilities

To ensure complete financial clarity, all third-party operational subscriptions, regulatory merchant accounts, hardware, and external creative assets listed below remain **client-owned and outside SectorFusion Enterprise's development fee**:

| Out-of-Scope Category | Specific Items and Client Responsibility | Indicative External Cost Reference |
| :--- | :--- | :--- |
| **Domain Registration and DNS Ownership** | Ongoing renewal and registrar ownership of `tslsustainability.com` (currently on Name.com) and timely delegation of DNS access for SPF/DKIM/DMARC and hosting cutover. | Existing client asset (`~GHS 200–350/yr` renewal). |
| **Domain Mailbox and SMTP Hosting** | Dedicated `@tslsustainability.com` email accounts (`info@`, `u.abiba@`, `dmarc@`) and hosted mailbox SMTP credentials. | Existing client hosted email subscription. |
| **Payment Merchant Accounts and Gateway Fees** | Merchant registration, Bank of Ghana KYC documentation, corporate settlement bank accounts, per-transaction commissions, and payout/FX charges across Paystack, Hubtel, Flutterwave, or Stripe. | Paystack: 1.95%/txn + GHS 1–8 payout; Hubtel: ~1.95%; Flutterwave: 1.85%–4.8%; Bank Transfer: 0%. |
| **SMS Gateway Credits and Sender ID Registration** | Direct client account funding for SMS credit bundles, OTP routes, and Ghana telecom alphanumeric Sender ID registration (MTN/Telecel/AT whitelisting, 3–14 business days). | Arkesel: ~GHS 0.0219–0.031/SMS; Hubtel: ~GHS 0.0151/SMS; mNotify: ~GHS 0.027–0.035/SMS; Twilio: ~$0.3741 USD/segment. |
| **Transactional Email Provider Subscriptions** | Direct client billing with Brevo or Resend if monthly dispatch volumes exceed provider free tiers. | Brevo: Free (300/day) → ~$9–$18+/mo; Resend: Free (3,000/mo) → $20+/mo. |
| **Cloud Hosting and Database Upgrades** | Client-owned Vercel/Netlify, Cloudflare, Supabase, Sentry, and Better Uptime accounts if traffic, storage, or backup retention scales beyond starter/free tiers. | Free tiers at launch → optional Pro upgrades (`$20–$25/mo` per platform as usage grows). |
| **Physical Badge Hardware and Event Consumables** | Colour printers, PVC/cardstock badge blanks, badge holders, lanyards, check-in tablets/scanners, and physical venue Wi-Fi at summit or workshop hotels. | Procured directly by TSL event operations. |
| **Licensed Photography, Video and Legal Copywriting** | Commercial event photography/videography, paid stock media licenses, original editorial authoring beyond authentic site migration, and independent legal counsel review of Privacy Policy (Act 843), Cookie Policy, and Terms of Use templates. | Client-supplied assets and legal counsel. |
| **Phase 2 / Future Expansions** | Native iOS/Android mobile apps, external ERP/accounting software synchronization, or websites for sister BlueRock Holdings subsidiaries. | Available under separate Change Request or Phase 2 proposal. |

---

## 11. Assumptions, Commercial Terms and Formal Acceptance

### 11.1 Project Assumptions
1. TSL Sustainability Ltd will supply high-resolution logos (TSL Sustainability, TSL Academy, ISSB Training Partner, and event partner logos), verified officer biographies, and final workshop calendars within **5 business days** of kickoff.
2. Client will provide `@tslsustainability.com` SMTP credentials and merchant API keys (sandbox/live) by **Week 3** and Name.com/Cloudflare DNS access prior to **Week 6** cutover.
3. Client will review UI/UX deliverables and staging builds within **48 business hours** (one consolidated revision round per milestone) to preserve the 6-week launch schedule.
4. Phase 1 platform content is authored in English; database and frontend structures remain clean for future localization.

### 11.2 Contractual Terms

| Clause | Contractual Provision |
| :--- | :--- |
| Intellectual Property | Upon receipt of Milestone 3 final payment, 100% of custom application source code, database schemas, SQL migrations, design assets, badge and certificate templates, and operational documentation transfer unconditionally to TSL Sustainability Ltd. |
| Confidentiality | SectorFusion Enterprise treats all TSL Sustainability attendee rosters, corporate financial data, provider credentials, and unpublished regulatory advisory materials as strictly confidential. |
| Portfolio Reference | SectorFusion Enterprise may reference TSL Sustainability Ltd as a client and display the public platform in its corporate portfolio unless TSL Sustainability requests exclusion in writing. |
| Change Control | Requests that materially expand the agreed functional scope during development will be documented via a written Change Request specifying schedule and cost impact for approval before implementation. |
| Post-Launch Warranty | SectorFusion Enterprise provides a 30-calendar-day warranty covering engineering defects arising directly from delivered code, excluding third-party gateway or hosting outages and client-introduced content errors. |
| Non-Refundability and Late Payment | Milestone payments are non-refundable once the corresponding engineering phase is delivered. Overdue final balances beyond 14 calendar days from written completion acceptance may pause post-launch support until settled. |
| Governing Law and Dispute Resolution | This proposal and any resulting engagement are governed by the laws of the Republic of Ghana. Disputes shall first be addressed through good-faith executive negotiation and, if unresolved, referred to arbitration under the rules of the Ghana Arbitration Centre. |

### 11.3 Proposal Acceptance and Sign-Off

By signing below, both parties confirm acceptance of the technical specifications (`SFE-TSL-2026-001-TRD`), scope of work, 6-week delivery schedule, out-of-scope boundaries, and financial terms of **GHS 34,500.00** set out in this proposal (`SFE-TSL-2026-001`).

| Field | SectorFusion Enterprise | TSL Sustainability Ltd |
| :--- | :--- | :--- |
| **Authorized Representative** | APILIGU ASAKISO | DR.-ING. SHELTER LOTSU |
| **Title** | Chief Executive Officer | Founder and Chief Executive Officer |
| **Organization / Registration** | SectorFusion Enterprise (`BN555610525` / `TIN: P0062456873`) | TSL Sustainability Ltd (`tslsustainability.com`) |
| **Signature** | _______________________________________ | _______________________________________ |
| **Date** | 12 December 2026 | _______________________________________ |

*This proposal remains valid for 30 calendar days from 12 December 2026. Project commencement takes effect within 3 business days of signed acceptance and receipt of the Milestone 1 Commencement Deposit.*

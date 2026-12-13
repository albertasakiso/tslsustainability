# Reference Proposals Analysis — SectorFusion Enterprise

**Prepared for:** TSL Sustainability & TSL Academy Redevelopment Engagement (`SFE-TSL-2026-001`)  
**Source Artifacts Inspected:**
1. `docs/TECHNICAL AND FINANCIAL PROPOSAL -BHR.docx` (`SFE-BRH-2026-001`, 20 February 2026)
2. `docs/SLB_Consulting_Proposal_SFE-SLB-2026-002-R5.docx` (`SFE-SLB-2026-002-R5`, 29 May 2026)
3. `docs/TAHAT_Global_Full_Technical_Proposal_SFE-THT-2026-001-R2 (1).docx` (`SFE-THT-2026-001-R2`, 04 December 2026)

All structural, commercial, typographic, XML styling, and architectural details below were extracted directly from the three `.docx` source packages using `python-docx` and OOXML inspection.

---

## 1. Portfolio Context & Group Relationship

A key finding across the three reference proposals is that **TSL Sustainability is part of the same corporate group** as all three prior SectorFusion Enterprise proposals:

- **Parent Holding Company:** **BlueRock Holdings BRH** (`SFE-BRH-2026-001`) explicitly lists its operating subsidiaries and affiliate:
  - **SLB Consulting Limited** — Infrastructure, engineering, and PPP advisory (`SFE-SLB-2026-002-R5`)
  - **TSL Sustainability** — ESG, climate finance, and sustainability reporting (current engagement: `SFE-TSL-2026-001`)
  - **TAHAT Global Ltd.** — Multi-sector Industry Support Services, procurement, safety training, and logistics (`SFE-THT-2026-001-R2`)
  - **GIBB West Africa** — Consulting, design, and management (affiliate)
- **Shared Executive Principal & Headquarters:** Both SLB Consulting and TAHAT Global identify **Dr.-Ing. Shelter Lotsu (Ph.D., DBA)** as Managing Director and Founder / Authorized Principal, operating from **HSE No. 2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana**, with shared group phone lines (`+233 (0) 244 641 447` and `+233 (0) 302 720 629`) and group finance management (**Mr. Henry Lotsu**, Finance Manager).
- **Implication for the TSL Proposal:** The client principal is already familiar with SectorFusion Enterprise's proposal structure, full-stack delivery standards, modular CMS approach, and Ghana commercial terms. The TSL Sustainability & TSL Academy proposal should align seamlessly with the mature `SFE-THT-2026-001-R2` visual and technical baseline while expanding scope to accommodate TSL's ESG advisory brand, TSL Academy paid events/training commerce, badge/certificate issuance, and interactive promotional engine.

---

## 2. Document Reference Code & Versioning Conventions

| Proposal | File Name | Document Reference | Version Label | Issue Date | Client |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BHR (Feb 2026)** | `TECHNICAL AND FINANCIAL PROPOSAL -BHR.docx` | `SFE-BRH-2026-001` | `1.0` | 20 February 2026 | BlueRock Holdings BRH |
| **SLB (May 2026)** | `SLB_Consulting_Proposal_SFE-SLB-2026-002-R5.docx` | `SFE-SLB-2026-002-R5` | `1.0` | 29 May 2026 | SLB Consulting Limited |
| **TAHAT (Dec 2026)** | `TAHAT_Global_Full_Technical_Proposal_SFE-THT-2026-001-R2 (1).docx` | `SFE-THT-2026-001-R2` | `2.0 — Approved Technical Baseline` | 04 December 2026 | TAHAT Global |

### Standard Reference Code Pattern
```text
SFE-<CLIENT_3LETTER>-<YEAR>-<3DIGIT_SEQ>[-R<REVISION>]
```
- **Recommended Code for TSL Proposal:** `SFE-TSL-2026-001` (or `SFE-TSL-2026-001-R1` for the first formal revision).
- **Companion TRD Reference (if issued separately):** `SFE-TSL-2026-001-TRD` (or integrated into a unified Technical & Financial Proposal + Requirements Specification following the SLB and TAHAT convention).

---

## 3. Document Structure & Section Architecture Comparison

SectorFusion Enterprise's proposal template matured substantially from the February 2026 BHR proposal (17 sections, 15 tables) to the May 2026 SLB specification (21 sections, 48 tables) and the December 2026 TAHAT approved technical baseline (21 sections, 27 denser executive tables, plus dedicated domain-research and commercial-engine chapters).

| Structural Component | BHR (`SFE-BRH-2026-001`) | SLB (`SFE-SLB-2026-002-R5`) | TAHAT (`SFE-THT-2026-001-R2`) |
| :--- | :--- | :--- | :--- |
| **Cover Page & Control Table** | Plain text metadata lines (no metadata table) | Branded cover + 11-row 2-col control table (`Field \| Detail`) | Branded cover (SFE + Client logos) + 10-row 2-col control table |
| **Table of Contents** | None | Section list (21 numbered items) | Numbered TOC with page numbers (21 items, page-broken) |
| **Executive Summary** | Sec. 1 (3 paragraphs) | Sec. 1 + 3 interdependent systems + Layer/Tech summary table | Sec. 1 + 3 interdependent systems + Approved Commercial Baseline table |
| **Domain / Market Research** | Absent | Absent | **Sec. 2: Deep Research** (Business model taxonomy + Ghana regulatory ecosystem) |
| **Client Profile & Intelligence** | Sec. 2 (Background, Understanding, Objectives) | Sec. 2 (Firm Identity, Leadership, MD Credentials, 11 Agencies, 4 Partners, 18 Services, 9 Projects) | Sec. 3 (10-field verified profile table: contacts, hours, values, 6 verticals, 7 services) |
| **Current State Audit** | Absent | Sec. 3 (13-dimension Current vs. Target table) | Sec. 4 (12-dimension live-site audit exposing editorial, positioning & UX gaps) |
| **Master Scope / Deliverables** | Sec. 3 (11 bullet items) | Sec. 4 (27-row Master Delivery List) | Sec. 5 (28-row Master Delivery List) |
| **Information Architecture / Site Map** | Sec. 4 (15 public pages + 6 admin pages + component list) | Sec. 5 (29 core routes + 18 service routes + 27 admin modules) | Sec. 6 (17 public route groups + 13 Dual-Axis detail routes + 27 admin modules) |
| **Visual Page Builder Spec** | Absent | Sec. 6 (35 blocks across 5 categories) | Sec. 7 (35 blocks condensed into 5-category matrix) |
| **Custom Commercial / Domain Engines** | Absent | Sec. 7 (5-type Publication Engine) | **Sec. 8 (4 B2B Engines: Catalog + Quote Basket, RFQ Desk, Training Academy, Compliance Vault)** + Sec. 9 (5-type Insights) |
| **Admin Dashboard Spec** | Sec. 9 (Payload CMS collections) | Sec. 8 (27 modules, 18-row summary) | Sec. 10 (All 27 modules individually enumerated) |
| **FRS & NFRS** | Sec. 5 (FR-01–FR-12) & Sec. 6 (NFR-01–NFR-09) | Sec. 9 (22 FR rows) & Sec. 10 (Perf, Sec, Scale, WCAG tables) | Sec. 11 (18 FR rows) & Sec. 12 (Core Web Vitals + Security/Privacy/WCAG tables) |
| **Tech Stack & Architecture** | Sec. 7 (Next.js 14, Payload CMS, Supabase) | Sec. 11 (30-row full stack table: React 18, Vite 5, Node 20/Express 4, Supabase) | Sec. 13 (12-layer full stack table: React 18, Vite 5, Node 20/Express 4, Supabase) |
| **Design System & Brand Tokens** | Sec. 8 (9 colour tokens) | Sec. 12 (15 colour tokens, 5 article badges, 9 typography roles) | Sec. 14 (7 core token rows tailored to executive B2B palette) |
| **Database Schema & Indexes** | Sec. 7.4 (2 app tables + Payload schema) | Sec. 13 (15 tables + RLS + 6 performance indexes) | Sec. 15 (18 tables + RLS + 6 composite/partial indexes) |
| **Email Architecture** | Sec. 10 (2 templates + SMTP env vars) | Sec. 14 (10 templates + Nodemailer/Brevo auto-fallback) | Sec. 16 (12 templates + Nodemailer/Brevo auto-fallback) |
| **RBAC / Permissions** | Mentioned in FR-09.5 (Super Admin, Editor) | Sec. 15 (6 roles + 40 permission nodes) | Sec. 17 (6 roles + 44 permission nodes) |
| **PWA, Caching & Performance** | Covered in FR-11 / NFR-01 | Sec. 16 (5-layer cache table + Web App Manifest) | Sec. 18 (5-layer cache policy & TTL table) |
| **Analytics & Monitoring** | Covered in NFR-08 | Sec. 17 (5 tools + 13 Recharts admin widgets) | Sec. 19 (GA4, Search Console, Cloudflare, Sentry, Better Uptime + 13 widgets) |
| **Development Timeline** | Sec. 11 (4 weeks, 3 high-level phases) | Sec. 18 (4 weeks, day-by-day Days 1–28 tables) | Sec. 20 (5 weeks, dated milestone gates) |
| **Financial Proposal & Maintenance** | Sec. 12–14 (GHS 4,300; 50/50; GHS 500/yr; 3rd-party costs) | Sec. 19–20 (GHS 9,000; 50/50; 3 maintenance tiers; 3rd-party costs) | Sec. 21.1–21.3 (GHS 18,810 itemized across 5 workstreams; deposit/balance; 3 tiers; 3rd-party costs) |
| **Terms, Assumptions, Exclusions & Sign-Off** | Sec. 15–17 + Acceptance Table + 30-day validity | Sec. 20.1–20.5 (Assumptions, Exclusions, IP, Governing Law, Sign-Off Table, 30-day validity) | Sec. 21.4–21.5 (Assumptions, Exclusions, IP, Governing Law, Sign-Off Table) |

---

## 4. Cover Page Conventions & Visual / OOXML Styling Standard

### 4.1 Cover Page Layout Blueprint (SLB & TAHAT Standard)
1. **Top Brand Strip:** Embedded SectorFusion Enterprise logo (`word/media/image1.png`) — TAHAT adds the client logo alongside (`word/media/image2.png`).
2. **Prepared-By Eyebrow:** `PREPARED BY SECTORFUSION ENTERPRISE` (10–10.5pt bold muted slate `#64748B` or `#6B7280`).
3. **SFE Capability Tagline:** `Enterprise Software  |  Cloud Systems  |  Cybersecurity  |  Smart IoT Ghana` (10pt `#153D63`).
4. **Main Title Block:** Two-line uppercase title in 22–26pt bold:
   - `TECHNICAL PROPOSAL AND`
   - `REQUIREMENTS SPECIFICATION` (or `TECHNICAL & FINANCIAL PROPOSAL AND REQUIREMENTS SPECIFICATION`)
5. **Architecture Summary Strip:** Pipe-delimited system headline (e.g., `Full-Stack ESG & Academy Platform  |  CMS & Ad Campaign Engine  |  Event Registration, Payments & Verification`).
6. **Client Identification Block:** Client legal name (18–20pt bold) + subtitle / tagline + location (`Accra, Ghana — tslsustainability.com`).
7. **Document Control Metadata Table (2 columns: `Field | Detail`):**
   - `Document Reference`
   - `Version`
   - `Issue Date`
   - `Prepared For` (Client Name — Attention: Dr.-Ing. Shelter Lotsu)
   - `Prepared By` (SectorFusion Enterprise — Apiligu Asakiso, Chief Executive Officer)
   - `Development Investment` / `Total Fee`
   - `Payment Terms`
   - `Delivery Timeline`
   - `Standard Maintenance`
   - `Classification` (`Confidential — For Client Use Only`)

### 4.2 Exact OOXML Styling & Formatting Comparison

| Styling Attribute | BHR (`SFE-BRH-2026-001`) | SLB (`SFE-SLB-2026-002-R5`) | TAHAT (`SFE-THT-2026-001-R2`) — **Recommended Baseline** |
| :--- | :--- | :--- | :--- |
| **Generator / Author** | Word (`Apiligu Asakiso`) | Word / Script | Programmatic `python-docx` |
| **Page Dimensions** | US Letter (`8.5" x 11.0"`) | US Letter (`8.5" x 11.0"`) | US Letter (`8.5" x 11.0"`) |
| **Margins (T / B / L / R)** | `1.0" / 1.0" / 1.0" / 1.0"` | `1.0" / 1.0" / 0.7" / 0.7"` | `1.0" / 1.0" / 1.0" / 1.0"` |
| **Body Font & Size** | Times New Roman, 11–12pt (`#000000`) | Times New Roman, 9.5–12pt (`#374151`) | Calibri, 10–10.5pt (`#1F2937`) |
| **Heading 1 Style** | 20pt `#0F4761` | 18pt Bold `#1B2B6B` | 15pt Bold `#153D63` with bottom border `#153D63` |
| **Heading 2 Style** | 16pt `#000000` | 14pt Bold `#1B2B6B` | 12.5pt Bold `#B91C1C` (client accent contrast) |
| **Heading 3 Style** | 14pt Bold | 12pt Bold `#D4541A` | Inline bold `#153D63` |
| **Table Header Fill / Text** | Unshaded (`TableGrid`) | `#1B2B6B` fill / `#FFFFFF` bold | `#153D63` fill / `#FFFFFF` bold |
| **Zebra Row Fill** | None | `#FFFFFF` / `#F5F6FA` | `#FFFFFF` / `#F1F5F9` |
| **Total / Summary Row Fill** | None | `#FFFFFF` bold | `#E2E8F0` bold |
| **Table Borders** | Full `TableGrid` box | Full `#1B2B6B` box (`sz=6`), cell padding `80 dxa` T/B, `120 dxa` L/R | Clean horizontal-only: `top` & `insideH` `#CBD5E1` (`sz=4`), `bottom` `#153D63` (`sz=8`), no vertical lines |
| **Callout Box Styling** | None | None | 1x1 shaded callout table (`#FEF2F2` fill, `#B91C1C` bold lead-in) |
| **Running Header & Footer** | None | None | `different_first_page=True`; Header: `SectorFusion Enterprise \| Full Technical Proposal & Requirements Specification — [Client]`; Footer (2-col table): `Confidential — Ref: [Ref] \| [Client]` + `Page X of Y` |

### 4.3 Recommended Visual Adaptation for TSL Sustainability DOCX
Adopt **TAHAT's programmatic `python-docx` architecture** (Calibri 10pt `#1F2937` body, horizontal-only `#CBD5E1` table rules, `different_first_page=True` running headers/footers with `Page X of Y`, callout boxes, and underlined H1s) while substituting TSL Sustainability's ESG institutional palette for client-specific accents (retaining SFE Navy `#153D63` for SectorFusion agency headers/attribution or pairing with TSL Deep Forest Green / Emerald and Warm Gold for TSL tables and callouts).

---

## 5. SectorFusion Enterprise Company Profile & Team (Reference Docs vs. Verified Web)

### 5.1 Details Present Inside the 3 Reference DOCX Files
- **Entity Name:** SectorFusion Enterprise (SFE)
- **Authorized Signatory / Proposal Author:** **Apiligu Asakiso**, titled **Chief Executive Officer** across all three signatory blocks (BHR, SLB, TAHAT).
- **Document Taglines Used:**
  - TAHAT cover: *"Enterprise Software | Cloud Systems | Cybersecurity | Smart IoT Ghana"*
  - SLB back footer: *"Building Scalable Digital Infrastructure for Africa's Leading Organizations"*
- **Note on Team Rosters in Reference Proposals:** None of the three reference DOCX files included a dedicated multi-person project delivery team table; only Apiligu Asakiso appeared as authorized representative. For an enterprise engagement of TSL Sustainability & TSL Academy's scope, adding a dedicated **Delivery Team & Governance** section populated strictly with verified SectorFusion Enterprise personnel strengthens technical credibility.

### 5.2 Verified Public Team Roster (Cross-Referenced from `sectorfusionenterprise.com`)
Full source citations and company registration data (`REG: BN555610525`, `TIN: P0062456873`, Adjringanor, East Legon, Accra, `+233 24 690 4618`, `info@sectorfusionenterprise.com`) are documented in `docs/research/industry-and-vendor-research.md`. Verified personnel available for TSL project role mapping:
1. **Apiligu Asakiso** — Chief Executive Officer / Founder & Lead Solutions Architect (engagement sponsor, architecture, client delivery)
2. **Ahmed Abdul Karim** — Chief Technology Officer (software engineering lead)
3. **Hermas Songtaa Wasaal** — Information Security & Systems Specialist (security hardening, RLS, WAF, DNS/SPF/DKIM/DMARC)
4. **Fadlu Mohammed Haruna** — Solutions Architect & Embedded Systems Lead (API integrations, QR badge/check-in workflows)
5. **Bernard Bitian Jabituk** — Creative Director & Content Strategist (UI/UX, ESG visual language, certificate & badge templates)
6. **Abdul Basid Yakubu Kpaachi** — Client Onboarding, Documentation & Operations Coordinator (UAT coordination, admin training, handover docs)
7. **Basiru Habib** — Infrastructure & Field Deployment Technician (on-site hardware/event support if ever required)

---

## 6. Pricing Tables, Payment Schedules & Maintenance Tiers

### 6.1 Comparative Development Pricing Across Reference Proposals

| Engagement | Scope Tier | Timeline | Development Fee (GHS) | Pricing Structure | Payment Schedule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BlueRock Holdings (`SFE-BRH-2026-001`)** | Holding company corporate site (15 pages, Payload CMS, basic contact/email) | 4 Weeks | **GHS 4,300.00** | Lump-sum ("Included" across 11 line items) | 50% (GHS 2,150) Commencement / 50% (GHS 2,150) Completion |
| **SLB Consulting (`SFE-SLB-2026-002-R5`)** | 45+ pages, 18 services, 9 projects + Leaflet map, 35-block Page Builder, 5-type Publications, 27 Admin modules, 40-node RBAC | 4 Weeks | **GHS 9,000.00** | Lump-sum ("Included" across 22 line items) | 50% (GHS 4,500) Commencement / 50% (GHS 4,500) Completion |
| **TAHAT Global (`SFE-THT-2026-001-R2`)** | 35+ pages, Dual-Axis 6x7 IA, 35-block Page Builder, 27 Admin modules, 44-node RBAC + **4 B2B Engines (Catalog+Basket, RFQ Desk, Training Academy, Compliance Vault)** | 5 Weeks | **GHS 18,810.00** | **5 Itemized Workstreams** (see breakdown below) | GHS 5,000.00 Initial Deposit / GHS 13,810.00 Coterminous with Final Delivery |

### 6.2 TAHAT Global Itemized Workstream Breakdown (Model for TSL Financial Table)

| Workstream | Included Engineering Deliverables | Amount (GHS) | Share |
| :--- | :--- | ---: | ---: |
| 1. Discovery, ISS Strategy & UI/UX | Live-site audit remediation, copy architecture, wireframes & Design System | 2,810.00 | 14.9% |
| 2. Public Frontend & Page Builder | 35+ pages (6 Industries + 7 Services), Framer Motion & 35-block DnD Kit Page Builder | 5,200.00 | 27.6% |
| 3. B2B ISS Conversion Engines | Equipment Catalog + Quote Basket, Multi-Sector RFQ Desk, Training Academy, Compliance Vault & 5-Type Insights | 4,600.00 | 24.5% |
| 4. Admin Console, API & Database | 27-module Admin SPA, Node.js API, 18-table Supabase PostgreSQL + RLS, 44-node RBAC & 12 Email Templates | 3,800.00 | 20.2% |
| 5. Security, SEO, QA, Launch & Training | Cloudflare WAF/Turnstile, Technical SEO/JSON-LD, PWA, WCAG 2.1 AA, Lighthouse ≥90, Seeding & 2-Hr Training | 2,400.00 | 12.8% |
| **TOTAL** | **All 28 Master Deliverables** | **18,810.00** | **100%** |

### 6.3 Payment Terms & Tax Handling Patterns
- **Accepted Payment Channels (BHR):** Bank Transfer and Mobile Money (MTN / Telecel).
- **Tax Compliance Clause (TAHAT):** *"Statutory tax / 7.5% WHT Credit Certificate documentation handled per GRA 2026 rules."* (Important precedent for Ghanaian corporate clients deducting 7.5% services Withholding Tax under Ghana Revenue Authority rules.)
- **Late Payment & Non-Refundability (BHR):** Late payment beyond 7 days of completion may attract a delay fee (GHS 50/week in BHR); payments are non-refundable once the corresponding phase is completed.
- **Change Control (BHR):** Scope expansions during development require a formal Change Request with revised cost approval before execution.

### 6.4 Annual Maintenance & Support Plan Progression

| Tier | BHR (`Feb 2026`) | SLB (`May 2026`) | TAHAT (`Dec 2026`) | Standard SLA Inclusions (SLB / TAHAT Pattern) |
| :--- | :--- | :--- | :--- | :--- |
| **Standard** | GHS 500/yr *(1st 12 mos included)* | GHS 1,000/yr | GHS 1,200/yr | ≤8 content updates/mo; 5-day bug-fix SLA; security & dependency patches; Cloudflare rules; monthly uptime report; SSL renewal coordination; 30-day warranty; 48-hr email/WhatsApp support |
| **Professional** | — | GHS 2,200/yr | GHS 2,500/yr | ≤20 updates/mo; 2-day SLA; 2 new admin enhancements/yr; 5 new Page Builder blocks/yr; quarterly SEO/Search Console report; 24-hr priority support; bi-annual strategy call |
| **Enterprise** | — | GHS 4,000/yr | GHS 4,500/yr | Unlimited updates; same-day SLA; ≤30 hrs custom features/yr; weekly monitoring report; dedicated architect/account manager; monthly consultation |

### 6.5 Client-Owned Third-Party Infrastructure Table (Standard Out-of-Scope Pattern)
All three proposals include an explicit **Third-Party Costs (Client Responsibility)** schedule stating that SectorFusion Enterprise does not fund ongoing third-party SaaS subscriptions and all accounts are registered in the client's name:
- **Domain Name Renewal:** Client-owned (`GHS 200–350/year` if applicable).
- **Vercel Hosting:** Free Hobby tier at launch → `$20/month` Pro when scaling.
- **Cloudflare CDN/WAF:** Free tier at launch → `$20/month` Pro for advanced WAF/analytics.
- **Supabase PostgreSQL & Storage:** Free tier (500 MB DB) at launch → `$25/month` Pro for production scaling/PITR backups.
- **Email Service (Brevo / Resend):** Free tier at launch → `$9–$25/month` as transactional/newsletter volume grows.
- **Business Domain Email:** Existing client-owned domain mail (or `~$41.88/year` paid business email in SLB).
- **Monitoring:** GA4 (Free), Google Search Console (Free), Sentry (Free up to 5K errors/mo → `$26/mo`), Better Uptime (Free → `$7/mo`).
- **Required TSL Additions:** Payment gateway processing & payout fees (Paystack / Hubtel / Flutterwave / Stripe) and SMS credit bundles & carrier Sender ID fees (Arkesel / Hubtel SMS / mNotify / Twilio) must be explicitly added to this client-owned out-of-scope table.

---

## 7. Standard Terms, Assumptions & Out-of-Scope Clauses

### 7.1 Standard Client Assumptions (SLB & TAHAT Consolidated)
1. **Brand & Content Handover:** Logos, copy, photos, certificates, regulatory registrations, and team portraits provided within **3–5 working days** of kickoff.
2. **Email / SMTP Credentials:** Domain SMTP credentials provided by **Day 10–14** of the engagement.
3. **DNS Access:** Domain registrar/DNS access (`Name.com` / Cloudflare) provided prior to cutover (**Day 25–28**).
4. **Review SLA:** Client reviews and signs off UI/UX mockups and staging builds within **48 hours** to protect delivery timelines.
5. **Revision Cap:** One consolidated round of revisions per design deliverable.
6. **Language Scope:** English-only content for Phase 1 (with i18n-ready structure noted in BHR).

### 7.2 Standard Out-of-Scope / Exclusion Clauses
Across all three proposals, the following items are consistently excluded unless explicitly scoped in a Change Request or Phase 2:
- Ongoing third-party cloud, SaaS, domain, business email, payment gateway, and SMS subscription/transaction costs (all client-owned).
- Commercial photography, videography, or full original copywriting beyond audit remediation of existing site copy.
- Native iOS / Android mobile applications (PWA covers mobile installability).
- External ERP, accounting, or third-party CRM integrations (Phase 2).
- Independent legal counsel review of Privacy Policy (Ghana Data Protection Act, Act 843), Cookie Policy, and Terms of Use (compliant templates provided for client legal review).
- Development of other BlueRock Holdings subsidiary websites.
- **Important Delta for TSL:** BHR, SLB, and TAHAT all **excluded online payment gateway checkout**. For TSL Sustainability & TSL Academy, **configurable payment gateway integration (Paystack, Hubtel, Flutterwave, Stripe + Bank Transfer) and automated SMS/Email delivery ARE in-scope engineering deliverables**, while the **merchant accounts, KYC onboarding, per-transaction gateway commissions, and SMS/email usage credits remain strictly out-of-scope client responsibilities**.

### 7.3 Standard Legal & Commercial Protections
- **Intellectual Property:** Upon receipt of final payment, 100% of custom source code, database schemas, SQL migrations, design assets, and documentation transfer unconditionally to the client.
- **Confidentiality:** Strict protection of all client business data, attendee records, and credentials.
- **Portfolio Rights:** SectorFusion Enterprise may reference the client and showcase the platform in its portfolio unless the client opts out in writing.
- **Post-Launch Warranty:** 30-day warranty covering engineering defects arising directly from SFE's code (excluding third-party outages, client-introduced CMS edits, or external API changes).
- **Governing Law & Dispute Resolution:** Laws of the Republic of Ghana; good-faith mutual negotiation first, followed by arbitration under the **Ghana Arbitration Centre** rules.
- **Validity & Commencement:** Proposal valid for **30 days** from issue date; work commences within **3 business days** of signed acceptance and receipt of Instalment 1 deposit.

---

## 8. Deep Dive: TAHAT Global's Interactive Conversion, Training Enrolment & Contact Request Architecture (Adaptation Blueprint for TSL Academy)

Because the client referenced adapting TAHAT Global's interactive commercial, training enrolment, and inquiry/request mechanics for **TSL Sustainability & TSL Academy**, every relevant architectural and feature specification from `SFE-THT-2026-001-R2` is documented verbatim below alongside an explicit honesty check and TSL adaptation map.

### 8.1 Exact Features Extracted from TAHAT Global (`SFE-THT-2026-001-R2`)

1. **Safety Training & Open Enrolment Academy (Section 8.3, 6.1, 10, 11, 15, 16)**
   - **Public Routes:** `/training` (course catalog with delivery mode filters) and `/training/:slug` (course detail page with syllabus PDF, delivery modes: On-Site Corporate / Open Enrolment / Online, upcoming cohort dates, seat limits, and embedded seat-booking form).
   - **Admin Modules:** `Training Courses` (`/admin/training` — CRUD for courses, syllabus PDF, cohort dates, seat capacity, instructor info) and `Training Enrolments` (`/admin/enrolments` — individual and corporate registrations, cohort assignment, confirmation emails, CSV export).
   - **Database Schema:**
     - `training_courses`: `id, title, slug, delivery_mode, duration, syllabus_url, next_cohort_date, seat_limit, is_active` (RLS: Anon SELECT active; Auth full).
     - `training_enrolments`: `id, course_id, company_name, attendee_name, email, phone, seats, preferred_mode, status, created_at` (RLS: Anon INSERT only; Auth full).
     - Index: `idx_enrolments_course ON training_enrolments(course_id, status)`.
   - **Page Builder Dynamic & Conversion Blocks:** `training-cohorts` (live API feed with booking CTA) and `training-enrol-embed` (inline course seat-booking form embeddable on any page).
   - **Automated Email Notifications:** `T03 training-admin` (alerts Training Desk / `ops@`) and `T04 training-confirm` (acknowledgement to participant / HR coordinator).
   - **Analytics Widget:** Recharts widget tracking *"Training Enrolments by Course"*.

2. **Multi-Sector RFQ & Contact Request Desk (Section 8.2, 10, 11, 15, 16)**
   - **Public Route & Pre-Fill Mechanics:** `/request-quote` accepts query-param pre-selection (`/request-quote?service=:slug`) and auto-populates items from the persistent client-side Quote Basket.
   - **Structured Payload & Attachments:** Organization Name, Contact Person, Email, Phone, Industry Sector, Support Service Line(s), attached line items with quantities (`basket_jsonb`), site location, timeline, and BOQ/Tender file upload (`PDF/DOCX/XLSX <= 10 MB`, MIME/size validated server-side, stored in a private Supabase Storage bucket with signed admin download URLs).
   - **Spam & Abuse Protection:** Shared Zod validation (client + server), IP rate limiting (`3 req/IP/15 min`), and Cloudflare Turnstile server-side verification.
   - **Workflow & Admin Inbox:** `/admin/rfq-requests` (and `/admin/contact-submissions`) with workflow statuses (`New`, `Reviewing`, `Quoted`, `Won`, `Archived`), owner assignment, internal notes, reference codes (`ref_code`), and CSV export.
   - **Automated Email Notifications:** `T01 rfq-admin`, `T02 rfq-autoreply` (with unique reference code), `T05 contact-admin`, `T06 contact-autoreply`.

3. **Filterable Catalog + Persistent Quote Basket (Section 8.1, 11, 15)**
   - **URL-Synced Filtering:** Category, industry, and search filters synced to URL query parameters via React Router `useSearchParams` (shareable URLs).
   - **Persistent Client State:** `"Add to Quote Basket"` saves selected items and quantities in `localStorage` and transfers them directly into `/request-quote` for consolidated submission.

4. **Promotional Spotlight, Hero Carousel, Events Countdown & Conversion Blocks (Section 7, 10, 11)**
   - **Hero Carousel (`/admin/carousel`):** Admin-managed homepage slides with background image/video, headline, subheadline, badge, dual CTAs, overlay opacity, and ordering.
   - **Events Module (`/events`, `/admin/events`):** Workshops, exhibitions, and webinars with **countdown display**, compact/full card layouts, and direct registration links.
   - **Page Builder Conversion & Visual Blocks:** `banner-cta` (full-width overlay CTA banner), `catalog-spotlight`, `training-cohorts`, `rfq-form-embed`, `training-enrol-embed`, `newsletter-signup` (double opt-in + sector-segmented Brevo campaigns), backed by instant Cloudflare cache purge on publish.

### 8.2 Scope Verification Note (Honesty Check)
TAHAT Global's DOCX (`SFE-THT-2026-001-R2`) specifies **Hero Carousel slides, Events with countdown timers, Dynamic Spotlight/Conversion Page Builder blocks, the Safety Training & Open Enrolment Academy, and the Multi-Sector RFQ / Contact Request Desk**. It does **not** contain a standalone multi-placement promotional pop-up/slide-in `ad_campaigns` engine or online payment gateway checkout. Those capabilities are purposeful **Phase 1 extensions engineered specifically for TSL Sustainability & TSL Academy** on top of the TAHAT architectural foundation.

### 8.3 TAHAT-to-TSL Architectural Adaptation Matrix

| TAHAT Global Foundation (`SFE-THT-2026-001-R2`) | TSL Sustainability & TSL Academy Target Implementation (`SFE-TSL-2026-001`) |
| :--- | :--- |
| **Hero Carousel + `banner-cta` + Events Countdown** | Upgraded into a full **Interactive Ad & Campaign Engine (`ad_campaigns`)** supporting 5 configurable placements (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`), theme variants (`emerald`, `gold`, `slate`, `urgent`), live countdown timers, page-level targeting (`target_pages`), schedule windows (`starts_at`/`ends_at`), and safe RPC impression/click analytics (`track_ad_event`). |
| **Safety Training Academy (`training_courses` + `training_enrolments`)** | Evolved into **TSL Academy (`academy_programs`, `events`, `event_registrations`)** with individual & corporate group bookings, automatic early-bird/seasonal pricing (e.g., GHS 7,500 regular → GHS 5,000 seasonal) and group discounts (e.g., 10% off 3+ delegates = GHS 4,500 each), replacing external `preregistration.online` links. |
| **Offline RFQ / No Payment Gateway** | Adds **Modular Payment Gateway Abstraction** (Paystack Ghana primary, Hubtel, Flutterwave, Stripe, plus Bank Transfer / Corporate Invoice) with admin-configurable credentials (server-side protected) and automatic receipt/registration confirmation. |
| **RFQ Desk + Contact Submissions** | Adapted into **Unified ESG Advisory, Assurance, Academy Training & Sponsorship Inquiry Desk (`inquiries`)** capturing `source_page` and `ad_campaign_id` attribution, workflow statuses (`new`, `in_progress`, `resolved`, `archived`), and assignee routing. |
| **Nodemailer SMTP + Brevo Auto-Fallback (Email Only)** | Upgraded into **Modular Multi-Channel Notification Engine** supporting configurable **Email** (Brevo, Resend, Custom SMTP with authenticated `tslsustainability.com` SPF/DKIM/DMARC) AND **SMS** (Arkesel, Hubtel SMS, mNotify, Twilio) with delivery logging. |
| **Static Compliance & Resource Downloads** | Extended with **Physical Attendee Name Badge Designer (`badge_templates`)** (print-ready with QR check-in codes) and **Verifiable Digital Certificate Engine (`certificate_templates`)** backed by public `verify_certificate(cert_code)` RPC verification. |
| **Page Builder + Static Cache Purge** | Powered by **100% CMS-managed `cms_sections` + `site_settings` with Supabase Realtime live propagation**, plus PostgreSQL hybrid full-text + trigram search (`search_tsl_content`), AI-discovery endpoints (`/llms.txt`, `/sitemap.xml`, `/.well-known/mcp.json`, `/.well-known/ucp.json`), and scheduled maintenance/downtime banners. |

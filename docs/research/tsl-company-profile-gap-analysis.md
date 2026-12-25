# TSL Sustainability Official Company Profile vs. Web Platform Gap Analysis

**Document Type:** Forensic Content, Database, and Platform Alignment Audit  
**Prepared For:** TSL Sustainability Leadership & SectorFusion Engineering Team  
**Source Benchmark:** Official 24-Page TSL Sustainability Company Profile (PDF)  
**Audit Target:** Live Codebase (`src/`, `api/`, `supabase/migrations/001`–`012`) & Supabase Project `wkrgdrzqiwspcmsaodcm`  
**Audit Scope:** Read-only forensic inspection (zero application code or live database modifications performed)

---

## 1. Executive Summary & Audit Methodology

This report compares the newly received 24-page Official TSL Sustainability Company Profile against the current web application codebase, administrative CMS configuration, and PostgreSQL schema/seed state. While the current web platform is technically stronger than the static company profile in regulatory specificity (Ghana ICAG 2027/2028 IFRS S1/S2 roadmap, ISSB Training Partner designation, ISSA 5000 limited assurance, live event registration, and QR certificate verification), the newly issued official profile introduces **critical institutional updates** that now conflict with or are absent from the live platform.

### Top-Line Findings by Priority

| Priority | Category | Headline Finding | Execution Path |
| :--- | :--- | :--- | :--- |
| **P0** | Operational Prerequisite | Supabase project `wkrgdrzqiwspcmsaodcm` is currently unreachable (`NXDOMAIN` / pooler tenant not found), consistent with a paused project. Must be restored before applying CMS or migration updates. | Supabase Dashboard |
| **P0** | Official Contact Details | Live site displays `+233 (0) 535 065 476` and `+233 (0) 555 551 917`. Official profile specifies **three** lines: `+233 244 641 447`, `+233 (0) 302 720 629`, and `+233 (0) 53 506 5476` (omitting `555 551 917`). Schema only supports 2 phone columns. | `/admin/cms?tab=settings` + small schema/UI update for 3rd line |
| **P0** | Official Leadership Team | Live site lists 4 members (including 2 absent from the new profile: Ms. Hilda Sowah and Mr. MacDonald Bubuama). Official profile establishes an **8-member leadership and specialist team** including CFO, CCO, Fractional COO, and 3 ESG specialists. | `/admin/cms` (`about/team`) + portrait uploads & bio confirmation |
| **P1** | New Sector Verticals & Services | Two headline sector verticals in the profile — **Electricity & Power Sector** and **Agriculture Sector** — plus **Governance, Ethics & Compliance** and expanded **ESIA / DEI / HSE / Water-Waste-Biodiversity** scopes are absent from `services` and `academy_programs`. | `/admin/services` & `/admin/academy` (CMS-only) + minor icon/vertical list update |
| **P1** | Impact Platforms & Climate Financing | **Climate Action Projects & Impact Financing** (4 sub-programs) and the **Africa Climate Forum 2026** roundtable are absent from the platform. | `/admin/services`, `/admin/events`, `/admin/cms` |
| **P1** | Founder's Message, Vision, Mission & Why Choose Us | Official **Founder's Letter** (Dr. Ing. Shelter Lotsu), formal **Vision & Mission**, **4 Commitment Pillars**, **5 Why Choose Us Pillars**, **EU Taxonomy & SDG** references, and pan-African overview are missing or only partially reflected. | `/admin/cms` + small `AboutPage.tsx` enhancement for Founder's Message & Guiding Principles cards |
| **P1** | Partners, Clients & Sponsors | Live `partners_sponsors` table holds only **5 records** (0 logos). **Zero of the 21 official Partners & Clients** on profile p.21 exist in `partners_sponsors`, and **9 institutions** do not appear anywhere on the site. Legacy ministry name `MESTI` must be updated to `MEST`. Schema lacks a dedicated `client` tier. | Small migration (`client` tier) + `/admin/partners` logo & record uploads |
| **P2** | Brand Lockup & Visual Assets | Platform uses legacy crimson/navy/green circular logo (`tsl-logo.webp`) inside circular `rounded-full object-cover` slots. New official `TSL SUSTAINABILITY™` deep green + navy lockup, 8 portraits, 21 partner logos, and new summit photos require asset rollout and logo container adjustment. | `/admin/cms`, `/admin/partners`, `/admin/certificates`, `/admin/events` + Navbar/Footer logo aspect polish |
| **KEEP** | Website Competitive Strengths | Retain ISSB Training Partner positioning, ICAG 2027/2028 roadmap, ISSA 5000 practice, GHG operational guidance, Academy tuition/cohort commerce, QR certificate registry, 24 careers, and AI/MCP discovery endpoints. | Preserve and cross-link |

### Database Verification & Connectivity Note

During this audit, read-only connectivity tests were executed against every Supabase endpoint configured in `.env.local`:

- **PostgREST Data API:** `https://wkrgdrzqiwspcmsaodcm.supabase.co/rest/v1/` returned `NXDOMAIN` on both local DNS and public resolvers (`8.8.8.8` and `1.1.1.1`).
- **Direct PostgreSQL:** `db.wkrgdrzqiwspcmsaodcm.supabase.co:5432` returned `ENOTFOUND`.
- **Supavisor Session & Transaction Poolers:** `aws-1-eu-central-1.pooler.supabase.com:5432` and `:6543` responded with `(ENOTFOUND) tenant/user postgres.wkrgdrzqiwspcmsaodcm not found`.

This network signature indicates that Supabase project `wkrgdrzqiwspcmsaodcm` is currently paused or suspended. Accordingly, the database state audited below reflects the complete authoritative schema and idempotent seed state defined across `supabase/migrations/001_initial_schema.sql` through `012_venue_self_checkin.sql`, verified against `src/context/CmsContext.tsx`, `scripts/media-url-map.json`, and all public/admin React modules. Once the Supabase project is restored, engineers should run a read-only diff against live `site_settings`, `cms_sections`, `services`, `academy_programs`, and `partners_sponsors` to capture any post-seed edits made by staff in `/admin` prior to executing updates.

---

## 2. Detailed Area-by-Area Forensic Audit

### 2.1 Contact Details, Office Address & Telephone Numbers (P0 — Critical)

#### Current Codebase & Database State
- **Primary Database Record (`public.site_settings`, Migration `004_seed_real_content.sql`):**
  - `org_name`: `TSL Sustainability`
  - `tagline`: `Tomorrow's Prosperity, Today's Responsibility`
  - `primary_email`: `info@tslsustainability.com`
  - `support_phone`: `+233 (0) 535 065 476`
  - `secondary_phone`: `+233 (0) 555 551 917`
  - `address`: `HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana`
  - `social_links.academy_contact_email`: `u.abiba@tslsustainability.com`
- **Additional Database Records Embedding Legacy Phone Numbers:**
  - `cms_sections` (`about/overview` items; `contact/office_and_verticals` items): lists `+233 (0) 535 065 476 / +233 (0) 555 551 917`.
  - `events.contact_phones` across all 4 seeded events (`004_seed_real_content.sql`): `["+233 (0) 535 065 476", "+233 (0) 555 551 917"]`.
  - `notification_templates` (`011_enterprise_templates_partners_observability.sql`): `event_registration_confirmed` and `event_reminder` hardcode `+233 (0) 535 065 476` and `HSE No.2 Sunflower Lane...`.
- **Hardcoded Frontend / API Fallbacks:**
  - `src/context/CmsContext.tsx` (lines 45–47), `src/pages/public/ContactPage.tsx` (lines 436–440), `src/pages/public/AboutPage.tsx` (lines 126, 138, 622), `src/components/shared/InvoiceModal.tsx` (lines 259–261), `src/components/ads/AdCampaignEngine.tsx` (line 249), `src/lib/seo.ts` (lines 155–159), `src/pages/public/PrivacyPolicyPage.tsx` (lines 25–28), `src/pages/public/AccessibilityStatementPage.tsx` (line 48), and `src/pages/public/CareersPage.tsx` (line 306).
- **Schema Limitation:** `public.site_settings` (`001_initial_schema.sql`, lines 93–94) provides only **two** phone fields (`support_phone`, `secondary_phone`). Consequently, `Footer.tsx`, `ContactOfficeCard.tsx`, `AboutPage.tsx`, `CmsManager.tsx` (`/admin/cms?tab=settings`), `api/llms.ts`, and `api/mcp.ts` can store and display at most two telephone numbers.

#### Official Company Profile Specification (p.22 & p.24)
- **Address:** `House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra`
- **Official Telephone Lines (3 numbers):**
  1. `+233 244 641 447` *(completely absent from codebase and database)*
  2. `+233 (0) 302 720 629` *(Accra landline — completely absent from codebase and database)*
  3. `+233 (0) 53 506 5476` *(same line as current `+233 (0) 535 065 476`, standardized spacing)*
- **Email:** `info@tslsustainability.com` *(matches)*
- **Website:** `www.tslsustainability.com` *(matches)*
- **Omitted Number:** `+233 (0) 555 551 917` does not appear in the official profile.

#### Recommendations & Implementation Path
1. **Confirm Disposition of `+233 (0) 555 551 917`:** Confirm with TSL management whether `+233 (0) 555 551 917` has been retired or remains dedicated to TSL Academy workshop coordination.
2. **Immediate Update (No Code Change):**
   - In `/admin/cms?tab=settings` (`site_settings`), standardize `address` to `House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana` and update `support_phone` (`+233 244 641 447`) and `secondary_phone` (`+233 (0) 302 720 629`) or `+233 (0) 53 506 5476`.
   - In `/admin/cms`, update `about/overview` and `contact/office_and_verticals` `items` to list all three official telephone numbers.
   - In `/admin/events`, update `contact_phones` JSON arrays across active events (`ifrs-s1-s2-preparers-workshop-dec-2026`, `ifrs-scope-1-2-virtual-clinic-jan-2027`).
   - In `/admin/templates`, update the footer phone and address strings in `event_registration_confirmed` and `event_reminder`.
3. **Small Schema & UI Enhancement (Recommended P0 Follow-Up):**
   - Add `tertiary_phone text` to `public.site_settings` (or store a 3rd phone key in `site_settings.social_links` if avoiding a column addition), add the third input to `CmsManager.tsx` (`/admin/cms?tab=settings`), and render all three phone numbers in `Footer.tsx`, `ContactOfficeCard.tsx`, `AboutPage.tsx`, `MaintenanceGate.tsx`, `InvoiceModal.tsx`, `api/llms.ts`, and `api/mcp.ts`.
   - Replace hardcoded `+233 (0) 555 551 917` and `HSE No.2` fallbacks across `CmsContext.tsx`, `ContactPage.tsx`, `AboutPage.tsx`, `AdCampaignEngine.tsx`, `InvoiceModal.tsx`, `seo.ts`, `PrivacyPolicyPage.tsx`, and `AccessibilityStatementPage.tsx`.

---

### 2.2 Leadership & Official Team Roster (P0 — Critical)

#### Current Codebase & Database State
- **Database (`cms_sections`, `page_slug = 'about'`, `section_key = 'team'`) & Code Fallback (`AboutPage.tsx`, lines 41–68):** Currently publishes **4 team members**:
  1. `Dr. Ing. Shelter Lotsu` — `Founder, CEO & ESG and Sustainability Specialist` (`team/dr-lotsu.webp`)
  2. `Ms. Abiba Nibalanaa Umar` — `Executive Assistant` (`team/abiba.webp`, email `u.abiba@tslsustainability.com`)
  3. `Ms. Hilda Sowah` — `Event Manager & Executive Assistant` (`team/hilda.webp`)
  4. `Mr. MacDonald Bubuama` — `Media & Communications Consultant` (`team/bubuama.webp`)
- **Cross-System References:**
  - `api/_lib/staffDirectory.ts` reads directly from `cms_sections (about/team)` plus active staff `user_profiles` and feeds `/llms.txt`, `/llms-full.txt`, and `/api/mcp` (`list_leadership_and_staff` tool and `tsl://organization/leadership-and-staff` resource).
  - `src/pages/public/ArticleDetailPage.tsx` (lines 31–46) maps author portraits strictly for `lotsu`, `bubuama`, `abiba`, and `hilda`.
  - `news_articles` (`004_seed_real_content.sql`) attributes the 2025 Summit Highlights article to `Mr. MacDonald Bubuama`.
  - `events` (`esg-roundtable-breakfast-march-2026` speakers JSON) lists `Mr. Emmanuel Zinsu` under his prior external affiliation (`Technical Partner, HPC AG (Germany)`).
  - `certificate_templates` (`011_enterprise_templates_partners_observability.sql`) and `CertificatesManager.tsx` (lines 132–145) default to two signatories: `Dr.-Ing. Shelter Lotsu` and `Ms. Abiba Nibalanaa Umar`.
- **Frontend Grid Compatibility:** `AboutPage.tsx` (line 332) renders `team` in a `sm:grid-cols-2 lg:grid-cols-4` layout with uniform `aspect-[4/5]` portraits and a native `<dialog>` profile modal (`LeadershipProfileDialog.tsx`). Eight members will render in two balanced rows of four without layout changes.

#### Official Company Profile Specification (p.10–11 — 8 Official Team Members)

| # | Official Name | Official Role (Company Profile) | Current Site Status | Required Action |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Dr. Ing. Shelter Lotsu** | CEO, TSL Sustainability Ltd. *(Founder & CEO on p.6–7)* | Present (`Founder, CEO & ESG and Sustainability Specialist`) | Retain Founder & CEO title; refresh portrait to match formal profile portrait |
| 2 | **Mr. Henry Lotsu** | Chief Financial Officer | **Missing** | Add to `about/team`, upload portrait, obtain executive bio |
| 3 | **Mr. Dyson Jumpah** | Chief Compliance Officer | **Missing** | Add to `about/team`, upload portrait, obtain executive bio |
| 4 | **Dr. Alemu H. Girmisso** | (Fractional) Chief Operating Officer | **Missing** | Add to `about/team`, upload portrait, obtain executive bio |
| 5 | **Mr. Paul K. Ocran** | ESG Specialist | **Missing** | Add to `about/team`, upload portrait, obtain executive bio |
| 6 | **Mr. Emmanuel Zinsu** | ESG & Sustainability Expert | **Missing from team** *(listed as HPC AG speaker in March 2026 event)* | Add to `about/team`, upload portrait, obtain bio; leave historical 2026 event speaker record intact |
| 7 | **Angel Mgawe** | ESG & Sustainability Expert | **Missing** | Add to `about/team`, upload portrait, obtain executive bio |
| 8 | **Ms. Abiba Umar** | Executive Assistant | Present as `Ms. Abiba Nibalanaa Umar` | Confirm whether to shorten display name to `Ms. Abiba Umar` or retain middle name; keep `u.abiba@tslsustainability.com` |
| — | *Ms. Hilda Sowah* | *Event Manager & Executive Assistant* | Present on live site; **absent from profile** | Confirm with TSL management before removing from `about/team` |
| — | *Mr. MacDonald Bubuama* | *Media & Communications Consultant* | Present on live site; **absent from profile** | Confirm with TSL management before removing from `about/team` (preserve historical article byline unless directed otherwise) |

#### Recommendations & Implementation Path
1. **Immediate Update (No Code Change — `/admin/cms` -> Page: `About` -> Section: `team`):**
   - Upload portrait images for all 6 newly added team members (plus updated portraits for Dr. Lotsu and Ms. Umar if desired) to Supabase Storage (`tsl-media/team/`).
   - Update `cms_sections (about/team).items` via **Raw JSON mode** in `/admin/cms`. Updating this single row automatically synchronizes `/about`, `/llms.txt`, `/llms-full.txt`, and `/api/mcp`.
2. **Admin CMS Usability Finding (Small UI Enhancement):**
   - In `CmsManager.tsx` (lines 565–605), the visual **Structured Cards** mode only exposes `title/name`, `subtitle/role`, `description/body`, and `url/href`. The fields `bio`, `photo_url`, and `email` used by `AboutPage.tsx` and `LeadershipProfileDialog.tsx` are preserved only in `extra` and cannot be edited visually without switching to **Raw JSON mode**. Adding `bio`, `photo_url` (`AdminImageUploader`), and `email` fields for `about/team` (or a dedicated Team Editor view) will prevent non-technical staff from breaking JSON formatting.
3. **Codebase Fallback Hygiene:** Update `VERIFIED_TEAM` in `AboutPage.tsx` and `resolveAuthorPortrait()` in `ArticleDetailPage.tsx` once TSL confirms the 8-member roster and supplies 2–3 sentence executive biographies (without biographies, `LeadershipProfileDialog.tsx` falls back to generic placeholder copy).

---

### 2.3 Core Advisory Services & New Sector Verticals (P1 — High Impact)

#### Side-by-Side Comparison: 9 Live Services vs. 8 Official Company Profile Services

| Company Profile Core Service (p.14–17) | Current Live DB Service (`public.services`) | Coverage Assessment & Specific Gaps |
| :--- | :--- | :--- |
| **1. ESG Strategy and Advisory** (GRI, SASB, TCFD, IFRS S1 & S2; risk/opportunity assessments; gap analysis/action planning; IFRS Sustainability Reporting Gap Assessment & implementation) | `esg-strategy-crafting` (*ESG Strategy Crafting*) | **Partial Match.** Current record covers board ESG strategy and ERM integration, but omits explicit references to **GRI, SASB, TCFD**, and **IFRS Sustainability Reporting Gap Assessment & Action Planning**. |
| **2. ESG Reporting and Disclosure** (data collection/validation/analysis; sustainability/ESG reports; GRI/TCFD/SASB/IFRS S1 & S2; stakeholder transparency) | `esg-sustainability-reporting-ifrs-s1-s2` (*ESG & Sustainability Reporting*) + `esg-performance-metrics-data-systems` | **Strong Match.** Already covers IFRS S1/S2, GRI, materiality, and data controls. Enrich `standard_framework` and copy to include **TCFD** and **SASB** explicitly. |
| **3. Sustainability Training & Capacity Building** (6 Training Focus Areas + 4 Formats: Workshops & Seminars; Webinars & Masterclasses; Custom In-House Training; Executive Leadership Programs) | `corporate-esg-ifrs-training-academy` (*Corporate ESG & IFRS Training — TSL Academy*) + 6 `academy_programs` | **Partial Match (3 Focus Areas Missing).** Live site excels on IFRS S1/S2, Carbon Accounting, Assurance, Governance, Green Finance, and Supply Chain, but does **not** list training modules for: **(a) Water, Waste, and Biodiversity Management**, **(b) Health, Safety & Environmental (HSE) Management**, or **(c) Energy Efficiency & Renewable Transitions**. |
| **4. Climate Change & Environmental Management** (Carbon footprint & net-zero planning; ESIA; sustainable resource management & waste reduction; climate adaptation & resilience) | `scope-1-2-ghg-accounting-transparency` (*Scope 1 & Scope 2 GHG Accounting*) | **Partial Match (Scope Too Narrow).** Current listing is highly specialized on Scope 1 & 2 GHG accounting under IFRS S2, but omits **Environmental & Social Impact Assessments (ESIA)**, **net-zero planning**, **waste/resource management**, and **climate adaptation & resilience**. |
| **5. Electricity & Power Sector** *(NEW SECTOR VERTICAL)* — Utilities, IPPs, regulators; ESG Gap/Maturity Assessment; Sustainability Strategy aligned to SDG 7 & SDG 13; customized energy/green finance/climate resilience training; community social license; GRI/SASB/TCFD reporting | **None** | **Complete Gap.** No service page exists for Electricity & Power. `VERIFIED_INDUSTRY_VERTICALS` (`engageUtils.ts`) only lists generic `"Energy"`. |
| **6. Agriculture Sector** *(NEW SECTOR VERTICAL)* — Agribusinesses, cooperatives, policymakers; farm-to-market Sustainability Gap Assessment; Responsible Sourcing & Supply Chain Traceability; ESG & regenerative agriculture training; Human Rights & Fair Labor Audits; Rainforest Alliance, Fairtrade, and GRI agriculture certification support | **None** | **Complete Gap.** No service page exists for Agriculture. Furthermore, `"Agriculture"` is completely absent from `VERIFIED_INDUSTRY_VERTICALS` on the `/contact` RFP dropdown (`engageUtils.ts`, lines 11–24). |
| **7. Social Impact & Community Engagement** (Social impact assessments & monitoring; community development & empowerment; DEI program design) | `stakeholder-collaboration-governance` (*Stakeholder Collaboration & Governance*) | **Partial Match.** Current service covers stakeholder mapping and dialogue protocols, but does not mention **Social Impact Assessments (SIA)**, **community development & empowerment**, or **Diversity, Equity, and Inclusion (DEI) program design**. |
| **8. Governance, Ethics & Compliance** (Governance structure & policy development; ethical supply chain management; anti-corruption, compliance, and integrity frameworks) | Split partially across `esg-strategy-crafting` and `supply-chain-sustainability` | **Missing Dedicated Practice.** No standalone service covers **anti-corruption**, **compliance and integrity frameworks**, or **governance policy architecture**. |
| *Not separated in PDF (Website Strengths — KEEP)* | `limited-assurance-audit-readiness` (ISSA 5000), `green-finance-counsel`, `supply-chain-sustainability`, `esg-performance-metrics-data-systems` | **Keep & Preserve Slugs.** These are high-demand commercial practices with existing SEO URLs and RFP links. Do not delete or break their slugs. |

#### Recommendations & Implementation Path
1. **Immediate CMS Additions & Refinements (No Code Change — `/admin/services`):**
   - **Add 4 New Published Services** in `public.services`:
     1. `electricity-power-sector-esg` — *Electricity & Power Sector ESG Advisory* (Category: `Sector Verticals`, Frameworks: `SDG 7 / SDG 13 / GRI / SASB / TCFD / IFRS S1 & S2`).
     2. `agriculture-sector-sustainability` — *Agriculture Sector Sustainability & Certification Advisory* (Category: `Sector Verticals`, Frameworks: `Rainforest Alliance / Fairtrade / GRI Agriculture / Human Rights Due Diligence`).
     3. `governance-ethics-compliance` — *Governance, Ethics & Compliance Advisory* (Category: `Governance & Risk`, Frameworks: `Corporate Governance / Anti-Corruption / Ethical Supply Chain`).
     4. `climate-action-projects-impact-financing` — *Climate Action Projects & Impact Financing* (Category: `Climate & Impact Finance`, covering the 4 sub-pillars from Profile p.19 — see Section 2.4).
   - **Expand 4 Existing Services** (preserving their existing URL slugs for SEO):
     1. `esg-strategy-crafting`: Add GRI, SASB, TCFD, and IFRS Sustainability Reporting Gap Assessment deliverables.
     2. `esg-sustainability-reporting-ifrs-s1-s2`: Add TCFD and SASB explicitly alongside IFRS S1/S2, GRI, and ICAG Roadmap.
     3. `scope-1-2-ghg-accounting-transparency`: Broaden scope (or pair with a dedicated Climate & Environmental Management practice) to include Net-Zero Planning, ESIA, Resource & Waste Management, and Climate Adaptation & Resilience.
     4. `stakeholder-collaboration-governance`: Expand title/deliverables to include Social Impact Assessments & Monitoring, Community Development & Empowerment, and DEI Program Design.
2. **Immediate TSL Academy Catalogue Expansion (No Code Change — `/admin/academy`):**
   - Add 3 new published programmes in `public.academy_programs` so the catalogue covers all **6 official Training Focus Areas** from Profile p.15:
     - `water-waste-biodiversity-management` (*Water, Waste & Biodiversity Management*)
     - `hse-management-sustainability` (*Health, Safety & Environmental (HSE) Management*)
     - `energy-efficiency-renewable-transitions` (*Energy Efficiency & Renewable Transitions*)
   - Update `cms_sections (academy/offerings_and_reasons)` and `corporate-esg-ifrs-training-academy` to reflect the **4 official delivery formats** (Workshops & Seminars, Webinars & Masterclasses, Custom In-House Training, Executive Leadership Programs) alongside the Academy's Technical Memos and Research Findings.
3. **Small Code Enhancements (Recommended P1 Polish):**
   - Update `VERIFIED_INDUSTRY_VERTICALS` in `src/components/sections/engage/engageUtils.ts` (lines 11–24) and the hardcoded `"twelve sector verticals"` text in `src/pages/public/ContactPage.tsx` (line 969) to explicitly include **Electricity & Power** and **Agriculture & Agribusiness**.
   - Extend `ServiceIcon` in `src/components/ui/DataDisplay.tsx` (lines 239–285) with `Zap` (Electricity & Power) and `Sprout` (Agriculture) so new vertical cards display distinct icons rather than defaulting to `Compass`.
   - Review `HomePage.tsx` (line 76: `const featuredServices = services.slice(0, 6);` and line 93 fallback `services.length || 9`) to decide whether `HomePage` should filter by `is_featured` (`services.filter((s) => s.is_featured).slice(0, 6)`) rather than taking the first 6 by `sort_order` unconditionally — note that today `HomePage.tsx` ignores `service.is_featured` and strictly slices the first 6 records!

---

### 2.4 Our Impact Platforms & Flagship Convenings (P1 — High Impact)

#### Current Codebase & Database State
- **Platform 1 — ESG Summits, Conferences & Roundtables:**
  - `events` and `cms_sections (home/summit_showcase)` showcase the *1st Africa Global ESG & Sustainability Reporting Summit (1–2 September 2025, Mövenpick Ambassador Hotel Accra)* and the *ESG & Sustainability Roundtable Breakfast Meeting (24 March 2026, Labadi Beach Hotel)*.
  - **Gap:** Zero mention of the **Africa Climate Forum 2026 / Mobilising Public-Private Action Towards Climate** roundtable featured on p.20 of the Company Profile.
- **Platform 2 — Webinars & Thematic Workshops:**
  - Covered structurally on `/academy` and `/events`, but the four thematic webinar focus tracks from p.19 (**Climate finance, Sustainable procurement, Green innovation, Corporate transparency**) are not enumerated.
- **Platform 3 — Climate Action Projects & Impact Financing:**
  - **Completely absent** across all pages, services, and CMS sections. None of the four pillars appear anywhere in the codebase or database:
    1. Climate Action Fund Initiatives
    2. Project Preparation and Impact Financing
    3. Sustainable Infrastructure and Energy Projects
    4. Community Resilience and Adaptation Programs

#### Architectural Finding on Adding New CMS Sections
Inspecting `HomePage.tsx` (lines 58–70) and `AboutPage.tsx` (lines 147–156) confirms that both pages look up **explicit, hardcoded `section_key` identifiers** via `getSection(pageSlug, sectionKey)`. Creating a brand-new `section_key` (such as `home/impact_platforms` or `about/founder_message`) in `/admin/cms` will store it in PostgreSQL, but **it will not appear on the public frontend until a corresponding JSX render block is wired into the page component**.

#### Recommendations & Implementation Path
1. **Immediate (No Code Change):**
   - Publish `climate-action-projects-impact-financing` via `/admin/services` covering all four sub-initiatives so prospective DFIs, ministries, and project sponsors immediately discover this capability via `/services`, site search, `/llms.txt`, and `/api/mcp`.
   - Add the **Africa Climate Forum 2026** convening to `/admin/events` (status `completed` or `published`, pending exact date confirmation from TSL) and upload official photographs to `/admin/content?tab=gallery`.
   - Update `home/summit_showcase` and `events/hero` in `/admin/cms` to reference all three Impact Platforms and the four webinar themes.
2. **Small UI Enhancement (P1):**
   - Add a CMS-backed 3-column **Our Impact Platforms** section (`home/impact_platforms`) on `HomePage.tsx` (or `AboutPage.tsx`) rendering structured cards for (1) ESG Summits, Conferences & Roundtables, (2) Webinars & Thematic Workshops, and (3) Climate Action Projects & Impact Financing with direct CTAs to `/events`, `/academy`, and `/services/climate-action-projects-impact-financing`.

---

### 2.5 Founder's Message, Corporate Overview, Guiding Principles & Why Choose Us (P1 — High Impact)

#### Current Codebase & Database State vs. Company Profile

| Profile Element | Current Website & DB State | Official Company Profile Specification | Gap & Required Update |
| :--- | :--- | :--- | :--- |
| **Tagline** (p.1, p.21) | `"Tomorrow's Prosperity, Today's Responsibility"` (`site_settings.tagline`, `HomePage.tsx`, `AboutPage.tsx`) | `"Tomorrow's Prosperity, Today's Responsibility"` | **Aligned.** Retain verbatim. |
| **Welcome & Company Overview** (p.3, p.8–9) | `home/hero` and `about/overview` position TSL narrowly as an Accra-based IFRS S1/S2 advisory & training firm. | Distinguished **indigenous ESG consulting & training firm across Africa** going *"beyond consultancy—we create innovative learning platforms, lead impactful projects, and forge partnerships that accelerate meaningful change."* | **Update in `/admin/cms`** (`home/hero`, `about/overview`) to establish continental positioning while retaining Ghana/Accra headquarters proof. |
| **Motto** (p.5) | Absent. | *"We embed sustainability at every level, recognizing it as a lever for economic growth, talent development, and meaningful social impact."* | **Add via `/admin/cms`** (featured pull-quote on `about/overview` or `home/hero`). |
| **Founder's Portrait & Message** (p.6–7) | Absent. Dr. Ing. Shelter Lotsu appears only in a 4-card team grid with a 2-sentence bio. | Full formal letter from **Dr. Ing. Shelter Lotsu (Founder & CEO, TSL Sustainability Ltd.)** with executive portrait on blending global standards with indigenous insights across Africa. | **Small UI enhancement (`AboutPage.tsx`)**: wire a dedicated `about/founder_message` CMS section with portrait + full letter prose. |
| **Vision** (p.12) | **Completely absent** from website and database. | *"To be Africa's most trusted and innovative ESG consulting firm, driving sustainable business transformation, fostering transparency, and advancing a resilient and equitable future."* | **High-priority addition.** Add to `about/mission_approach` immediately; render dedicated Vision & Mission blocks on `/about`. |
| **Mission** (p.12) | `about/mission_approach` has a generic `"Standards-Grounded Practice for Developing Economies"` card without an explicit Mission statement. | *"To empower organizations to integrate Environmental, Social, Governance (ESG) principles into their strategy and operations, fostering transparency, resilience, and sustainable growth that align with global standards while advancing Africa's development aspirations."* | **Update `about/mission_approach`** in `/admin/cms`. |
| **Who We Are / What We Do / Our Approach / Our Commitment (4 Pillars)** (p.12–13) | Not structured. Furthermore, **EU Taxonomy** and **SDGs** are missing from both `/about` and `/esg` (`GLOSSARY_ENTRIES` in `EsgHubPage.tsx`, lines 100–160). | Explicitly cites **IFRS S1 & S2, GRI Standards, EU Taxonomy, and SDGs**, plus 4 Commitment Pillars (Institutional capacity; Transparency & accountability; Sustainable & climate finance access; Leadership alignment with national & global sustainability goals). | **Small UI enhancement (`AboutPage.tsx`)**: render `about/mission_approach.items` (currently ignored in JSX!) as Guiding Principles & Commitment cards; add **EU Taxonomy**, **GRI Standards**, **TCFD/SASB**, and **UN SDGs** entries to `EsgHubPage.tsx` glossary. |
| **Why Choose TSL Sustainability** (p.22) | `home/partner_reasons` (`004_seed_real_content.sql`) lists **4 pillars** (ISSB Training Partner Alignment, Ghana Regulatory Grounding, End-to-End Implementation, Multi-Sector Corporate Reach). | **5 official pillars:** (1) Expertise, (2) Tailored Solutions, (3) Proven Results, (4) Local Insight, Global Standards, (5) Commitment to Impact. | **Immediate update in `/admin/cms`** (`home/partner_reasons` `items`). Merge ISSB accreditation and ICAG regulatory grounding inside *Expertise* and *Local Insight, Global Standards*. Adjust `HomePage.tsx` 2-column grid for 5 items so item 5 does not leave an awkward empty slot on desktop. |

---

### 2.6 Partners, Clients & Sponsors Reconciliation (P1 — High Impact)

#### Current Live Platform Architecture & Duplication
The platform currently maintains **two separate partner data sources** that overlap and drift out of sync:
1. **Live Database Table (`public.partners_sponsors`, managed at `/admin/partners`):** Rendered by `PartnersSponsorsSection.tsx` on `HomePage.tsx` (Section 2), `AboutPage.tsx` (Section 3), `EventsPage.tsx` (footer band), and `EventDetailPage.tsx`. Currently seeded with only **5 rows** (`011_enterprise_templates_partners_observability.sql`, lines 543–605), **all 5 with `logo_url = NULL`**:
   - `IFRS Sustainability Alliance (ISSB Training Partner)` (`training_partner`)
   - `Institute of Chartered Accountants, Ghana (ICAG)` (`regulatory_partner`)
   - `BlueRock Holdings (BRH)` (`strategic_partner`)
   - `SLB Consulting Limited` (`strategic_partner`)
   - `TAHAT Global Ltd` (`institutional_sponsor`)
2. **Legacy Text-Only Archive (`cms_sections`, `about/partners_and_ecosystem` + `AboutPage.tsx` `VERIFIED_PARTNER_GROUPS` + `HomeCredibilityBand.tsx`):** Rendered on `HomePage.tsx` (Section 6b) and `AboutPage.tsx` (Section 3b) as plain text lists with no logos.

#### Full 21-Organization Reconciliation (Company Profile p.21 — Partners and Clients)

| # | Official Organization (Profile p.21) | In `partners_sponsors` (Live Logos)? | In `about/partners_and_ecosystem` (Text Archive)? | Recommended Tier (`partners_sponsors`) | Notes & Discrepancies |
| :--- | :--- | :---: | :---: | :--- | :--- |
| 1 | **Ministry of Energy and Green Transition (Republic of Ghana)** | No | No *(only speaker mention)* | `regulatory_partner` | Add to `partners_sponsors` with official ministerial emblem |
| 2 | **Ministry of Environment, Science & Technology (MEST)** | No | Legacy name `MESTI` | `regulatory_partner` | **Rename legacy `MESTI` to `MEST`** across `AboutPage.tsx`, `HomeCredibilityBand.tsx`, `cms_sections`, `events`, `news_articles` |
| 3 | **Securities and Exchange Commission (SEC Ghana)** | No | Text only | `regulatory_partner` | Promote to `partners_sponsors` with logo |
| 4 | **Ghana Standards Authority (GSA)** | No | Text only | `regulatory_partner` | Promote to `partners_sponsors` with logo |
| 5 | **PwC** | No | Text only (`PwC Ghana`) | `strategic_partner` / `institutional_sponsor` | Also appears on p.18 Summit banner |
| 6 | **KPMG** | No | Text only | `strategic_partner` / `client` | Promote to `partners_sponsors` with logo |
| 7 | **EXIMBANK Ghana (Ghana EXIM Bank)** | No | Text only | `client` / `strategic_partner` | Promote to `partners_sponsors` with logo |
| 8 | **Imperial Homes** | No | **No** | `client` | **Completely missing from website** |
| 9 | **Cardinal Namdini (SD-GOLD)** | No | **No** | `client` | **Completely missing from website** |
| 10 | **CBI Ghana Ltd** | No | **No** | `client` | **Completely missing from website** |
| 11 | **Jospong Group of Companies (JGC)** | No | Text only (`Jospong Group`) | `client` | Standardize full name; upload JGC logo |
| 12 | **Societe Generale** | No | **No** | `client` | **Completely missing from website** |
| 13 | **Ghana Manganese Company Limited (GMC)** | No | **No** | `client` | **Completely missing from website** |
| 14 | **Interplast** | No | Text only | `client` | Promote to `partners_sponsors` with logo |
| 15 | **Blue Skies** | No | **No** | `client` | **Completely missing from website** |
| 16 | **Centre for Law-Business-Economy** | No | **No** | `strategic_partner` | **Completely missing from website** |
| 17 | **Ghana Rubber Products (GRP)** | No | **No** | `client` | **Completely missing from website** |
| 18 | **VALCO (Volta Aluminium Company Limited)** | No | Text only (`VALCO`) | `client` | Standardize full name; upload VALCO logo |
| 19 | **GRIDCo (Ghana Grid Company)** | No | Text only (`GRIDCo`) | `client` | Key Electricity & Power sector proof point |
| 20 | **Inogen Alliance** | No | Text only | `strategic_partner` | Also appears on p.18 Summit banner |
| 21 | **SectorFusion Enterprise** | No | Footer credit only | `strategic_partner` | Digital & technology partner; logo exists locally at `public/assets/sectorfusion-logo.png` |

#### Additional Summit Strategic Partners & Sponsors Visible on Profile p.18 Stage Banner
- **Strategic Partners (currently absent from `partners_sponsors`):** Association of Ghana Industries (AGI), UN Global Compact Network Ghana, Mövenpick Ambassador Hotel Accra, Perception Management International.
- **Summit Sponsors (currently absent from `partners_sponsors` except TAHAT Global Ltd):** Rango (Rango Construction), HPC (HPC AG Germany), PwC, Inogen Alliance, and **GBA / Ghana West Africa** *(Note: legacy site seed lists `"Gibbs West Africa"` — verify exact sponsor name with TSL before publishing).*
- **Existing `partners_sponsors` Rows to Confirm/Retain:** Retain **IFRS Sustainability Alliance (ISSB Training Partner)** and **ICAG** (critical regulatory and accreditation proof). Confirm with TSL whether **BlueRock Holdings (BRH)** and **SLB Consulting Limited** remain active strategic partners.

#### Schema & UI Gap Identified
- `public.partners_sponsors.category` (`011_enterprise_templates_partners_observability.sql`, lines 463–473) enforces a `CHECK` constraint permitting 8 categories (`strategic_partner`, `regulatory_partner`, `training_partner`, `platinum_sponsor`, `gold_sponsor`, `silver_sponsor`, `institutional_sponsor`, `media_partner`) and **lacks a `client` (`Corporate / Institutional Client`) tier**.
- **Required Enhancement:** Add `'client'` to the `partners_sponsors` tier constraint via an idempotent migration (`013_partner_client_tier.sql`), expose `Client` in `/admin/partners` (`PartnersSponsorsManager.tsx`) alongside streamlined logo upload/preview tooling, and support `client` grouping/filtering in `PartnersSponsorsSection.tsx`.
- **De-Duplication Recommendation:** Once all 21 Partners & Clients and Summit Partners/Sponsors are populated in `/admin/partners`, unpublish or narrow the legacy text-only `about/partners_and_ecosystem` block (`HomeCredibilityBand.tsx` / `AboutPage.tsx` Section 3b) so visitors do not see two conflicting partner directories on the same page (or retain Section 3b strictly as the *2025 Summit Media Coverage Partners* strip: Daily Graphic, GBC News, Metro TV, Citi FM, GhanaWeb, Joy News).

---

### 2.7 Visual Brand Identity & Media Asset Alignment (P2 — Brand Refresh)

#### Current Visual Identity in Codebase & Storage
- **Current Logo (`docs/tsl-logo.png` / `tsl-media/brand/tsl-logo.webp`):** Legacy circular monogram featuring a **crimson red** upper arc and red `L`, dark navy lower arc and `T`, white `S`, and green underline.
- **Current Logo Containers:**
  - `Navbar.tsx` (line 254): `h-9 w-9 sm:h-10 sm:w-10 rounded-full border border-slate-200 bg-white object-cover` (paired with text `TSL Sustainability`).
  - `Footer.tsx` (line 274): `h-12 w-12 rounded-full border border-white/20 bg-white object-cover`.
  - `MaintenanceGate.tsx` (line 67): `h-11 w-11 rounded-full border border-white/20 bg-white object-cover`.
  - `public/favicon.svg`: Deep green `#024526` circle with `#0C6460` teal inner stroke, `#B45309` amber top arc, and white `TSL` lettering.
- **Current Design Tokens (`src/styles/tokens.css`):** Forest green (`#024526`, `#022c22`), deep teal (`#0C6460`), burnt amber (`#B45309`), and slate neutrals (`#0F172A`).
- **Current Storage Inventory (`scripts/media-url-map.json`):** 49 WebP images migrated from the legacy site — 4 legacy team portraits, 0 partner logos, 2025 Summit photos, March 2026 Roundtable flyer, and TSL Academy workshop photos.

#### Official Company Profile Visual Specification (p.1, p.6, p.10–11, p.18–21)
- **New Official Logo Lockup:** `TSL SUSTAINABILITY™` combining a **deep green + navy emblem** with horizontal typography and `"Tomorrow's Prosperity, Today's Responsibility"` tagline (retiring the legacy crimson/red circular emblem).
- **Required New Media Deliverables from TSL:**
  1. High-resolution vector/transparent PNG exports of the new `TSL SUSTAINABILITY™` lockup in **three variants**: (a) square emblem icon (for circular/compact slots & favicon), (b) full horizontal light-background lockup, and (c) inverse white/light-green dark-background lockup (for `dark_logo_url` on dark green footers and headers).
  2. Individual portrait photographs for all **8 official team members** (minimum `600x750px`, `4:5` portrait crop) plus Dr. Ing. Shelter Lotsu's formal Founder's Message portrait.
  3. High-resolution transparent PNG/SVG logos for all **21 Partners & Clients** plus the **Summit Strategic Partners & Sponsors**.
  4. Official photography from **Africa Climate Forum 2026** (p.20) and updated Summit stage imagery (p.18).

#### Recommendations & Implementation Path
1. **Immediate CMS Uploads (No Code Change once assets are received):**
   - Upload new logos via `/admin/cms?tab=settings` (`logo_url` and `dark_logo_url` -> `tsl-media/brand/`).
   - Update `logo_url` across all **4 certificate templates** in `/admin/certificates` and **6 badge templates** in `/admin/events?tab=badges` (note: these tables store independent `logo_url` references and do **not** automatically inherit `site_settings.logo_url`).
   - Regenerate and upload the 1200×630 OpenGraph share image (`tsl-media/brand/tsl-og-default.webp`) via `/admin/cms?tab=settings` (`seo_defaults.og_image`).
2. **Small Frontend Polish (P2):**
   - Update `Navbar.tsx`, `Footer.tsx`, `MaintenanceGate.tsx`, and `AdminRouter.tsx` so `dark_logo_url` is actually rendered on dark surfaces (currently `Footer.tsx:270` and `MaintenanceGate.tsx:63` read `settings.logo_url` instead of `settings.dark_logo_url || settings.logo_url`!) and remove `rounded-full object-cover` clipping if TSL elects to display the horizontal `TSL SUSTAINABILITY™` lockup directly.
   - Update `public/favicon.svg` and `public/favicon.ico` to align with the new deep green + navy emblem.
   - Optional: add a navy accent token (`--tsl-navy`) in `src/styles/tokens.css` for subtle institutional accents while keeping all WCAG 2.2 AA contrast pairings intact.

---

## 3. Website Competitive Strengths to Preserve (Do Not Dilute)

The current platform contains high-value technical, commercial, and regulatory assets that are **stronger and more conversion-ready** than the static Company Profile brochure. All profile alignment work must **preserve and integrate** the following strengths:

1. **ISSB Training Partner Designation (`TSL Academy`):** Prominently positioned across the Navbar utility bar, Hero, `/academy`, `/about`, `partners_sponsors`, and Certificate templates. This accreditation directly differentiates TSL from general ESG consultancies and must remain headline positioning.
2. **Ghana ICAG Phased IFRS S1 & S2 Mandatory Roadmap (`2024–2026`, `1 January 2027 SPIEs`, `1 January 2028 OMAs`, `Year 2 Limited Assurance`):** Featured on `HomePage.tsx` (`HomeRegulatoryTeaser`) and `/esg` (`EsgHubPage.tsx`). This concrete statutory timeline creates immediate urgency for Ghanaian banks, insurers, and listed issuers.
3. **ISSA 5000 Limited Assurance & Audit Readiness Practice & Course (`limited-assurance-audit-readiness` & `TSL-ASR-202`):** High-margin institutional advisory and training vertical absent from the PDF; keep live and prominent.
4. **Operational Ghana-Specific GHG Guidance (`/esg`, `TSL-GHG-201`, Technical Memos):** Practical Scope 1 (diesel standby generators, corporate fleets) and Scope 2 (ECG/NEDCo electricity invoices) implementation guides give TSL authoritative local technical credibility.
5. **TSL Academy Commerce, Logistics & Verification Stack:** Structured course codes (`TSL-IFRS-101` to `TSL-SUP-204`), transparent GHS pricing (`GHS 7,500` regular / `GHS 5,000` seasonal / `10%` group discount for 3+ delegates), CPD hours, Paystack + corporate proforma invoicing, printable physical badges, 6-digit PIN/QR venue check-in, and the public `/verify` QR Certificate Verification Registry.
6. **Specialized Commercial Practice Pages (`green-finance-counsel`, `supply-chain-sustainability`, `esg-performance-metrics-data-systems`):** Maintain all existing slugs to protect search engine rankings, bookmarks, and proposal links.
7. **Active Talent Pipeline (24 Career Roles at `/careers`) & Technical Memos (`/insights`):** Demonstrates institutional scale and active research output.
8. **Machine-Readable AI Discovery & Act 843 Governance Infrastructure:** Live `/llms.txt`, `/llms-full.txt`, `/api/mcp`, `/.well-known/ucp.json`, `/calendar.ics`, and Ghana Data Protection Act, 2012 (Act 843) consent and opt-out controls.
9. **Dedicated Academy Nominations Email (`u.abiba@tslsustainability.com`):** Retain operational routing for workshop inquiries alongside `info@tslsustainability.com`.

---

## 4. Prioritized Execution Roadmap & Admin CMS Action Matrix

### Phase 0 — Prerequisites & Critical Corrections (P0)

| Task | Exact DB Table / Record | Admin Route or Code File | Code Change Needed? | Client Input Needed |
| :--- | :--- | :--- | :--- | :--- |
| 0.1 Restore Supabase project `wkrgdrzqiwspcmsaodcm` & snapshot live rows | All `public.*` tables | Supabase Dashboard + `/admin/backups` | No | Supabase account access |
| 0.2 Update official address & primary/secondary phone numbers | `site_settings`, `cms_sections` (`about/overview`, `contact/office_and_verticals`), `events.contact_phones`, `notification_templates` | `/admin/cms?tab=settings`, `/admin/cms`, `/admin/events`, `/admin/templates` | **CMS Only** (for 2 phones) | Confirm whether `+233 (0) 555 551 917` is retired |
| 0.3 Add support for 3rd official telephone number & clean legacy fallbacks | `site_settings` (`tertiary_phone` or `social_links`), `Footer.tsx`, `ContactOfficeCard.tsx`, `AboutPage.tsx`, `CmsContext.tsx`, `InvoiceModal.tsx`, `api/llms.ts`, `api/mcp.ts`, `CmsManager.tsx` | Small migration + UI update | **Small Schema/UI Enhancement** | None |
| 0.4 Update official leadership roster from 4 to 8 members | `cms_sections` (`about/team`) | `/admin/cms` (Raw JSON mode) + `AboutPage.tsx` fallback | **CMS Only** (immediate); optional `CmsManager.tsx` structured team fields | 6 new portraits + 6 executive bios + confirmation on Ms. Hilda Sowah & Mr. MacDonald Bubuama |

### Phase 1 — High-Impact Content, Verticals, Narrative & Ecosystem (P1)

| Task | Exact DB Table / Record | Admin Route or Code File | Code Change Needed? | Client Input Needed |
| :--- | :--- | :--- | :--- | :--- |
| 1.1 Add Electricity & Power, Agriculture, Governance/Ethics/Compliance, and Climate Action Projects services | `public.services` (4 new rows) | `/admin/services` | **CMS Only** (optional: add `Zap`/`Sprout` icons in `DataDisplay.tsx` & update `VERIFIED_INDUSTRY_VERTICALS` in `engageUtils.ts`) | Approval of drafted scopes & sector cover images |
| 1.2 Enrich existing 4 services (Strategy, Reporting, Climate/ESIA, Social Impact/DEI) | `public.services` (4 existing slugs preserved) | `/admin/services` | **CMS Only** | Sign-off on enriched deliverables |
| 1.3 Add 3 missing Training Focus Area courses to TSL Academy | `public.academy_programs` (Water/Waste/Biodiversity, HSE, Energy Efficiency & Renewables) | `/admin/academy` | **CMS Only** | Target duration, CPD hours & GHS tuition bands |
| 1.4 Publish Africa Climate Forum 2026 convening & Impact Platforms copy | `public.events`, `gallery_albums`, `cms_sections` (`home/summit_showcase`, `events/hero`) | `/admin/events`, `/admin/content?tab=gallery`, `/admin/cms` | **CMS Only** (optional: wire dedicated `home/impact_platforms` band in `HomePage.tsx`) | Exact dates, venue, speakers & photos for Africa Climate Forum 2026 |
| 1.5 Update Welcome, Motto, Overview, Vision, Mission & 5 Why Choose Us pillars | `cms_sections` (`home/hero`, `home/partner_reasons`, `about/overview`, `about/mission_approach`) | `/admin/cms` | **CMS Only** for existing fields; **Small UI Enhancement** in `AboutPage.tsx` to render `about/founder_message` + `about/mission_approach.items` (4 Commitment Pillars) & update `EsgHubPage.tsx` glossary (EU Taxonomy, SDGs, GRI, TCFD) | Full verbatim text of Dr. Lotsu's Founder's Letter (p.6–7) |
| 1.6 Upgrade Partners & Clients directory (`client` tier + 21 Profile organizations + Summit partners/sponsors) & rename `MESTI` -> `MEST` | `public.partners_sponsors`, `cms_sections` (`about/partners_and_ecosystem`), `events`, `news_articles` | `/admin/partners`, `/admin/cms`, `/admin/events`, `/admin/content` | **Small Schema/UI Enhancement** (`client` tier in `013_partner_client_tier.sql` + `PartnersSponsorsManager.tsx` / `PartnersSponsorsSection.tsx`) | Official transparent logo files for 21 Partners & Clients + Summit partners; confirm `GBA / Ghana West Africa` vs `Gibbs West Africa`, `BlueRock Holdings`, and `SLB Consulting` |

### Phase 2 — Brand Lockup & Visual Asset Rollout (P2)

| Task | Exact DB Table / Record | Admin Route or Code File | Code Change Needed? | Client Input Needed |
| :--- | :--- | :--- | :--- | :--- |
| 2.1 Replace legacy red/navy/green emblem with new `TSL SUSTAINABILITY™` lockup | `site_settings` (`logo_url`, `dark_logo_url`, `seo_defaults.og_image`), `certificate_templates.logo_url`, `badge_templates.logo_url` | `/admin/cms?tab=settings`, `/admin/certificates`, `/admin/events?tab=badges` | **CMS Only** for square icon; **Small UI Polish** in `Navbar.tsx`, `Footer.tsx`, `MaintenanceGate.tsx` to render `dark_logo_url` on dark surfaces and support horizontal lockup aspect ratio (`object-contain`) without circular cropping | Vector/PNG exports (emblem, light lockup, dark/inverse lockup) |
| 2.2 Update browser favicon & OpenGraph default card | `public/favicon.svg`, `public/favicon.ico`, `tsl-media/brand/tsl-og-default.webp` | Codebase static assets + `/admin/cms?tab=settings` | **Small Static Asset Update** | New emblem vector |
| 2.3 Review `HomePage.tsx` featured service selector & 5-card `partner_reasons` grid | `src/pages/public/HomePage.tsx` | Frontend UI polish | **Small UI Polish** (`is_featured` filter + balanced 5-card layout) | Confirm which 6 practices appear on Homepage |

---

## 5. Checklist of Clarifications & Assets Required From TSL Sustainability

Before publishing the P0/P1 updates live, obtain sign-off and raw assets from TSL Sustainability on the following seven items:

1. **Telephone Policy:** Confirm whether `+233 (0) 555 551 917` should be removed completely in favour of the three Company Profile lines (`+233 244 641 447`, `+233 (0) 302 720 629`, `+233 (0) 53 506 5476`).
2. **Leadership Roster Confirmation & Biographies:** Confirm disposition of Ms. Hilda Sowah and Mr. MacDonald Bubuama, confirm Ms. Abiba Umar's preferred display name, and supply portrait photos plus 2–3 sentence executive biographies for Mr. Henry Lotsu, Mr. Dyson Jumpah, Dr. Alemu H. Girmisso, Mr. Paul K. Ocran, Mr. Emmanuel Zinsu, and Angel Mgawe.
3. **Full Founder's Message Copy & Portrait:** Provide the exact approved text of Dr. Ing. Shelter Lotsu's letter (Profile p.6–7) and high-resolution founder portrait.
4. **New `TSL SUSTAINABILITY™` Brand Kit:** Supply transparent PNG/SVG master files (emblem-only mark, horizontal light lockup, horizontal dark/inverse lockup, and exact hex codes for the new deep green + navy emblem).
5. **21 Partner & Client Logos + Tier Confirmation:** Supply clean transparent logos for all 21 organizations on Profile p.21 plus Summit partners/sponsors on p.18, and confirm exact naming for `GBA / Ghana West Africa` vs. `Gibbs West Africa` and continued inclusion of `BlueRock Holdings` and `SLB Consulting`.
6. **Africa Climate Forum 2026 Details:** Confirm exact dates, venue, partner list, summary text, and photography for the roundtable featured on Profile p.20.
7. **New TSL Academy Course Tuition & Schedules:** Confirm whether the three new Training Focus Area programmes (Water/Waste/Biodiversity, HSE Management, Energy Efficiency & Renewables) should display standard GHS tuition or `Request Corporate Quote`.

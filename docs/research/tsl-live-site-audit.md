# Verified Live Website Audit: https://tslsustainability.com

**Audit Date:** 12 December 2026  
**Platform Observed:** Apache + PHP CodeIgniter (`ci_session`, `Cache-Control: no-store, no-cache, must-revalidate`) built on unmodified **Renovix – Business Consulting HTML Template** (`rs-theme`), jQuery, Bootstrap, Owl Carousel, Slick, GLightbox, unused DataTables/pdfmake/JSZip.

## 1. Critical Sitewide Technical, SEO & Accessibility Defects
- `<html lang="zxx">` ("No linguistic content") on EVERY page.
- Identical generic `<title>TSL - Welcome</title>` and empty `<meta name="description" content="">` on EVERY page.
- Zero OpenGraph, Twitter Card, canonical links, or JSON-LD structured data (`Organization`, `Event`, `Course`, `JobPosting`, `Article`). Duplicate content on `/` and `/home`.
- `/robots.txt` -> HTTP 404; `/sitemap.xml` -> HTTP 404; `/llms.txt` -> HTTP 404; `/apple-touch-icon.png` -> HTTP 404.
- Desktop Lighthouse (`/home`): SEO `60/100`, Accessibility `88/100` (fails `color-contrast` and `landmark-one-main`).
- Top header contact links STILL point to unmodified Renovix template placeholders on EVERY page: `mailto:info@renovix.biz` and `tel:+14888444999`; `/home` body links to typo `mailto:info@tslsustainability.co`.
- All 10 nav `<li>` items carry `class="active"` simultaneously. Relative links (`href="home"`, `href="request"`, `href="about"`) cause EVERY header/footer/CSS link on `/blog/news` and `/blog/events` to 404.
- Malformed HTML (`<div class="col-lg-6>">`) hides all 5 footer nav links; black copyright text `#000000` on `#0C6460` teal has 3.0:1 contrast (fails WCAG AA).
- 100% of `/services` cards (8/8) link to non-existent Renovix HTML files (`business-analysis.html`, `business-planning.html`, `financial-advices.html`, `project-reporting.html`) returning **HTTP 404**.
- `/events` `"Make Payment"` button links to `/payment` -> **HTTP 404**.
- `/events` exceeds **36 seconds load time** (browser navigation timeout) due to 43+ unoptimized, non-lazy-loaded full-res JPGs including a 21.7MP (`3854x5628`) poster (`uploads/esg_roundtable.jpg`), and `style.css` sets `img { max-width: 100%; height: 200%; }`.
- `/register` renders a LIVE placeholder hero (`https://via.placeholder.com/1500x500`), broken Wikimedia Visa image (`ERR_BLOCKED_BY_ORB`), broken Data Policy link (links to `/`), mismatched FIRST/LAST NAME label bindings, and collides two past events (Dec 16, 2025 Roundtable + March 18–19, 2026 Workshop GHS 6,500).
- `/esg` has ZERO body content below the hero banner (blank `#EFFDFC` void).
- `/blog` has only 1 post (`ESG Summit2025`), throws `Uncaught ReferenceError: $ is not defined`, and category routes fail to filter.
- `/careers` traps all 24 roles in a `<select>` dropdown via client JS (invisible to search engines) and throws a blocked jQuery SRI console error.
- `/request` throws `Uncaught ReferenceError: form is not defined`.
- `/academy` omits TSL's **ISSB Training Partner** accreditation (only visible inside an off-site Smarttag JPEG), leaves a 50% empty left column on desktop, and has zero course catalog, syllabus, enrollment, payment, or certificate verification.
- Mobile (`375x812`) `/home`: Fixed-height green hero box clips so white fee text overflows onto bright photo garments and becomes unreadable; `#FF6D00` on white has 2.82:1 contrast (fails WCAG AA).
- Zero social links in header/footer/contact (only one embedded YouTube channel `UCBFCYxm31dw2EGDFz2QGdAg` / video `95aEOvN9smM` found on `/blog`).
- Physical conference lanyards, printed name badges, and table nameplates appear across nearly every conference/training photo (`group2.jpg`, `training_1–3.jpg`, `network1–16.jpg`), yet TSL sends registrants off-domain to Smarttag Systems (`preregistration.online/1128`) and Brevo (`contact@10440301.brevosend.com`) with zero payment checkout, QR check-in, badge print sheet, or certificate verification.

## 2. Verified Brand Identity & Real Content Inventory
- **Organization**: TSL Sustainability / TSL Sustainability Ltd | Academy Arm: **TSL Academy** (*"Tomorrow's Prosperity, Today's Responsibility"*, **ISSB Training Partner**).
- **Colors**: Deep Teal `#0C6460`, Forest Green `#024526`, Soft Mint `#EFFDFC`, Accessible Burnt Amber/Orange accent (replacing contrast-failing `#FF6D00`), Deep Charcoal `#0F172A`.
- **Typography**: `Space Grotesk` (headings, WOFF2) paired with clean accessible sans-serif body (`Inter` / `Plus Jakarta Sans`).
- **Office Address**: HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana.
- **Phones**: `+233 (0) 535 065 476`, `+233 (0) 555 551 917` (note site inconsistency `055 555 1917` vs flyer `+233 (0) 555 551 917`).
- **Emails**: `info@tslsustainability.com`, `u.abiba@tslsustainability.com` (Executive Assistant Ms. Abiba Nibalanaa Umar).
- **YouTube**: https://www.youtube.com/channel/UCBFCYxm31dw2EGDFz2QGdAg (Video: `https://www.youtube.com/watch?v=95aEOvN9smM`).
- **Logo**: `https://tslsustainability.com/assets/images/logo.jpeg` (circular emblem: crimson upper crescent, navy lower crescent, T-S-L monogram with emerald accent).

### Real Leadership Team (4 Members on /about)
1. **Dr. Ing. Shelter Lotsu** — Founder, CEO & ESG & Sustainability Specialist (`https://tslsustainability.com/images/Dr_lotsu.jpg`) — ESG and Sustainability specialist researching ESG reporting impact on business sustainability in developing economies; corporate trainer and strategic advisor integrating ESG into business models and investment strategy.
2. **Ms. Abiba Nibalanaa Umar** — Executive Assistant (`https://tslsustainability.com/assets/images/updates/abiba.jpg`) — Leadership operations, executive coordination, event enquiries, and sustainable business advocacy.
3. **Ms. Hilda Sowah** — Event Manager & Executive Assistant (`https://tslsustainability.com/assets/images/updates/hilda.jpg`) — Corporate summit/workshop execution, participant logistics, and executive team operations.
4. **Mr. MacDonald Bubuama** — Media & Communications Consultant (`https://tslsustainability.com/images/Bubuama.jpg`) — Over 30 years in journalism, development communications, and brand marketing; leads communications strategy and media visibility.

### Real Core Services (8 Published + IFRS S1/S2 & Limited Assurance Verticals)
1. **ESG Strategy Crafting** — Tailored ESG strategies aligned with corporate vision, governance, and sustainable value creation.
2. **ESG & Sustainability Reporting (IFRS S1 & S2 / Materiality)** — Double & financial materiality assessments and structured disclosure preparation aligned with IFRS S1, IFRS S2, and GRI.
3. **Scope 1 & Scope 2 GHG Accounting & Transparency Reporting** — Mandatory Scope 1 and Scope 2 greenhouse gas inventories, climate-related financial disclosures, and stakeholder-ready reports.
4. **Limited Assurance & Audit Readiness Advisory** — Pre-assurance gap assessments, internal controls, evidence trails, and ISSA 5000 limited assurance readiness for preparers and audit committees.
5. **Stakeholder Collaboration & Governance** — Structured communication frameworks for investors, regulators, employees, and host communities.
6. **Supply Chain Sustainability** — Value-chain ESG risk evaluations, supplier standards, and Scope 3 foundational readiness.
7. **ESG Performance Metrics & Data Systems** — Measurable KPIs, tracking dashboards, and disclosure governance controls.
8. **Green Finance Counsel** — Sustainable finance alignment, green lending criteria, and investor ESG readiness.
9. **Corporate ESG & IFRS Training (TSL Academy)** — In-person, virtual, and hybrid executive workshops, technical memos, and capacity-building programs.

### Target Industry Verticals (from /contact & /register)
Banking, Extractive (Mining/Oil & Gas), Manufacturing, Construction & Infrastructure, Energy, Waste & Circular Economy, Insurance, Retail & Apparel, Medical/Healthcare, Food Service, Travel & Tourism, Communications.

### Real TSL Academy Offerings (6 Pillars)
Training Programmes, Hands-On Workshops, Expert Seminars, Online Webinars, Technical Memos, Research Findings — delivered in In-Person, Virtual, and Hybrid formats; **ISSB Training Partner**.

### Real Events Inventory
1. **IFRS S1 & S2 Sustainability Reporting for Preparers — 2-Day Intensive Workshop** (Active Flagship):
   - Dates: **16–17 December 2026**, 8:30 AM – 4:30 PM daily | Location: **Accra** (In-Person & Hybrid option) | Nominations close 12 December 2026.
   - Pricing: Regular Fee **GHS 7,500** | Festive Season Special Rate **GHS 5,000** (Save GHS 2,500) | Group Discount: **10% off for 3+ participants (GHS 4,500 each)**.
   - Deliverables: Practical disclosure templates, first draft of sustainability disclosures, verifiable Certificate of Participation.
   - Contacts: `u.abiba@tslsustainability.com`, `info@tslsustainability.com`, `+233 (0) 535 065 476`, `+233 (0) 555 551 917`.
   - Partner Badge: ISSB Training Partner + ICAG alignment.
2. **Executives ESG & Sustainability Practice Workshop 2026** (Completed): 18–19 March 2026, Alisa Hotel, Accra; GHS 6,500; cross-sector executives.
3. **ESG & Sustainability Roundtable Breakfast Meeting** (Completed): 24 March 2026, 7:00 AM – 1:00 PM, Labadi Beach Hotel, Accra; Theme *"From Boardroom to Parliament: Driving ESG and Sustainability for Inclusive Development"*; Guests/Speakers included UNDP Ghana Resident Representative Mr. Niloy Banerjee, Sir Sam Jonah (MBE), Prof. Nana Ama Klutse, Mr. Ibrahim Mahama, Mr. Yaw Nsarkoh, Dr. Ing. Shelter Lotsu, Mr. Osei K. Adjaye-Gyamfi (ICAG), Mr. Emmanuel Zinsu (HPC AG Germany), Dr. Abena N. Asomaning (Ghana Exim Bank), Mr. Kenneth O. Amponsah (UBA Ghana), Mr. Tolu Kweku Lacroix (UNGC Ghana). Flyer: `https://tslsustainability.com/uploads/esg_roundtable.jpg`.
4. **1st Africa Global ESG & Sustainability Reporting Summit** (Completed Flagship): 1–2 September 2025, Mövenpick Ambassador Hotel, Accra; 200+ participants (VALCO, Ghana Exim Bank, Jospong Group, Zoomlion, Interplast, GRIDCo, KPMG, Ghana Standards Authority). Partners: Ministry of Lands & Natural Resources, MESTI, UN Global Compact Network Ghana, AGI, Mövenpick, Perception Management International. Sponsors: PwC Ghana, Rango Construction, Inogen Alliance, HPC AG, Tahat Global, SLB Consulting, Gibbs West Africa. Media: Daily Graphic, GBC News, Metro TV, Citi FM, GhanaWeb, Joy News. Speakers: Dr. Ing. Shelter Lotsu, Hon. John Abdulai Jinapor, Ing. Seth Agbeve Mahu, Ayesha Bedwei Ibe (PwC), Prof. Nana Ama Klutse (EPA), Prof. Wayne Visser, Ms. Angelique Dickson (Inogen USA), Prof. Godfred Bokpin (UG), Ms. Kim Schoppink (SBTi), Mr. John Bentum (SEC), Mr. Richard Ansong (PwC), Mina Opoku Agyemang (UNGC Ghana).

### Real 24 Career Openings (from /careers, Accra Hybrid)
Head of ESG Advisory; Climate & Sustainable Finance Lead; Training & Capacity Building Manager; Senior ESG Analyst (Extractives); Senior ESG Analyst (Manufacturing); Senior ESG Analyst (Banking); ESG Data & Reporting Analyst (GRI/ISSB); Climate Risk & GHG Specialist; Sustainability Research Associate; Partnerships & Events Manager; Communications & Media Lead; Business Development Manager; Grants & Proposal Writer; Project Manager / PMO; Monitoring, Evaluation & Learning (MEL) Officer; Finance & Accounts Officer; HR & Talent Officer; Legal & Compliance Officer; Operations & Admin Officer; Executive Assistant to CEO; Web & Digital Systems Officer; Graphic/Brand Designer; Graduate Analyst Programme (3 positions); Interns (3–6 months).

### Verified Authentic Image URLs (tslsustainability.com)
- Logo: `https://tslsustainability.com/assets/images/logo.jpeg`
- Hero / Groups: `https://tslsustainability.com/assets/images/updates/group2.jpg`, `https://tslsustainability.com/assets/images/updates/group.jpg`
- Training Workshops: `https://tslsustainability.com/assets/images/updates/training_1.jpg`, `training_2.jpg`, `training_3.jpg`, `https://tslsustainability.com/assets/images/about/1.JPG`, `2.JPG`, `3.JPG`, `8.JPG`, `9.JPG`, `10.JPG`, `13.JPG`, `14.JPG`, `15.JPG`, `16.JPG`, `17.JPG`, `20.JPG`, `22.JPG`, `esg.jpeg`
- Team: `https://tslsustainability.com/images/Dr_lotsu.jpg`, `https://tslsustainability.com/assets/images/updates/abiba.jpg`, `https://tslsustainability.com/assets/images/updates/hilda.jpg`, `https://tslsustainability.com/images/Bubuama.jpg`
- Summit Speakers: `https://tslsustainability.com/assets/images/updates/ceo.jpg`, `energy1.jpg`, `energy2.jpg`, `IBE.jpg`, `nana.jpg`, `prof.jpg`, `rep.jpg`, `ms.ang.jpg`, `aba.jpg`, `ing.jpg`, `eman.jpg`, `mmm.jpg`, `john.jpg`, `profG.jpg`, `kim.jpg`, `panel.jpg`
- Summit Venue & Networking: `https://tslsustainability.com/assets/images/updates/v2.jpg`..`v13.jpg`, `network1.jpg`..`network8.jpg`, `network10.jpg`..`network14.jpg`, `network16.jpg`
- Event Banners: `https://eventregistration.online/photos/banners/6b02e3aa6d99f.jpeg`, `https://tslsustainability.com/uploads/esg_roundtable.jpg`, `https://tslsustainability.com/assets/images/updates/flyer.jpg`

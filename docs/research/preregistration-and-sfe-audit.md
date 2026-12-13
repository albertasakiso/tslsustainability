# Verified Browser Inspection: preregistration.online/1128 & SectorFusion Enterprise

## Part 1: Live Audit of https://preregistration.online/1128

### Metadata, Branding & Event Identity
- Visited URL: https://preregistration.online/1128 (canonical alias: https://eventregistration.online/1128)
- HTML Title: `SUSTAINABILITY REPORTING FOR PREPARERS 2 - DAY INTENSIVE WORKSHOP | Event Registration`
- Third-Party Vendor: Powered by Smarttag Systems (Next.js App Router on Vercel; generic PWA manifest `"Event Registration"`, `theme_color: "#1976d2"`).
- Brand Accent Used: `#024526` (TSL dark forest green).
- Logos Inside Raster Flyer Only (no HTML text):
  - **TSL ACADEMY** (circular teal/dark-green TSL monogram + tagline *"Tomorrow's Prosperity, Today's Responsibility"*)
  - **ISSB Training Partner** badge (co-branded top-left next to TSL Academy logo)
- Event Title & Verbatim Copy (trapped inside `https://eventregistration.online/photos/banners/6b02e3aa6d99f.jpeg`, `alt="banner"`):
  - Headline: `FESTIVE SEASON SPECIAL OFFER! IFRS S1 & S2`
  - Subtitle: `SUSTAINABILITY REPORTING FOR PREPARERS — 2-DAY INTENSIVE WORKSHOP`
  - Lead: *"Prepare for Ghana's evolving sustainability disclosure requirements and strengthen your organization's reporting readiness."*
  - Dates: December 16–17, 2026 (Email from `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>` confirms 8:30 a.m. to 4:30 p.m. daily, Location: Accra, nominations close 12 December 2026, Seasonal rate GHS 5,000 vs regular GHS 7,500 when confirmed & paid by 9 Dec 2026, Group offer 10% off for 3+ participants = GHS 4,500 each, practical templates + first draft of sustainability disclosures + certificate of attendance, contacts `u.abiba@tslsustainability.com` / `+233 (0) 535 065 476` / `+233 (0) 55555 1917 (Mr. Henry)`).
  - Flyer Contacts (pixels only, non-clickable): `+233 (0) 535 065 476`, `+233 (0) 555 551 917`, `info@tslsustainability.com`, `www.tslsustainability.com`.
  - Who Should Attend: Accountants and Finance Professionals, CFOs and Finance Managers, ESG and Sustainability Professionals, Internal Auditors and Risk Managers, Company Secretaries and Compliance Officers, Business Leaders and Corporate Reporting Teams.
  - Why Attend: Understand requirements of IFRS S1 and IFRS S2; identify and disclose sustainability-related risks and opportunities; understand climate-related financial disclosures and reporting requirements; gain practical insights into preparing sustainability disclosures; strengthen reporting and assurance readiness; receive a Certificate of Participation upon successful completion.
- Missing Essential Logistics on Registration Page: No venue/hotel/city, no start/end times, no delivery mode (in-person/virtual/hybrid), no facilitator bios, no 2-day agenda, no `.ics` calendar export.

### Form Fields & Verified Functional/UX Defects
- `<form noValidate>` with 6 fields:
  1. Full Name (`type="text"`, Required) — red border only on error, zero inline error message text.
  2. Phone (`type="number"`, `min="10"`, Optional) — critical input defect: `type="number"` blocks `+233`, spaces, hyphens, strips leading zeros, and confuses numeric `min="10"` with `minlength="10"`.
  3. Email (`type="email"`, Optional) — critical validation defect: `noValidate` disables native validation and `"notanemail"` is accepted with no error.
  4. Company Name (`type="text"`, Optional)
  5. Position (`type="text"`, Optional)
  6. Special festive season fee (Discounted rate) (`<select>`, Required) — single bare option `5000` (no currency code, no regular/group tier, no seat quantity selector for corporate/group bookings).
- Zero online payment options (no Paystack, Mobile Money, card, Hubtel, Flutterwave, Stripe, proforma invoice, or bank instructions).
- Email confirmation relies on Brevo sender `SMARTTAG SYSTEMS <contact@10440301.brevosend.com>` (off-domain sender identity hurting deliverability and institutional trust) even though Email is optional in the form.
- Zero SMS notifications, zero physical badge printing pipeline, zero attendance check-in integration, zero certificate issuance or public verification portal.
- Desktop layout bug: Fixed-height form container (`md:h-[calc(100vh-100px)]`) with bottom fade overlay clips the `Submit Registration` button below the fold. OG cover image (`cover-photo/6b02e2e038e4e.png`) timed out. Flyer has missing space before `Business` and a split bullet sentence.

---

## Part 2: SectorFusion Enterprise — Authentic Verified Profile (https://www.sectorfusionenterprise.com/)

- **Official Registered Name**: SectorFusion Enterprise
- **RGD Ghana Registration**: BN555610525 | **GRA TIN**: P0062456873
- **Website**: https://www.sectorfusionenterprise.com/
- **Tagline**: TECH. INFRASTRUCTURE. SECURED.
- **Locations**: Adjringanor, East Legon, Accra, Ghana (operations in Accra and Tamale; remote worldwide & on-site engagements)
- **Contact**: +233 246 904 618 | info@sectorfusionenterprise.com | Mon–Fri 8:00 AM–6:00 PM GMT, Sat 9:00 AM–2:00 PM GMT
- **Compliance Standards**: Ghana Data Protection Act, 2012 (Act 843), WCAG 2.1 AA, encrypted cloud backups.
- **Operating History**: Delivering IT & software engineering since 2013 (formalized software/systems consultancy 2018; multidisciplinary national expansion 2022; enterprise institutional platforms through 2026).

### Verified Leadership & Delivery Team (7 Published Members)
1. **Apiligu Asakiso** — Founder, CEO & Principal Solutions Architect (BSc Computer Science, UDS; ISC2 CC; Meta Advanced React; UG Software Dev & DBA; ICSI CNSS; Google IT Support; Gemini Certified Educator; 8+ years in enterprise architecture, payment integrations, and cybersecurity governance).
2. **Ahmed Abdul Karim** — Chief Technology Officer (CTO) (BSc Computer Science, UDS; ISC2 CC; IBM Cybersecurity Analyst; 8+ years in enterprise systems, Active Directory, Intune, network security, AI/LLM, and systems reliability).
3. **Hermas Songtaa Wasaal** — Chief Information Security & Cloud Officer (CISO) (BSc Computer Science & Engineering, UMaT; former Associate Researcher at AITI-KACE; Cisco CyberOps Associate, AWS Cloud Practitioner, CCNA, Kubernetes & Cloud Native Essentials, MCSE).
4. **Fadlu Mohammed Haruna** — Senior Solutions Architect & Systems Integration Lead (Enterprise web applications, systems integration, database architecture, connected workflows).
5. **Bernard Bitian Jabituk** — Creative Director & Content Strategist (Brand positioning, visual identity systems, executive digital storytelling, outreach campaigns).
6. **Abdul Basid Yakubu Kpaachi** — Operations & Executive Administration Lead (Client onboarding, governance, scheduling, executive documentation, vendor alignment).
7. **Basiru Habib** — Electrical Systems & Field Infrastructure Specialist (Structured cabling, power backup, on-site infrastructure deployments).

### Relevant Verified Case Studies
1. **Ghana Highway Authority (GHA) — Enterprise Boardroom Governance & Contactless QR Attendance Suite** (`https://gha-boardrooms.netlify.app/`): React, TypeScript, Supabase, `html5-qrcode`, `jsPDF`; 43 PostgreSQL tables, 44 RPCs, 18 Edge Functions; handled 500+ concurrent workshop/symposium QR check-ins atomically. Endorsed by Ing. Pual Y.A.P. Duah, Deputy Chief Executive (Administration), GHA.
2. **SLB Consulting Limited — Corporate Website & Custom CMS Platform** (`https://www.slbbconsulting.com/`): React, TypeScript, Vite, Supabase RLS, JSON-LD, 45+ pages, 35-block CMS builder, 27-module admin dashboard, 10-template automated email system (SMTP + Brevo fallback), WCAG 2.1 AA. Endorsed by Dr.-Ing. Shelter Lotsu, Ph.D., DBA, MD & Founder, SLB Consulting Limited.
3. **Ghana Highway Authority — Executive Appointment, Secretariat & Visitor Security System (GHABMIS v4.1)** (`https://gha-ceo-booking.sectorfusionenterprise.com/`): 42-tenant nationwide scheduling and QR visitor kiosks across HQ & 16 regions.
4. **AxonPass — Neural Certification Mastery & Edge Psychometrics Platform** (`https://axonpass.sectorfusionenterprise.com/`): React 19, TypeScript, Supabase offline-first certification & training engine.
5. **BlueRock Holdings Website Redesign** (`https://bluerockholdingsbrh.com/`): Corporate React + Vite + Supabase web application.
6. **KSJI Financial Secretary Management System (FSMS v4.0)** (`https://ksji1003.sectorfusionenterprise.com/`): Double-entry financial ledger and billing over 70+ PostgreSQL tables.

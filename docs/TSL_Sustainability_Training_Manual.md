# TSL Sustainability & TSL Academy — Platform Training Manual (`SFE-TSL-2026-TM`)

**Authored and Delivered by:** SectorFusion Enterprise (`REG: BN555610525` | `GRA TIN: P0062456873` | `https://www.sectorfusionenterprise.com`)  
**Prepared For:** TSL Sustainability Ltd and TSL Academy (`https://tslsustainability.com`)  
**Version:** 2.0 — Complete Enterprise Production Edition (`25 December 2026`)  
**Platform Scope:** 51 PostgreSQL 17 tables (`100%` RLS, 18 migrations), 25 serverless APIs, 24 public views & attendee portals, 22 Keep-Alive Admin Console modules, and 38 live partner/client/sponsor/media WebP logos.  
**Visual Coverage:** 78 full-scroll live application screenshots captured directly from the running public frontend and all 22 Admin Console modules.


| Document Control Field | Specification |
| :--- | :--- |
| Document Reference | SFE-TSL-2026-TM (Version 2.0 — Complete Enterprise Production Edition) |
| Prepared By | SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873 | https://www.sectorfusionenterprise.com) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Accra, Ghana (https://tslsustainability.com) |
| Target Audience | Super Administrators, Administrators, Content Managers, Event Coordinators, Finance Officers, Marketing Officers, and Read-Only Reviewers |
| Platform Footprint | 51 PostgreSQL Tables (100% RLS) | 25 Serverless APIs | 24 Public Views & Portals | 22 Keep-Alive Admin Modules | 38 Official Partner & Media Logos |
| Visual Coverage | 78 Full-Scroll Live Application Screenshots Captured Directly from the Running TSL Platform |
| Issue Date | 25 December 2026 |
| Support Escalation | SectorFusion Enterprise Support Desk — +233 246 904 618 | info@sectorfusionenterprise.com |


## TABLE OF CONTENTS AND ROLE-BASED TRAINING MAP

This Version 2.0 Enterprise Production Training Manual is organized into three operational parts. Part I documents every public page, scrolled section, modal workflow, and attendee self-service portal on tslsustainability.com. Part II delivers step-by-step operating instructions across all 22 Keep-Alive Admin Console modules, including Finance & Payment Challenges, Company Newsletter Studio, Team & Faculty Directory, TOTP Two-Factor Authentication, Multi-Day ICAG/CPD Attendance Matrix, 300 DPI Certificate Batch ZIP Export, Storage Orphan Cleanup, and 37-Table SHA-256 Backup & Restore. Part III supplies end-to-end standard operating playbooks and rapid troubleshooting tables.

| Chapter | Section Title | Primary Staff Audience |
| :--- | :--- | :--- |
| Part I — Ch. 1 | Platform Architecture, Security Separation, Search & Universal Pagination | All Staff |
| Part I — Ch. 2 | Complete Public Website, Readiness Checker, /my-pass, /newsletters & /checkin | All Staff & Management |
| Part II — Ch. 3 | Admin Sign-In, Self-Service Passwords, TOTP 2FA & Keep-Alive Workspace | All Admin Users |
| Part II — Ch. 4 | Module 01: Operations Overview Dashboard (/admin) | Management & All Staff |
| Part II — Ch. 5 | Module 02: Real-Time Site & Page CMS + Global Settings (/admin/cms) | Content Manager, Admin |
| Part II — Ch. 6 | Modules 03 & 04: Advisory Services & TSL Academy (/admin/services, /academy) | Content Manager, Academy Lead |
| Part II — Ch. 7 | Module 05: Events, Registrations, Invoices, Badges, Waitlist & Promos (/admin/events) | Event Coordinator, Finance Officer |
| Part II — Ch. 8 | Modules 06 & 07: Attendance Desk, Venue QR, ICAG/CPD Matrix & Kiosk (/attendance, /kiosk) | Event Coordinator, Front Desk |
| Part II — Ch. 9 | Module 08: Certificates Studio, 300 DPI Export, Emailing & Batch ZIP (/admin/certificates) | Event Coordinator, Academy Lead |
| Part II — Ch. 10 | Modules 09, 10 & 11: CRM, Company Newsletter Studio & Templates (/marketing, /newsletters, /templates) | Marketing Officer, Admin |
| Part II — Ch. 11 | Modules 12 & 13: Partners & Media Directory + Team & Faculty (/admin/partners, /team) | Marketing Officer, Content Manager |
| Part II — Ch. 12 | Module 14: Finance, Payment Challenges, Refund Policies & Webhooks (/admin/finance) | Finance Officer, Super Admin |
| Part II — Ch. 13 | Modules 15, 16 & 17: Ads, Content & Media Library, and Compliance (/ads, /content, /compliance) | Content Manager, Compliance |
| Part II — Ch. 14 | Modules 18 & 19: Users, 8-Role RBAC + 2FA Policies & My Account (/admin/users, /account) | Super Admin, All Staff |
| Part II — Ch. 15 | Modules 20 & 21: Analytics, SEO, Storage Orphan Cleanup & SHA-256 Backups (/analytics, /backups) | Super Admin, IT & Marketing |
| Part II — Ch. 16 | Module 22: System Configuration, Anti-Abuse, Maintenance & Cron Runner (/admin/system) | Super Admin, Finance Officer |
| Part III — Ch. 17 | Standard Operating Playbooks (Events, Finance Disputes, Newsletters & 2FA) | Event, Finance, Marketing & Academy |
| Part III — Ch. 18 | Troubleshooting Guide, Security Rules & SectorFusion Support Desk | All Staff & IT Leads |


### Role-Based Access Control (RBAC) Responsibility Summary

| Assigned Role | Modules Accessible by Default | Typical Staff Assignment |
| :--- | :--- | :--- |
| Super Admin | All 22 modules including 37-table SHA-256 Backup & Restore, Role 2FA Enforcement, System Config, Cron Runner & Anti-Abuse Kill Switch (locked by DB trigger). | CEO / Managing Partner / Technical Lead |
| Admin | Full operational access across CMS, Team, Services, Academy, Events, Attendance, Certificates, Finance, CRM, Newsletters, Templates, Partners, Ads, Media, Compliance & Users. | Operations Director / Executive Assistant |
| Content Manager | Site & Page CMS, Team & Faculty Directory, Advisory Services, TSL Academy, Partners & Media, Interactive Ads, Newsletters, and Content/Media/Careers/Inquiries. | Communications / Editorial Lead |
| Event Coordinator | Events, Badges, Waitlist & Promos, Event Passes, Venue Entrance QR, Per-Session ICAG/CPD Matrix, Front-Desk Kiosk, Walk-In Registration, Certificates & Templates. | Academy & Summit Coordinator |
| Finance Officer | Finance & Disputes Suite (Invoices, Installments, Payment Challenges PC-TSL, Credit Notes CN-TSL, Refund & GRA Tax Policies, Multi-Gateway Webhooks), Registrations & Payment Providers. | Accounts & Finance Officer |
| Marketing Officer | Participant CRM & Campaigns, Company Newsletter Studio, Email & SMS Templates, Interactive Ads, Partners & Media, and SEO/Conversion Funnels. | Marketing & Outreach Lead |
| Viewer | Read-only dashboard, CMS, events, finance summaries, compliance ledgers, and monitoring analytics without write or delete privileges. | Executive Board / Internal Auditor |


---

# Part I: Public Website and Attendee Portals (Frontend Guide)

_Complete scrolled walkthrough of every public route, interactive tool, and attendee self-service portal on tslsustainability.com._


## 1. PLATFORM ARCHITECTURE, SECURITY SEPARATION AND NAVIGATION

The TSL Sustainability and TSL Academy enterprise platform runs on PostgreSQL 17 (51 tables, 100% Row-Level Security, 177 policies, 229 indexes, 18 SQL migrations) paired with Supabase Storage (tsl-media bucket holding 100% WebP logos and imagery plus official PDF documents) and 25 serverless API endpoints. Every page headline, advisory practice, Academy syllabus, partner and media logo, team profile, newsletter issue, event fee, badge format, and certificate template is controlled directly from the 22-module Admin Console.

1. **Real-Time Live Updates Across 13 Tables:** Edits saved in the Admin Console synchronize immediately to open public sessions via Supabase Realtime with zero manual redeployment.
2. **Strict Public / Admin Isolation:** No 'Admin Login' or /admin link appears anywhere in the public header, footer, sitemap, or 404 screen. Staff access https://tslsustainability.com/admin directly via browser bookmark.
3. **Universal Pagination, Range Selection & Advanced Filtering:** All eight public directories (Services, Academy, Events, Insights, Newsletters, Gallery, Careers, and the 38-entry Partners/Clients/Sponsors/Media Directory) provide live search, category/tier filtering, sorting, per-page range selectors, and keyboard-accessible pagination.
4. **Full 10-Scope Global Frontend Search (Ctrl + K):** Clicking the navigation search icon or pressing Ctrl+K (Cmd+K on Mac) runs live hybrid PostgreSQL full-text and trigram search across all 10 scopes: Services, Academy, Events, Insights, Newsletters, Careers, Partners & Media, Team, Gallery, and Page Sections.
5. **Ghana Act 843 Privacy, WCAG 2.2 AA & PWA Readiness:** Every public page renders the floating Accessibility Controls (text zoom, high contrast, readable font, reduced motion), the Act 843 Cookie Preference banner, and Progressive Web App support (manifest.webmanifest + sw.js) for fast repeat loads and offline pass caching.


## 2. COMPLETE PUBLIC WEBSITE AND ATTENDEE PORTAL WALKTHROUGH


### 2.1 Homepage Full Scroll Tour (/)

The Homepage is organized into six high-clarity vertical bands managed dynamically from /admin/cms, /admin/services, /admin/academy, /admin/events, /admin/partners, and /admin/content. Lapsed workshops and expired promotional banners automatically hide from the Homepage so subsequent sections flow cleanly upward without leaving stale dates on screen.

![Figure 1: Homepage Top Band (/) — Institutional Hero, Overflow-Proof Navigation Bar, ISSB Training Partner Highlights, and Core ESG Advisory Services.](training-screenshots/01a-frontend-home-hero-services.png)

*Figure 1: Homepage Top Band (/) — Institutional Hero, Overflow-Proof Navigation Bar, ISSB Training Partner Highlights, and Core ESG Advisory Services.*

![Figure 2: Homepage Scrolled Band 2 (/) — Institutional Impact Platforms and TSL Academy Executive Programmes Showcase.](training-screenshots/01b-frontend-home-impact-academy.png)

*Figure 2: Homepage Scrolled Band 2 (/) — Institutional Impact Platforms and TSL Academy Executive Programmes Showcase.*

![Figure 3: Homepage Scrolled Band 3 (/) — Active Upcoming Events (auto-hiding lapsed dates) and Summit Photo Gallery Preview.](training-screenshots/01c-frontend-home-events-summit.png)

*Figure 3: Homepage Scrolled Band 3 (/) — Active Upcoming Events (auto-hiding lapsed dates) and Summit Photo Gallery Preview.*

![Figure 4: Homepage Scrolled Band 4 (/) — Redesigned Light-Surface Ghana ICAG IFRS S1 & S2 Regulatory Compliance Timeline (01 to 04 Stepper) and Why Choose TSL.](training-screenshots/01d-frontend-home-roadmap-why-tsl.png)

*Figure 4: Homepage Scrolled Band 4 (/) — Redesigned Light-Surface Ghana ICAG IFRS S1 & S2 Regulatory Compliance Timeline (01 to 04 Stepper) and Why Choose TSL.*

![Figure 5: Homepage Scrolled Band 5 (/) — Latest Technical Insights, Thought Leadership, and Executive Consultation Request CTA.](training-screenshots/01e-frontend-home-insights-cta.png)

*Figure 5: Homepage Scrolled Band 5 (/) — Latest Technical Insights, Thought Leadership, and Executive Consultation Request CTA.*

![Figure 6: Homepage Lower Band (/) — Continuous Infinite Partners, Clients, Corporate Sponsors & Media Carousel (with Pause Control & Filter Chips) and Dark Forest Footer.](training-screenshots/01f-frontend-home-carousel-footer.png)

*Figure 6: Homepage Lower Band (/) — Continuous Infinite Partners, Clients, Corporate Sponsors & Media Carousel (with Pause Control & Filter Chips) and Dark Forest Footer.*


### 2.2 Full 10-Scope Global Search Modal (Ctrl + K)

Typing any keyword — such as an institutional partner ('PwC'), media house ('Joy News'), executive name ('Shelter'), newsletter issue ('TSL-NL-2026-01'), or IFRS topic — executes public.search_tsl_content() and displays deduplicated matches grouped with clickable scope chips and official logo thumbnails. Selecting a partner result navigates directly to /about?partner=<slug>#live-partners and opens its Spotlight Logo Zoom Modal.

![Figure 7: 10-Scope Global Search Modal (Ctrl + K) displaying live deduplicated results for 'PwC' across Partners, Gallery, Insights, Events, and Page Sections.](training-screenshots/01g-frontend-global-search-modal.png)

*Figure 7: 10-Scope Global Search Modal (Ctrl + K) displaying live deduplicated results for 'PwC' across Partners, Gallery, Insights, Events, and Page Sections.*


### 2.3 About TSL Sustainability, Leadership Team, 38-Logo Directory & Media Coverage (/about)

The About page combines TSL Sustainability's institutional heritage, Founder's Message, Vision, Mission, Four Commitments, all eight official Leadership & Core Specialist profiles (synced from /admin/team), the full 38-logo Partners, Clients & Corporate Sponsors directory with Search, Classification pills, Tier filter, Sort, Per-Page controls, and a native light-dismiss Spotlight Logo Zoom dialog, followed by the live Admin-backed Press & Broadcast Media Coverage strip (#in-the-media) featuring Ghana's six leading outlets and TSL's Accra office GhanaPostGPS card.

![Figure 8: About Page Top (/about) — Institutional Overview, Corporate Story, and Founder's Message.](training-screenshots/02a-frontend-about-story-founder.png)

*Figure 8: About Page Top (/about) — Institutional Overview, Corporate Story, and Founder's Message.*

![Figure 9: About Page Scrolled (/about#team) — Guiding Commitments and Eight Official Executive Leadership & Specialist Profiles.](training-screenshots/02b-frontend-about-vision-team.png)

*Figure 9: About Page Scrolled (/about#team) — Guiding Commitments and Eight Official Executive Leadership & Specialist Profiles.*

![Figure 10: About Page Scrolled (/about#live-partners) — 38-Entry Partners, Clients & Sponsors Directory with Search, Classification Filters, Sort, and Pagination.](training-screenshots/02c-frontend-about-partners-directory.png)

*Figure 10: About Page Scrolled (/about#live-partners) — 38-Entry Partners, Clients & Sponsors Directory with Search, Classification Filters, Sort, and Pagination.*

![Figure 11: About Page Interactive Dialog — Native Light-Dismiss Partner Logo Zoom Spotlight Modal displaying high-resolution logo, tier details, and official website link.](training-screenshots/02d-frontend-about-partner-spotlight-modal.png)

*Figure 11: About Page Interactive Dialog — Native Light-Dismiss Partner Logo Zoom Spotlight Modal displaying high-resolution logo, tier details, and official website link.*

![Figure 12: About Page Lower Section (/about#in-the-media) — Admin-Backed Ghanaian Press & Broadcast Media Coverage (6 Official Media Logos + Channel Tags) and Accra Office Details.](training-screenshots/02e-frontend-about-media-office.png)

*Figure 12: About Page Lower Section (/about#in-the-media) — Admin-Backed Ghanaian Press & Broadcast Media Coverage (6 Official Media Logos + Channel Tags) and Accra Office Details.*


### 2.4 Advisory Services Directory (/services) and Practice Detail (/services/:slug)

Visitors browse all 13 TSL Sustainability ESG and Assurance advisory practice areas with category filtering and pagination. Clicking any practice card opens its dedicated landing page (/services/:slug) displaying scope deliverables, methodology phases, regulatory alignment, and a direct Request Proposal button.

![Figure 13: Advisory Services Directory (/services) dynamically populated from /admin/services across all 13 ESG & Assurance practices.](training-screenshots/03a-frontend-services-directory.png)

*Figure 13: Advisory Services Directory (/services) dynamically populated from /admin/services across all 13 ESG & Assurance practices.*

![Figure 14: Advisory Service Detail Page (/services/:slug) detailing technical deliverables, stakeholder outcomes, and RFP engagement CTA.](training-screenshots/03b-frontend-service-detail.png)

*Figure 14: Advisory Service Detail Page (/services/:slug) detailing technical deliverables, stakeholder outcomes, and RFP engagement CTA.*


### 2.5 ESG Knowledge Hub & 6-Question Ghana ICAG IFRS S1/S2 Readiness Checker (/esg)

The ESG Knowledge Hub provides TSL's authoritative Ghanaian regulatory guide covering the 2024–2026 Voluntary phase, 1 January 2027 Mandatory SPIE adoption, 1 January 2028 OMA adoption, Scope 1 & 2 GHG boundaries, and ISSA 5000 limited assurance. Scrolling to #readiness-checker launches the interactive 6-Question Ghana ICAG IFRS S1 & S2 Readiness Checker: executives select their regulated entity category, fiscal year-end, and maturity level across four governance/data pillars to receive an instant mandatory filing deadline, readiness score, prioritized gap roadmap, and tailored TSL advisory & Academy recommendations.

![Figure 15: ESG Knowledge Hub (/esg) — Three ESG Pillars, Ghana ICAG Mandatory IFRS S1/S2 Adoption Roadmap, and ISSA 5000 Assurance Overview.](training-screenshots/04a-frontend-esg-hub-roadmap.png)

*Figure 15: ESG Knowledge Hub (/esg) — Three ESG Pillars, Ghana ICAG Mandatory IFRS S1/S2 Adoption Roadmap, and ISSA 5000 Assurance Overview.*

![Figure 16: ESG Hub Scrolled (/esg#readiness-checker) — Completed 6-Question Ghana ICAG IFRS S1/S2 Readiness Checker Scorecard with live maturity rating and action plan.](training-screenshots/04b-frontend-esg-readiness-scorecard.png)

*Figure 16: ESG Hub Scrolled (/esg#readiness-checker) — Completed 6-Question Ghana ICAG IFRS S1/S2 Readiness Checker Scorecard with live maturity rating and action plan.*


### 2.6 TSL Academy Executive Programmes (/academy) and Syllabus Detail (/academy/:slug)

TSL Academy showcases all 9 executive training programmes across In-Person, Virtual, and Hybrid formats with an interactive GHS/USD currency toggle (powered by the Admin FX Rate), built-in Corporate Group Quote Estimator, delivery-mode filters, and pagination. Individual programme pages (/academy/:slug) present full curriculum modules, CPD credit hours, faculty profiles, a Print Syllabus button, and a CAPTCHA-guarded corporate training inquiry modal.

![Figure 17: TSL Academy Portal (/academy) displaying all 9 executive programmes, delivery filters, GHS/USD currency switcher, and group quote estimator.](training-screenshots/05a-frontend-academy-directory.png)

*Figure 17: TSL Academy Portal (/academy) displaying all 9 executive programmes, delivery filters, GHS/USD currency switcher, and group quote estimator.*

![Figure 18: TSL Academy Programme Detail (/academy/:slug) showing full syllabus, learning outcomes, Print Syllabus action, and corporate nomination dialog.](training-screenshots/05b-frontend-academy-program-detail.png)

*Figure 18: TSL Academy Programme Detail (/academy/:slug) showing full syllabus, learning outcomes, Print Syllabus action, and corporate nomination dialog.*


### 2.7 Events Directory, Detail Page and Multi-Delegate Registration Modal (/events)

The Events Hub separates active Upcoming Events from the Past Events Archive with pagination, category filters, and one-click RFC 5545 Calendar Sync (Google Calendar, Outlook, Apple Calendar, .ics download). On any open Event Detail page (/events/:slug), clicking 'Register Individual or Group' opens the guided Registration Modal featuring single or multi-delegate corporate rosters, automatic early-bird and 10% group discounts (3+ delegates), promo code redemption, explicit Refund & Cancellation Policy acceptance, and the event's configured payment mode (Online Checkout + Invoice, Invoice / Bank Transfer Only, or Complimentary).

![Figure 19: Workshops, Summits & Events Directory (/events) displaying open cohorts, past archive toggle, filters, and pagination.](training-screenshots/06a-frontend-events-directory.png)

*Figure 19: Workshops, Summits & Events Directory (/events) displaying open cohorts, past archive toggle, filters, and pagination.*

![Figure 20: Event Detail Page (/events/:slug) showcasing cohort schedule, fee structure, sponsor strip, calendar sync, and Register CTA.](training-screenshots/06b-frontend-event-detail.png)

*Figure 20: Event Detail Page (/events/:slug) showcasing cohort schedule, fee structure, sponsor strip, calendar sync, and Register CTA.*

![Figure 21: Event Registration & Payment Modal showing delegate roster inputs, promo code redemption, refund policy notice, and payment selection.](training-screenshots/07a-frontend-event-registration-modal.png)

*Figure 21: Event Registration & Payment Modal showing delegate roster inputs, promo code redemption, refund policy notice, and payment selection.*

> **Instant Sequential Invoices, QR Passes & 6-Digit PINs:** Upon completing a registration, delegates immediately receive their sequential invoice number (INV-TSL-YYYY-NNNN), registration code, scannable QR pass, and 6-digit feature-phone check-in PIN, and can print an official A4 Invoice or Receipt directly from the confirmation screen or later via /my-pass.


### 2.8 Technical Insights (/news) and Public Company Newsletters Archive (/newsletters)

TSL's editorial technical memos live at /news (/insights), while periodic institutional Company Newsletters live in the dedicated Public Newsletters Archive at /newsletters. Visitors search and filter sent public editions by Edition Type (Quarterly Briefing, Regulatory Alert, Academy Digest, Special Report) with full pagination. Clicking 'Read Edition' opens a printable A4 Reader Modal with Print / Save A4 PDF, PDF Attachment Download (when uploaded), and Copy Link controls.

![Figure 22: Technical Insights & News (/news) featuring category filtering, search, pagination, and OpenGraph article sharing.](training-screenshots/08a-frontend-insights-news.png)

*Figure 22: Technical Insights & News (/news) featuring category filtering, search, pagination, and OpenGraph article sharing.*

![Figure 23: Public Company Newsletters Archive (/newsletters) displaying published institutional editions (TSL-NL-2026-01), filters, and per-page range selector.](training-screenshots/08b-frontend-newsletters-archive.png)

*Figure 23: Public Company Newsletters Archive (/newsletters) displaying published institutional editions (TSL-NL-2026-01), filters, and per-page range selector.*

![Figure 24: Public Newsletter Reader Modal showing formatted edition content, Print / Save A4 PDF action, and shareable link.](training-screenshots/08c-frontend-newsletter-reader-modal.png)

*Figure 24: Public Newsletter Reader Modal showing formatted edition content, Print / Save A4 PDF action, and shareable link.*


### 2.9 Photo Gallery (/gallery), Careers (/careers) and Contact / RFP Desk (/contact)

WebP summit and workshop photo albums (/gallery), all 24 Accra Hybrid career roles with structured JobPosting metadata (/careers), and the Contact & Request for Proposal Desk (/contact) are administered live from /admin/content and /admin/cms. Every public form is protected by PublicFormGuard (Cloudflare Turnstile or built-in cryptographic SVG arithmetic CAPTCHA, hidden honeypot, submission timing check, and persistent IP rate limits). The Contact page also honors Admin GhanaPostGPS visibility settings.

![Figure 25: Photo Gallery (/gallery) rendering WebP event photography albums from Supabase Storage with lightbox viewing and pagination.](training-screenshots/09a-frontend-gallery.png)

*Figure 25: Photo Gallery (/gallery) rendering WebP event photography albums from Supabase Storage with lightbox viewing and pagination.*

![Figure 26: Careers Portal (/careers) indexing all 24 Accra Hybrid roles with department filters, pagination, and online application dialogs.](training-screenshots/10a-frontend-careers.png)

*Figure 26: Careers Portal (/careers) indexing all 24 Accra Hybrid roles with department filters, pagination, and online application dialogs.*

![Figure 27: Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and anti-abuse rate limiting.](training-screenshots/11a-frontend-contact-rfp.png)

*Figure 27: Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and anti-abuse rate limiting.*

![Figure 28: Contact Page Scrolled (/contact) displaying Accra office location, configurable GhanaPostGPS digital address, and direct telephone/email links.](training-screenshots/11b-frontend-contact-office-gps.png)

*Figure 28: Contact Page Scrolled (/contact) displaying Accra office location, configurable GhanaPostGPS digital address, and direct telephone/email links.*


### 2.10 Delegate Self-Service Portal (/my-pass — 3 Dedicated Tabs)

The Delegate Self-Service Portal (/my-pass) eliminates routine support emails by letting attendees manage their entire event journey across three tabs: (1) Pass & Receipt Lookup — retrieve registration QR pass, 6-digit PIN, multi-day session check-in badges, printable A4 Invoice/Receipt, issued Certificate link, and offline localStorage pass caching for low-signal venues; (2) Course Evaluation — submit post-training NPS ratings and faculty feedback; and (3) Payment Challenges & Refund Policy — review TSL's official cancellation/refund tiers, submit a formal payment dispute (e.g., debited but not reflected with 48-hour SLA, duplicate charge, or refund request generating case ID PC-TSL-YYYY-NNNN), and track real-time finance team resolution status.

![Figure 29: Delegate Self-Service Portal (/my-pass) — Tab 1: Pass, Multi-Day Session Badges, Offline Cache & Official Receipt Lookup.](training-screenshots/12a-frontend-mypass-lookup.png)

*Figure 29: Delegate Self-Service Portal (/my-pass) — Tab 1: Pass, Multi-Day Session Badges, Offline Cache & Official Receipt Lookup.*

![Figure 30: Delegate Self-Service Portal (/my-pass?tab=survey) — Tab 2: Post-Workshop Course Evaluation & Net Promoter Score (NPS) Submission.](training-screenshots/12b-frontend-mypass-evaluation.png)

*Figure 30: Delegate Self-Service Portal (/my-pass?tab=survey) — Tab 2: Post-Workshop Course Evaluation & Net Promoter Score (NPS) Submission.*

![Figure 31: Delegate Self-Service Portal (/my-pass?tab=dispute) — Tab 3: Payment Challenge & Refund Request Intake, Refund Tier Policy, and Live Case Tracker.](training-screenshots/12c-frontend-mypass-dispute-refund.png)

*Figure 31: Delegate Self-Service Portal (/my-pass?tab=dispute) — Tab 3: Payment Challenge & Refund Request Intake, Refund Tier Policy, and Live Case Tracker.*


### 2.11 Public Certificate Check (/verify), Opt-Out (/unsubscribe), Mobile Check-In (/checkin) & Maintenance Mode

Employers and regulators confirm any TSL Academy credential at /verify/:code with instant Print, 300 DPI PDF, and 300 DPI PNG export. Email and SMS recipients exercise Ghana Act 843 / RFC 8058 opt-out rights at /unsubscribe. Arriving venue delegates scan the printed entrance QR standee to check in on any smartphone at /checkin (390x844 mobile-first layout). Whenever Full Maintenance Mode is activated from /admin/system, visitors see the zero-flash Maintenance Screen with direct Accra office contacts while /admin remains open to staff.

![Figure 32: Public Certificate Confirmation Portal (/verify/TSL-CERT-2026-IFRS-0001) displaying the full multi-signatory credential and 300 DPI export actions.](training-screenshots/13a-frontend-verify-certificate.png)

*Figure 32: Public Certificate Confirmation Portal (/verify/TSL-CERT-2026-IFRS-0001) displaying the full multi-signatory credential and 300 DPI export actions.*

![Figure 33: RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) recording Ghana Act 843 consent updates to opt_out_logs.](training-screenshots/14a-frontend-unsubscribe.png)

*Figure 33: RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) recording Ghana Act 843 consent updates to opt_out_logs.*

![Figure 34: Mobile-First Venue Entrance Self-Check-In Portal (/checkin at 390x844) with active event selector, session picker, and instant check-in.](training-screenshots/15a-frontend-venue-checkin-mobile.png)

*Figure 34: Mobile-First Venue Entrance Self-Check-In Portal (/checkin at 390x844) with active event selector, session picker, and instant check-in.*

![Figure 35: Zero-Flash Maintenance Mode Public Screen showing scheduled maintenance window and clickable Accra office contacts.](training-screenshots/15b-frontend-maintenance-mode.png)

*Figure 35: Zero-Flash Maintenance Mode Public Screen showing scheduled maintenance window and clickable Accra office contacts.*


---

# Part II: Admin Console Operations Manual (All 22 Modules)

_Complete screen-by-screen Standard Operating Procedures for all 22 Keep-Alive Admin Console modules, security controls, and export engines._


## 3. ADMIN SIGN-IN, TOTP 2FA AND KEEP-ALIVE WORKSPACE

Navigate directly to https://tslsustainability.com/admin in Chrome, Edge, Safari, or Firefox. Enter your official TSL staff email and password, then click 'Sign In to Admin Console'. If your assigned role enforces Two-Factor Authentication (AAL2), you will be prompted for your 6-digit Authenticator app code immediately after password sign-in.

![Figure 36: Direct-URL Admin Console Sign-In Screen (/admin) with TSL branding and self-service Forgot Password workflow.](training-screenshots/16a-admin-login.png)

*Figure 36: Direct-URL Admin Console Sign-In Screen (/admin) with TSL branding and self-service Forgot Password workflow.*

1. **First-Time Invite & Self-Service Password Recovery:** New staff onboard via /admin/accept-invite. Forgotten passwords recover cleanly via /admin/forgot-password and /admin/reset-password with strong complexity enforcement.
2. **Keep-Alive Workspace & Draft Safety:** All 22 Admin modules stay mounted in memory once visited. Switching browser tabs or navigating to another Admin screen to look up an invoice or delegate record preserves unsaved drafts and open dialogs intact.
3. **Universal Pagination, Search & Range Controls:** Every tabular and grid module across the Admin Console offers consistent search, structured filters, per-page range selectors (10/25/50/100 for tables; 12/24/48/96 for card grids), and CSV export.
4. **Quick Command Palette (Ctrl + K) & Density Toggle:** Press Ctrl+K from any module to jump straight to any of the 22 modules, launch the Full-Screen Kiosk, or toggle Comfortable/Compact row density.
5. **Explicit Confirmation Gates:** Every high-impact action (deletions, refunds, certificate revocations, Maintenance Mode, Email Kill Switch, Storage Orphan Purge, and Backup Restore) requires explicit confirmation in an accessible modal dialog.


## 4. MODULE 01: OPERATIONS OVERVIEW DASHBOARD (/admin)

Module 01 is TSL's live executive command center summarizing collected fee revenue (GHS), open events, registered and checked-in delegates, active ad CTR, CRM subscribers, pending inquiries, valid certificates, open payment challenges, seat utilization progress bars, and real-time Paystack/Brevo/SMS provider health.

![Figure 37: Module 01a — Operations Overview Dashboard (/admin) top section showing real-time executive KPIs and header operational status indicators.](training-screenshots/17a-admin-dashboard-top.png)

*Figure 37: Module 01a — Operations Overview Dashboard (/admin) top section showing real-time executive KPIs and header operational status indicators.*

![Figure 38: Module 01b — Operations Overview Dashboard (/admin) scrolled lower section displaying cohort seat utilization, recent operational activity, and provider health.](training-screenshots/17b-admin-dashboard-lower.png)

*Figure 38: Module 01b — Operations Overview Dashboard (/admin) scrolled lower section displaying cohort seat utilization, recent operational activity, and provider health.*

1. **Monitor Header Status Pills:** The top bar displays live Operational vs. Maintenance status plus an amber Inbox count whenever unread Contact/RFP inquiries or accessibility reports await triage.
2. **Review Provider Health Before Event Launches:** Confirm Paystack, Brevo SMTP/API, and SMS gateways show healthy check statuses prior to opening registration or sending newsletter broadcasts.
3. **Click Any KPI Card to Drill Down:** Use quick links or Ctrl+K to jump straight into Finance, Events, Attendance, or Compliance ledgers.


## 5. MODULE 02: REAL-TIME SITE & PAGE CMS (/admin/cms)

Module 02 controls all seeded page sections across the public website, Header & Footer navigation menus, Global Organization Settings, Brand Logos, Social Media links, SEO defaults, GhanaPostGPS visibility toggles, downloadable Company Profile PDF, indicative GHS/USD Exchange Rate, and dynamic /robots.txt AI-crawler directives.

![Figure 39: Module 02a — Site & Page CMS (/admin/cms) listing page-filterable content sections with live publish badges and section editors.](training-screenshots/18a-admin-cms-sections.png)

*Figure 39: Module 02a — Site & Page CMS (/admin/cms) listing page-filterable content sections with live publish badges and section editors.*

![Figure 40: Module 02b — Brand & Global Settings (/admin/cms?tab=settings) scrolled to GhanaPostGPS contact visibility controls, Company Profile PDF upload, and FX Rate configuration.](training-screenshots/19a-admin-cms-settings.png)

*Figure 40: Module 02b — Brand & Global Settings (/admin/cms?tab=settings) scrolled to GhanaPostGPS contact visibility controls, Company Profile PDF upload, and FX Rate configuration.*

1. **Edit Page Copy & Media Live:** Filter by Page (Home, About, Services, ESG, Academy, Events, Contact), click 'Edit', update text or upload WebP photography, and click 'Save Section' to publish immediately via Realtime.
2. **Toggle GhanaPostGPS Contact Visibility:** In Brand & Global Settings, enter TSL's Accra GhanaPostGPS digital address and toggle whether it renders in the site footer and Contact page.
3. **Upload Company Profile PDF & Set Indicative FX Rate:** Upload the latest TSL Corporate Profile PDF (served on public download links) and update the indicative GHS-to-USD exchange rate used by the Academy currency switcher and Finance policy.


## 6. MODULES 03 & 04: ADVISORY SERVICES AND TSL ACADEMY


### 6.1 Module 03: Advisory Services Manager (/admin/services)

Manage all 13 ESG, GHG Accounting, IFRS S1/S2 Readiness, Green Finance, and ISSA 5000 Assurance practices. Records published here automatically synchronize to /services, /services/:slug, /sitemap.xml, 10-scope Global Search, and the public AI MCP server.

![Figure 41: Module 03 — Advisory Services Manager (/admin/services) managing all 13 ESG consulting practices with search, sort order, and featured toggles.](training-screenshots/20a-admin-services.png)

*Figure 41: Module 03 — Advisory Services Manager (/admin/services) managing all 13 ESG consulting practices with search, sort order, and featured toggles.*


### 6.2 Module 04: TSL Academy Manager (/admin/academy)

Administer all 9 executive training programmes across In-Person, Virtual, and Hybrid delivery modes, including structured syllabus modules, CPD hours, pricing tiers, target audiences, faculty leads, and WebP cover photography.

![Figure 42: Module 04 — TSL Academy Manager (/admin/academy) governing executive training curricula, delivery formats, and pricing guidance.](training-screenshots/21a-admin-academy.png)

*Figure 42: Module 04 — TSL Academy Manager (/admin/academy) governing executive training curricula, delivery formats, and pricing guidance.*

1. **Add or Update a Practice or Programme:** Click '+ New Service' or '+ New Programme', complete title, URL slug, summary, deliverables or curriculum modules, upload a WebP cover image, and enable 'Published'.
2. **Control Ordering & Homepage Promotion:** Adjust numeric 'Sort Order' (ascending priority) and toggle 'Featured' to highlight flagship IFRS S1/S2 cohorts on the Homepage.


## 7. MODULE 05: EVENTS, REGISTRATIONS, BADGES, WAITLIST & PROMOS (/admin/events)

Module 05 orchestrates the complete event lifecycle across six tabs: Events Catalogue, Registrations & Invoices, Check-In & Physical Badge Studio, Waitlist Management, Promo Codes, and Post-Event Feedback Surveys.

![Figure 43: Module 05a — Events Operations Catalogue (/admin/events) managing cohorts, seat caps, early-bird/group pricing, and per-event payment modes.](training-screenshots/22a-admin-events-overview.png)

*Figure 43: Module 05a — Events Operations Catalogue (/admin/events) managing cohorts, seat caps, early-bird/group pricing, and per-event payment modes.*

![Figure 44: Module 05b — Registrations & Invoices Tab (/admin/events?tab=registrations) with walk-in booking, A4 Invoice modal trigger, email dispatch, and payment reconciliation.](training-screenshots/23a-admin-events-registrations.png)

*Figure 44: Module 05b — Registrations & Invoices Tab (/admin/events?tab=registrations) with walk-in booking, A4 Invoice modal trigger, email dispatch, and payment reconciliation.*

![Figure 45: Module 05c — International Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) supporting 8 print standards, role bands, and sponsor strips.](training-screenshots/24a-admin-events-badges.png)

*Figure 45: Module 05c — International Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) supporting 8 print standards, role bands, and sponsor strips.*

![Figure 46: Module 05d — Promo Codes, Discount Rules, Waitlist & Post-Event Surveys Tab (/admin/events?tab=promos) managing institutional discount vouchers and redemption caps.](training-screenshots/24b-admin-events-waitlist-promos.png)

*Figure 46: Module 05d — Promo Codes, Discount Rules, Waitlist & Post-Event Surveys Tab (/admin/events?tab=promos) managing institutional discount vouchers and redemption caps.*

1. **Configure Per-Event Payment Modes & Group Pricing:** Choose Online Checkout + Invoice, Invoice / Bank Transfer Only, or Complimentary/Free registration, alongside Early-Bird cutoffs and automatic 10% group discounts (3+ delegates).
2. **Issue, Print & Email Sequential Invoices:** Click the Invoice button on any registration to preview INV-TSL-YYYY-NNNN, print exact 1-page A4 output, email it directly to the corporate billing contact, or reconcile payment status.
3. **Design & Print International Physical Badges:** Choose from 8 standards (90x125mm TSL Pouch, ISO 7810 CR80 PVC Landscape/Portrait, ISO A6 Summit, 4x6 Thermal Fanfold, 4x3 Lanyard, 62x100mm Adhesive Thermal Label, or Custom mm) and select Single Thermal/PVC or Multi-Up A4 Sheet with hairline crop marks.
4. **Manage Promo Codes, Waitlists & Surveys:** Create percentage or fixed-amount institutional promo codes with expiry dates and usage caps, promote waitlisted delegates when seats open, and review post-workshop NPS feedback.


## 8. MODULES 06 & 07: ATTENDANCE DESK, VENUE QR, ICAG/CPD MATRIX & KIOSK

Module 06 (/admin/attendance) and Module 07 (/admin/kiosk) run venue arrival desks across smartphones, basic feature phones, walk-in registrations, and multi-day executive workshops requiring formal ICAG/CPD regulator sign-in evidence.

![Figure 47: Module 06a — Event Passes & Attendance Desk (/admin/attendance) showing pass search, live Badge Print Queue, Venue Entrance QR, and Walk-In Desk actions.](training-screenshots/25a-admin-attendance-passes.png)

*Figure 47: Module 06a — Event Passes & Attendance Desk (/admin/attendance) showing pass search, live Badge Print Queue, Venue Entrance QR, and Walk-In Desk actions.*

![Figure 48: Module 06b — Venue Entrance Self-Check-In QR Modal with All-Live or Single-Event mode, printable A4 standee, and mobile /checkin preview link.](training-screenshots/26a-admin-attendance-venue-qr.png)

*Figure 48: Module 06b — Venue Entrance Self-Check-In QR Modal with All-Live or Single-Event mode, printable A4 standee, and mobile /checkin preview link.*

![Figure 49: Module 06c — Per-Session Attendance Matrix & ICAG/CPD Regulator Sign-In Sheet (/admin/attendance?tab=register) supporting multi-day tracking, official A4 sign-in printing, and CSV export.](training-screenshots/26b-admin-attendance-session-matrix.png)

*Figure 49: Module 06c — Per-Session Attendance Matrix & ICAG/CPD Regulator Sign-In Sheet (/admin/attendance?tab=register) supporting multi-day tracking, official A4 sign-in printing, and CSV export.*

![Figure 50: Module 07 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) built for rapid lobby QR/barcode scanning, 6-digit PIN lookup, and instant thermal/PVC badge printing.](training-screenshots/27a-admin-kiosk.png)

*Figure 50: Module 07 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) built for rapid lobby QR/barcode scanning, 6-digit PIN lookup, and instant thermal/PVC badge printing.*

1. **Print the A4 Venue Entrance QR Standee:** Before doors open, click 'Venue Entrance QR', choose Single Event or All Live Events, and print the A4 standee. Delegates scanning it at /checkin appear immediately in the live Badge Print Queue.
2. **Run Multi-Day Session Attendance Tracking:** Switch the active session label (e.g., Day 1 Morning, Day 1 Afternoon, Day 2 Practical Lab) before scanning so every check-in stamps the exact session in attendance_logs.
3. **Export Official ICAG / CPD Regulator Sign-In Sheets:** Open the Attendance Register tab (?tab=register) to view the Per-Session Attendance Matrix across all workshop days. Click 'Print Official A4 ICAG/CPD Sign-In Sheet' for stamped signature sheets or 'Export ICAG/CPD CSV' for regulator submission.
4. **Check In Feature-Phone & Walk-In Guests:** Click '+ Walk-In / Feature Phone' or enter a delegate's 6-digit SMS PIN in /admin/kiosk to log arrival and trigger instant lanyard badge printing.


## 9. MODULE 08: CERTIFICATES STUDIO, 300 DPI EXPORT & BATCH ZIP (/admin/certificates)

Module 08 designs unlimited custom certificate templates per event type (Executive Workshop, Summit, Masterclass, Webinar, Clinic, Conference, Training), switches cleanly between Digital Signatures and Manual Wet-Ink Signing, bulk-issues credentials to checked-in attendees, emails 300 DPI PDF certificates directly to graduates, and generates single-click Event Batch .zip archives.

![Figure 51: Module 08a — Multi-Event Certificates Library (/admin/certificates) displaying event-type filter pills, layout templates, and Bulk Issue controls.](training-screenshots/28a-admin-certificates-designer.png)

*Figure 51: Module 08a — Multi-Event Certificates Library (/admin/certificates) displaying event-type filter pills, layout templates, and Bulk Issue controls.*

![Figure 52: Module 08b — Live 300 DPI WYSIWYG Certificate Preview & 1-to-3 Signatory Builder showing Digital vs. Manual Wet-Ink signing controls.](training-screenshots/28b-admin-certificates-preview.png)

*Figure 52: Module 08b — Live 300 DPI WYSIWYG Certificate Preview & 1-to-3 Signatory Builder showing Digital vs. Manual Wet-Ink signing controls.*

![Figure 53: Module 08c — Issued Certificates Registry (/admin/certificates?tab=issued) featuring paginated graduate search, Email 300 DPI PDF button, Event Batch ZIP download, and revocation controls.](training-screenshots/29a-admin-certificates-issued.png)

*Figure 53: Module 08c — Issued Certificates Registry (/admin/certificates?tab=issued) featuring paginated graduate search, Email 300 DPI PDF button, Event Batch ZIP download, and revocation controls.*

1. **Configure Layout Preset & Signatory Mode:** Choose Classic Institutional, Modern Executive, Gold Seal Summit, or Minimal Academic in A4 Landscape or Portrait. Add 1–3 signatories with transparent PNG/WebP signatures and toggle the master 'Digital Signatures / Manual Wet-Ink Signing' switch as needed.
2. **Bulk Issue Credentials to Checked-In Delegates:** After a cohort closes, click 'Bulk Issue Checked-In', select the event and template, and issue unique verifiable codes (TSL-CERT-YYYY-XXXX) with QR verification URLs to every attended participant.
3. **Email 300 DPI PDFs & Download Event Batch .zip:** From the Issued Registry (?tab=issued), click 'Email 300 DPI PDF' on any row (or batch-send to all recipients) to dispatch crisp press-grade PDF credentials via Brevo, or click 'Download Event Batch (.zip)' to archive every 300 DPI certificate PDF in one structured zip file for print houses or corporate HR.


## 10. MODULES 09, 10 & 11: CRM, COMPANY NEWSLETTER STUDIO & TEMPLATES


### 10.1 Module 09: Participant CRM & Campaigns (/admin/marketing)

Deduplicated participant contacts captured from registrations, Academy inquiries, and newsletter sign-ups live in /admin/marketing with explicit email/SMS opt-in tracking, tagging, pagination, CSV export, and targeted Email & SMS campaign broadcasts.

![Figure 54: Module 09 — Participant CRM & Campaigns (/admin/marketing) showing deduplicated contacts, opt-in flags, filters, and broadcast tools.](training-screenshots/30a-admin-marketing-crm.png)

*Figure 54: Module 09 — Participant CRM & Campaigns (/admin/marketing) showing deduplicated contacts, opt-in flags, filters, and broadcast tools.*


### 10.2 Module 10: Company Newsletter Studio (/admin/newsletters)

Module 10 provides a complete institutional publishing studio for TSL Sustainability periodic briefings and digests (sequential issue numbers TSL-NL-YYYY-NN). Staff author issues in Markdown with WebP cover photography and optional PDF attachments, preview responsive Desktop and Mobile branded HTML email layouts via /api/newsletters, send authenticated Test Emails, publish directly to the public /newsletters archive, schedule automated cron delivery, or trigger cursor-resumable chunked broadcasts with Ghana Act 843 one-click unsubscribe links.

![Figure 55: Module 10a — Company Newsletter Studio (/admin/newsletters) displaying KPI summary cards, sequential issues (TSL-NL-2026-01, TSL-NL-2027-01), search, filters, and pagination.](training-screenshots/30b-admin-newsletters-editions.png)

*Figure 55: Module 10a — Company Newsletter Studio (/admin/newsletters) displaying KPI summary cards, sequential issues (TSL-NL-2026-01, TSL-NL-2027-01), search, filters, and pagination.*

![Figure 56: Module 10b — Live Branded HTML Email Preview Dialog rendered via /api/newsletters with Desktop/Mobile viewport toggle and Send Test Email control.](training-screenshots/30c-admin-newsletters-preview.png)

*Figure 56: Module 10b — Live Branded HTML Email Preview Dialog rendered via /api/newsletters with Desktop/Mobile viewport toggle and Send Test Email control.*

![Figure 57: Module 10c — Newsletter Subscribers Tab (/admin/newsletters?tab=subscribers) managing opted-in recipients, segmentation tags, quick subscriber addition, and pagination.](training-screenshots/30d-admin-newsletters-subscribers.png)

*Figure 57: Module 10c — Newsletter Subscribers Tab (/admin/newsletters?tab=subscribers) managing opted-in recipients, segmentation tags, quick subscriber addition, and pagination.*

1. **Compose a New Institutional Edition:** Click '+ New Edition', enter headline, Edition Type, Markdown content, upload a WebP cover image and optional PDF report attachment, and select target audience (All Opted-In Subscribers, Event Alumni, Advisory Leads, or Tagged Segment).
2. **Review Desktop/Mobile HTML Preview & Send Test:** Click the 'Preview Email HTML' action on any draft edition to confirm typography, logo header, and Act 843 footer in both Desktop and Mobile frames, then send a Test Email to your own inbox.
3. **Broadcast or Schedule Automated Delivery:** Either click 'Send Now' (chunked cursor-resumable delivery with live progress) or set a future Scheduled Date/Time so /api/cron-jobs dispatches the edition automatically and publishes it to /newsletters.


### 10.3 Module 11: Custom Email & SMS Template Studio (/admin/templates)

Manage all transactional Email and GSM-7 SMS templates with clickable {{merge_tag}} insertion chips, sandboxed HTML preview, live GSM-7 vs. UCS-2 SMS segment counter, active/default trigger assignment, and authenticated Test Send.

![Figure 58: Module 11 — Custom Email & SMS Template Studio (/admin/templates) with paginated template list, channel/trigger filters, merge tags, and GSM-7 counter.](training-screenshots/31a-admin-templates.png)

*Figure 58: Module 11 — Custom Email & SMS Template Studio (/admin/templates) with paginated template list, channel/trigger filters, merge tags, and GSM-7 counter.*

> **Keeping Ghana SMS Spend Efficient with GSM-7 Encoding:** Keep SMS templates strictly in plain GSM-7 text without emojis or special symbols (160 characters per single SMS segment). Unicode characters cut segment capacity to 70 characters and double gateway credit usage. Always check the live GSM-7 badge before saving.


## 11. MODULES 12 & 13: PARTNERS & MEDIA DIRECTORY AND TEAM & FACULTY


### 11.1 Module 12: Partners, Clients, Sponsors & Media Manager (/admin/partners)

Module 12 governs all 38 live institutional Partners, Clients, Corporate Sponsors, and Press & Broadcast Media outlets (38/38 official WebP logos stored in tsl-media/partners/ with zero external hotlinks). Staff toggle between Visual Card Grid (with 12/24/48/96 pagination) and Data Table views, assign one of 9 tiers, set Media Channel badges (TV, Radio, Print & Digital, Digital, TV & Radio) for media partners, reorder display priority, and control Homepage carousel visibility.

![Figure 59: Module 12a — Partners, Clients, Sponsors & Media Manager (/admin/partners) Card Grid displaying live WebP logos and 12/24/48/96 pagination bar.](training-screenshots/32a-admin-partners-grid.png)

*Figure 59: Module 12a — Partners, Clients, Sponsors & Media Manager (/admin/partners) Card Grid displaying live WebP logos and 12/24/48/96 pagination bar.*

![Figure 60: Module 12b — Partners Manager filtered to Media Partners displaying all 6 official Ghanaian press & broadcast WebP logos with Media Channel badges.](training-screenshots/32b-admin-partners-media-channel.png)

*Figure 60: Module 12b — Partners Manager filtered to Media Partners displaying all 6 official Ghanaian press & broadcast WebP logos with Media Channel badges.*


### 11.2 Module 13: Team & Faculty Directory (/admin/team)

Module 13 administers all eight official TSL Leadership & Core Specialist profiles with biographies, credentials, executive roles, certificate signatory alignment, pagination, and a Batch Portrait Dropzone that converts uploaded executive headshots to crisp WebP and synchronizes directly to /about#team.

![Figure 61: Module 13 — Team & Faculty Directory (/admin/team) managing all 8 official executive/specialist profiles, Batch Portrait Upload, and live About page sync.](training-screenshots/32c-admin-team-faculty.png)

*Figure 61: Module 13 — Team & Faculty Directory (/admin/team) managing all 8 official executive/specialist profiles, Batch Portrait Upload, and live About page sync.*


## 12. MODULE 14: FINANCE, INVOICING, PAYMENT CHALLENGES & REFUND POLICIES (/admin/finance)

Module 14 is TSL's dedicated financial operations and dispute resolution console structured across five tabs: Invoices & Partial Installments, Payment Challenges & Disputes Desk, Credit Notes, Refund & Ghana GRA Tax Policies, and Multi-Gateway Webhooks Audit.

![Figure 62: Module 14a — Finance & Billing Console (/admin/finance) showing revenue KPIs, sequential invoices (INV-TSL-YYYY-NNNN), partial installment tracking, and CSV export.](training-screenshots/33a-admin-finance-invoices.png)

*Figure 62: Module 14a — Finance & Billing Console (/admin/finance) showing revenue KPIs, sequential invoices (INV-TSL-YYYY-NNNN), partial installment tracking, and CSV export.*

![Figure 63: Module 14b — Payment Challenges & Disputes Desk (/admin/finance?tab=challenges) managing PC-TSL-YYYY-NNNN cases, 48-hour SLA alerts, 1-click Reconcile, Refund Approval, and A4 Case Dossier print.](training-screenshots/33b-admin-finance-challenges.png)

*Figure 63: Module 14b — Payment Challenges & Disputes Desk (/admin/finance?tab=challenges) managing PC-TSL-YYYY-NNNN cases, 48-hour SLA alerts, 1-click Reconcile, Refund Approval, and A4 Case Dossier print.*

![Figure 64: Module 14c — Refund Policy & Ghana GRA Tax Configuration (/admin/finance?tab=policies) setting cancellation refund tiers, GRA TIN, itemized VAT/NHIL/GETFund/COVID rates, and indicative GHS/USD FX rate.](training-screenshots/33c-admin-finance-policies.png)

*Figure 64: Module 14c — Refund Policy & Ghana GRA Tax Configuration (/admin/finance?tab=policies) setting cancellation refund tiers, GRA TIN, itemized VAT/NHIL/GETFund/COVID rates, and indicative GHS/USD FX rate.*

![Figure 65: Module 14d — Credit Notes (CN-TSL-YYYY-NNNN) & Multi-Gateway Webhook Audit (/admin/finance?tab=webhooks) tracing Paystack, Stripe, Flutterwave, and Hubtel settlement events.](training-screenshots/33d-admin-finance-credit-webhooks.png)

*Figure 65: Module 14d — Credit Notes (CN-TSL-YYYY-NNNN) & Multi-Gateway Webhook Audit (/admin/finance?tab=webhooks) tracing Paystack, Stripe, Flutterwave, and Hubtel settlement events.*

1. **Track Full & Partial Corporate Installments:** Open the Invoices tab to log corporate bank deposits or partial installments against any INV-TSL-YYYY-NNNN invoice; remaining balances recalculate automatically and transition to Paid once settled.
2. **Resolve Payment Challenges Within the 48-Hour SLA:** In the Payment Challenges tab (?tab=challenges), filter open PC-TSL-YYYY-NNNN cases (Deducted Not Reflected, Duplicate Charge, Refund Request, Bank Transfer Uncredited). Use 'Reconcile & Mark Paid' when bank/Paystack settlement is confirmed, or 'Approve Refund & Issue Credit Note' to generate CN-TSL-YYYY-NNNN and trigger the Paystack Refund API automatically.
3. **Print Formal A4 Case Dossiers & Financial CSVs:** Open any payment challenge row and click 'Print A4 Case Dossier' for audit committee or bank chargeback documentation, and export filtered invoice or credit-note registers to CSV.
4. **Maintain Refund Tiers & Ghana GRA Tax Policy:** In the Policies tab (?tab=policies), configure TSL's official cancellation notice windows (e.g., 14+ days full refund, 7–13 days 50% refund or credit transfer, under 7 days delegate substitution), GRA TIN, tax lines, and invoice bank account details.


## 13. MODULES 15, 16 & 17: ADS, CONTENT & MEDIA LIBRARY, AND COMPLIANCE


### 13.1 Module 15: Interactive Ad Campaigns (/admin/ads)

Schedule Announcement Bars, Hero Spotlights, Inline Banners, Slide-In Cards, and Modal Offers with automatic start/end expiry (enforced live and via /api/cron-jobs), countdown timers, target route rules, and real-time impression/click CTR tracking.

![Figure 66: Module 15 — Interactive Ad Campaigns Manager (/admin/ads) showing active placements, scheduling dates, auto-expired campaign status, and CTR metrics.](training-screenshots/34a-admin-ads.png)

*Figure 66: Module 15 — Interactive Ad Campaigns Manager (/admin/ads) showing active placements, scheduling dates, auto-expired campaign status, and CTR metrics.*


### 13.2 Module 16: Content, Media Library, Careers & Inquiries (/admin/content)

Manage Insights articles, paginated WebP Photo Gallery albums, 24 Accra Hybrid Career postings, and Contact/RFP/Academy Inquiries across four unified tabs with protected check_media_references() deletion checks across all 16 referencing tables.

![Figure 67: Module 16a — Content & Media Library (/admin/content) managing Technical Insights, editorial status, and SEO slugs.](training-screenshots/35a-admin-content-news.png)

*Figure 67: Module 16a — Content & Media Library (/admin/content) managing Technical Insights, editorial status, and SEO slugs.*

![Figure 68: Module 16b — Paginated Media Gallery Grid (/admin/content?tab=gallery) with batch WebP upload and protected 'In Use' reference badges.](training-screenshots/35b-admin-content-gallery-grid.png)

*Figure 68: Module 16b — Paginated Media Gallery Grid (/admin/content?tab=gallery) with batch WebP upload and protected 'In Use' reference badges.*


### 13.3 Module 17: Compliance & Accessibility (/admin/compliance)

Audit persistent Ghana Data Protection Act, 2012 (Act 843) cookie consent receipts, Global Privacy Control signals, RFC 8058 Email/SMS opt-out logs, and WCAG 2.2 AA Accessibility Feedback tickets.

![Figure 69: Module 17 — Compliance & Governance Console (/admin/compliance) tracking Act 843 consent records, opt-outs, and accessibility tickets.](training-screenshots/36a-admin-compliance.png)

*Figure 69: Module 17 — Compliance & Governance Console (/admin/compliance) tracking Act 843 consent records, opt-outs, and accessibility tickets.*


## 14. MODULES 18 & 19: USERS, RBAC + 2FA POLICIES AND MY ACCOUNT


### 14.1 Module 18: Users, 8-Role RBAC & Role 2FA Enforcement (/admin/users)

Onboard staff via secure email invites, assign or rotate roles, review each user's live TOTP 2FA enrollment badge, edit the 8-role x 25-permission matrix atomically, and toggle role-level mandatory Two-Factor Authentication (mfa_required_roles) so privileged roles such as Super Admin and Finance Officer always require AAL2 authenticator codes.

![Figure 70: Module 18 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive 8-Role x 25-Permission Matrix and Role-Based Mandatory 2FA Enforcement toggles.](training-screenshots/37a-admin-users-rbac.png)

*Figure 70: Module 18 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive 8-Role x 25-Permission Matrix and Role-Based Mandatory 2FA Enforcement toggles.*

> **Permanent Super Admin Database Safeguards:** PostgreSQL triggers permanently protect all 25 permissions on super_admin and block any request attempting to demote, deactivate, or delete the last active Super Administrator, preventing administrative lockout.


### 14.2 Module 19: My Account & TOTP Two-Factor Authentication (/admin/account)

Every staff member updates their profile details, portrait, and password independently in /admin/account, and enrolls or rotates their TOTP Two-Factor Authenticator (compatible with Google Authenticator, Microsoft Authenticator, Authy, or 1Password) by scanning the generated QR code and confirming a 6-digit code.

![Figure 71: Module 19 — My Account & Security (/admin/account) scrolled to the Two-Factor Authentication (TOTP 2FA) enrollment and factor management panel.](training-screenshots/38a-admin-account-2fa.png)

*Figure 71: Module 19 — My Account & Security (/admin/account) scrolled to the Two-Factor Authentication (TOTP 2FA) enrollment and factor management panel.*


## 15. MODULES 20 & 21: ANALYTICS, STORAGE HYGIENE & SHA-256 BACKUPS


### 15.1 Module 20: Analytics, SEO, Core Web Vitals, Funnels & Storage Hygiene (/admin/analytics)

Module 20 consolidates four observability tabs backed by /api/monitoring: Supabase DB & Storage (51/51 RLS coverage, PostgreSQL size, per-table metrics, Storage Orphan Hygiene scanner & safe purge), SEO & AI Discovery (/sitemap.xml, /robots.txt, /llms.txt, /api/mcp health), Performance & Core Web Vitals (p50/p75 LCP, INP, CLS, FCP, TTFB), and Conversion Funnels (Organic/AI Discovery + 7-stage CTA-to-Attendance funnel).

![Figure 72: Module 20a — Analytics & Monitoring (/admin/analytics) displaying live Supabase PostgreSQL 17 metrics, 100% RLS coverage, and tsl-media storage usage.](training-screenshots/39a-admin-analytics-top.png)

*Figure 72: Module 20a — Analytics & Monitoring (/admin/analytics) displaying live Supabase PostgreSQL 17 metrics, 100% RLS coverage, and tsl-media storage usage.*

![Figure 73: Module 20b — Storage Hygiene & Orphan Cleanup Panel (/admin/analytics scrolled) scanning tsl-media across all 16 database tables for unreferenced files with selective purge.](training-screenshots/39b-admin-analytics-orphans.png)

*Figure 73: Module 20b — Storage Hygiene & Orphan Cleanup Panel (/admin/analytics scrolled) scanning tsl-media across all 16 database tables for unreferenced files with selective purge.*

![Figure 74: Module 20c — SEO, AI Discovery & CTA-to-Attendance Conversion Funnels (/admin/analytics?tab=funnels) tracking Organic, AI Search, and registration conversion rates.](training-screenshots/39c-admin-analytics-funnels.png)

*Figure 74: Module 20c — SEO, AI Discovery & CTA-to-Attendance Conversion Funnels (/admin/analytics?tab=funnels) tracking Organic, AI Search, and registration conversion rates.*

1. **Run Monthly Storage Orphan Hygiene Scans:** Scroll to the Storage Hygiene card on the Database & Storage tab and click 'Scan for Orphaned Files'. Review thumbnails, MIME filters, and byte sizes; select truly obsolete uploads and purge cleanly behind a confirmation modal.
2. **Monitor Core Web Vitals & AI Discovery:** Review p75 LCP/INP/CLS ratings and SEO checklists after publishing major landing page updates or new campaigns.


### 15.2 Module 21: Enterprise 37-Table SHA-256 Backup & Restore (/admin/backups)

Restricted to Super Administrators, /admin/backups exports canonical JSON snapshots covering all 37 application tables (SCHEMA_VERSION = '018', including newsletters, finance/invoices/payment challenges/credit notes, team profiles, partners, events, certificates, and CMS) sealed with a SHA-256 checksum and logged in the paginated system_backups ledger. Restoring any snapshot requires mandatory Dry-Run Validation (confirming SHA-256 integrity and displaying a side-by-side table row diff) followed by an explicit typed confirmation gate.

![Figure 75: Module 21 — Enterprise Backup & Restore Console (/admin/backups) for 37-table Schema 018 SHA-256 JSON snapshots, Dry-Run Validation, and paginated history.](training-screenshots/40a-admin-backups.png)

*Figure 75: Module 21 — Enterprise Backup & Restore Console (/admin/backups) for 37-table Schema 018 SHA-256 JSON snapshots, Dry-Run Validation, and paginated history.*


## 16. MODULE 22: SYSTEM CONFIGURATION, ANTI-ABUSE, MAINTENANCE & CRON (/admin/system)

Module 22 centralizes Payment, Email, and SMS provider credentials, Outbound Email Anti-Abuse protection, Zero-Flash Maintenance Mode, Scheduled Automation & Cron Runner (/api/cron-jobs), and chronological Audit Logs.

![Figure 76: Module 22a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with encrypted storage and live Test Provider diagnostics.](training-screenshots/41a-admin-system-providers.png)

*Figure 76: Module 22a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with encrypted storage and live Test Provider diagnostics.*

![Figure 77: Module 22b — Email Security & Anti-Abuse Controls (/admin/system?tab=anti-abuse) displaying Master Outbound Email Kill Switch, CAPTCHA mode, daily cap, and blocked-attempt audit log.](training-screenshots/41b-admin-system-antiabuse.png)

*Figure 77: Module 22b — Email Security & Anti-Abuse Controls (/admin/system?tab=anti-abuse) displaying Master Outbound Email Kill Switch, CAPTCHA mode, daily cap, and blocked-attempt audit log.*

![Figure 78: Module 22c — Maintenance Mode & Scheduled Automation Cron Runner (/admin/system?tab=maintenance) controlling zero-flash downtime windows and on-demand /api/cron-jobs execution.](training-screenshots/41c-admin-system-maintenance-cron.png)

*Figure 78: Module 22c — Maintenance Mode & Scheduled Automation Cron Runner (/admin/system?tab=maintenance) controlling zero-flash downtime windows and on-demand /api/cron-jobs execution.*

1. **Test Providers Before Switching Sandbox to Live:** After entering live Paystack, Brevo, or Ghana SMS credentials, always click 'Test Provider' to confirm connectivity before opening paid cohort registrations.
2. **Operate Outbound Email Anti-Abuse Safely:** Keep 'Disable Automated Replies to External Public Submitters' enabled so automated bots cannot trigger outgoing email from @tslsustainability.com. If abuse is ever detected, flip the Master Outbound Email Kill Switch OFF to fail closed instantaneously.
3. **Trigger or Monitor Scheduled Automation (/api/cron-jobs):** Vercel Cron automatically runs /api/cron-jobs on schedule to transition lapsed events to Completed, deactivate expired ad campaigns, dispatch 7-day and 24-hour workshop reminders, flag overdue invoices, and send scheduled newsletters. Super Admins can also trigger an idempotent manual run from the Maintenance & Automation tab.
4. **Use Downtime Banner vs. Full Maintenance Mode:** Enable the non-blocking Scheduled Downtime Banner 12–24 hours ahead of planned upgrades, and activate Zero-Flash Full Maintenance Mode only during active cutover windows (always switching it back OFF immediately upon completion).


---

# Part III: Operational Playbooks, Finance SOPs and Support Escalation

_Repeatable Standard Operating Procedures for TSL events, finance dispute handling, newsletters, 2FA security, and rapid incident resolution._


## 17. STANDARD OPERATING PLAYBOOKS

| Operational Workflow | Step-by-Step Action Checklist | Primary Admin Modules |
| :--- | :--- | :--- |
| 1. Pre-Event Launch (2–4 Weeks Out) | Create event with early-bird/group pricing, payment mode & promo codes; link sponsors; run Paystack/Brevo/SMS 'Test Provider'; configure Badge & Certificate templates; publish Interactive Ad spotlight; broadcast Email & GSM-7 SMS invite. | /events, /partners, /ads, /templates, /marketing |
| 2. Registration, Installments & Billing | Track seat fill on Dashboard; issue and email INV-TSL-YYYY-NNNN invoices; log partial corporate bank installments or mark Paid in Finance; export catering & venue rosters. | /admin, /events?tab=registrations, /finance |
| 3. Payment Challenge & Refund SOP (48h SLA) | Review incoming PC-TSL-YYYY-NNNN tickets in /admin/finance?tab=challenges; cross-check Paystack/Bank webhook logs (?tab=webhooks); click 'Reconcile & Mark Paid' if settled, or 'Approve Refund & Issue Credit Note' (CN-TSL-YYYY-NNNN) + print A4 Case Dossier. | /finance?tab=challenges, /finance?tab=webhooks |
| 4. Multi-Day Event Desk & ICAG/CPD Export | Print A4 Venue Entrance QR Standee; run /admin/kiosk for live QR/PIN check-in and badge printing; update session labels each half-day; export official A4 ICAG/CPD Sign-In Sheet & CSV at close. | /attendance, /kiosk, /checkin |
| 5. Post-Event 300 DPI Certificates & Archive | Click 'Bulk Issue Checked-In' in /admin/certificates; email 300 DPI PDFs to graduates; download Event Batch .zip archive; upload WebP event photos to Gallery; run a 37-table SHA-256 Backup. | /certificates, /content?tab=gallery, /backups |
| 6. Monthly Newsletter Publishing Cycle | Draft TSL-NL-YYYY-NN in /admin/newsletters with WebP cover & PDF attachment; review Desktop/Mobile HTML preview; dispatch Test Email; send or schedule delivery; confirm public archive at /newsletters. | /newsletters, /marketing |
| 7. Staff Security & Storage Hygiene (Monthly) | Confirm all Super Admin & Finance accounts hold active TOTP 2FA badges in /admin/users; scan & purge orphaned uploads in /admin/analytics; verify latest SHA-256 backup in /admin/backups. | /users, /account, /analytics, /backups |


## 18. TROUBLESHOOTING GUIDE AND SUPPORT ESCALATION

| Observed Symptom | Most Likely Cause | Immediate Staff Resolution |
| :--- | :--- | :--- |
| Outbound email fails or logs 'Blocked by Anti-Abuse' | Master Outbound Email Kill Switch is OFF, daily cap reached, or Brevo credentials expired. | Open /admin/system?tab=anti-abuse to confirm Outbound Email is ON and review recent logs; test connectivity under /admin/system?tab=email. |
| Delegate reports debit not reflected on registration | Mobile Money or card settlement webhook delayed or bank transfer awaiting reconciliation. | Open /admin/finance?tab=challenges and ?tab=webhooks to confirm the Paystack/bank reference; click 'Reconcile & Mark Paid' to settle within the 48-hour SLA. |
| Staff member locked out after replacing phone (2FA) | Previous TOTP authenticator device is no longer available. | A Super Administrator resets the user's MFA enrollment securely and the staff member scans a fresh QR code in /admin/account. |
| Certificate exports without digital signatures | Master switch is set to 'Manual Wet-Ink Signing' or signatory has no transparent PNG/WebP uploaded. | Open /admin/certificates, switch the master toggle to 'Digital Signatures', upload transparent signature artwork per signatory, and save. |
| Thermal or PVC badge clips edges or feeds blank page | Browser print margins/scale overridden or printer stock size mismatch. | Set Print Dialog Margins to 'None', Scale to '100%', enable 'Background graphics', and align printer stock to the selected Badge Studio preset. |
| Lapsed workshop still visible or newsletter not sent | Scheduled cron window has not fired yet after an urgent manual date change. | Super Admins can open /admin/system?tab=maintenance and click 'Run Scheduled Automation Now' to execute /api/cron-jobs immediately. |
| Gallery photo cannot be deleted ('In Use' badge) | The WebP file is still referenced in one of the 16 linked CMS, partner, team, event, or newsletter tables. | Review the reference list inside the confirmation modal, swap the image in that module first, then delete or clean up via Storage Orphan Hygiene. |
| Public site displays Maintenance Screen unexpectedly | Full Maintenance Mode remained ON after an update window. | Sign in directly at /admin, click the amber 'Maintenance Mode' header pill, toggle Full Maintenance Mode OFF, and save. |

> **Official SectorFusion Enterprise Technical Support & Escalation:** For platform support, DNS/email authentication changes, SLA maintenance requests, or emergency incident escalation, contact SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873) — Adjringanor, East Legon, Accra, Ghana | Telephone / WhatsApp: +233 246 904 618 | Email: info@sectorfusionenterprise.com | Web: https://www.sectorfusionenterprise.com. During flagship TSL Sustainability summits and IFRS S1/S2 cohorts covered under the Annual Maintenance SLA, critical technical requests receive same-day priority response.

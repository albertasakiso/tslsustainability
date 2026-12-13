# TSL Sustainability & TSL Academy — Platform Training Manual (`SFE-TSL-2026-TM`)

**Authored and Delivered by:** SectorFusion Enterprise (`REG: BN555610525` | `GRA TIN: P0062456873` | `https://www.sectorfusionenterprise.com`)  
**Prepared For:** TSL Sustainability Ltd and TSL Academy (`https://tslsustainability.com`)  
**Version:** 1.0 — Production Edition (`13 December 2026`)  
**Visual Coverage:** 42 live application screenshots captured directly from the running public frontend and all 19 Admin Console modules.


| Document Control Field | Specification |
| :--- | :--- |
| Document Reference | SFE-TSL-2026-TM (Version 1.0 — Production Edition) |
| Prepared By | SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873 | https://www.sectorfusionenterprise.com) |
| Prepared For | TSL Sustainability Ltd and TSL Academy — Accra, Ghana (https://tslsustainability.com) |
| Target Audience | Super Administrators, Administrators, Content Managers, Event Coordinators, Finance Officers, Marketing Officers, and Read-Only Reviewers |
| Platform Coverage | 23 Public Frontend Routes (including Mobile Venue Self-Check-In /checkin & /verify) + 19 Admin Console Modules + 3 Auth Flows |
| Visual Evidence | 42 Authentic Live Application Screenshots Captured Directly from the Running TSL Platform |
| Issue Date | 13 December 2026 |
| Support Escalation | SectorFusion Enterprise Support Desk — +233 246 904 618 | info@sectorfusionenterprise.com |


## TABLE OF CONTENTS AND ROLE-BASED TRAINING MAP

This training manual is structured into three practical parts. Part I explains how visitors, corporate clients, regulators, employers, and arriving event delegates experience the public TSL Sustainability website and attendee portals. Part II walks TSL staff step by step through every single one of the 19 Admin Console modules. Part III provides ready-to-use pre-event, venue check-in, and post-event operational checklists alongside a troubleshooting guide.

| Chapter | Section Title | Primary Staff Audience |
| :--- | :--- | :--- |
| Part I — Ch. 1 | Platform Architecture, Security Separation & Quick Navigation | All Staff |
| Part I — Ch. 2 | Public Frontend, Certificate Verification, Venue Self-Check-In & Maintenance | All Staff & Management |
| Part II — Ch. 3 | Admin Sign-In, Self-Service Passwords & Draft-Safe Workspace | All Admin Users |
| Part II — Ch. 4 | Module 1: Operations Overview Dashboard (/admin) | Management & All Staff |
| Part II — Ch. 5 | Module 2: Real-Time Site & Page CMS (/admin/cms) | Content Manager, Admin |
| Part II — Ch. 6 | Modules 3 & 4: Advisory Services & TSL Academy (/admin/services, /academy) | Content Manager, Academy Lead |
| Part II — Ch. 7 | Module 5: Events, Registrations, Premium Invoices & Badge Studio (/admin/events) | Event Coordinator, Finance Officer |
| Part II — Ch. 8 | Modules 6 & 7: Event Passes, Venue Entrance QR, Walk-Ins & Kiosk (/attendance, /kiosk) | Event Coordinator, Front Desk |
| Part II — Ch. 9 | Module 8: Multi-Event Certificates Studio & 300 DPI Export (/admin/certificates) | Event Coordinator, Academy Lead |
| Part II — Ch. 10 | Modules 9 & 10: Participant CRM, Campaigns & Email/SMS Templates (/marketing, /templates) | Marketing Officer, Admin |
| Part II — Ch. 11 | Modules 11 & 12: Partners & Sponsors & Interactive Ads (/partners, /ads) | Marketing Officer, Content Manager |
| Part II — Ch. 12 | Modules 13 & 14: Media, Careers, Inquiries & Act 843 Compliance (/content, /compliance) | Content Manager, Compliance |
| Part II — Ch. 13 | Modules 15 & 16: Users, 8-Role RBAC Matrix & My Account (/users, /account) | Super Admin, All Staff |
| Part II — Ch. 14 | Modules 17 & 18: SEO/Vitals/DB Monitoring & SHA-256 Backup/Restore (/analytics, /backups) | Super Admin, IT / Marketing |
| Part II — Ch. 15 | Module 19: System Configuration, Gateways, Email Anti-Abuse & Maintenance (/system) | Super Admin, Finance Officer |
| Part III — Ch. 16 | End-to-End Event & Training Standard Operating Playbooks | Event, Finance & Academy Teams |
| Part III — Ch. 17 | Troubleshooting Guide, Security Rules & SectorFusion Support Desk | All Staff & IT Leads |


### Role-Based Access Control (RBAC) Responsibility Summary

| Assigned Role | Modules Accessible by Default | Typical Staff Assignment |
| :--- | :--- | :--- |
| Super Admin | All 19 modules including 29-table Backup & Restore, Role Matrix, System Config & Anti-Abuse Kill Switch (locked by DB trigger). | CEO / Managing Partner / Technical Lead |
| Admin | Full operational access across CMS, Services, Academy, Events, Attendance, Certificates, CRM, Templates, Partners, Ads, Media, Compliance & Users. | Operations Director / Executive Assistant |
| Content Manager | Site & Page CMS, Advisory Services, TSL Academy, Partners & Sponsors, Interactive Ads, Media/News/Gallery/Careers/Inquiries. | Communications / Editorial Lead |
| Event Coordinator | Events & Badge Studio, Event Passes & Attendance, Front-Desk Kiosk, Venue Entrance QR, Walk-In Registration, Certificates & Templates. | Academy & Summit Coordinator |
| Finance Officer | Events & Registrations view, Premium Invoices (INV-TSL-YYYY-NNNN), Bank Transfer Reconciliation, Payment Gateway settings & Audit view. | Accounts & Finance Officer |
| Marketing Officer | Participant CRM & Campaigns, Custom Email & SMS Templates, Interactive Ads, Partners & Sponsors, SEO & Conversion Funnels. | Marketing & Outreach Lead |
| Viewer | Read-only dashboard, CMS, events, compliance, and monitoring inspection without destructive edit permissions. | Executive Board / Internal Auditor |


---

# Part I: Public Website and Attendee Portals (Frontend Guide)

_How visitors, corporate clients, regulators, employers, and arriving venue delegates interact with every public route on tslsustainability.com._


## 1. PLATFORM OVERVIEW, SECURITY SEPARATION AND NAVIGATION

The TSL Sustainability and TSL Academy platform runs on a real-time PostgreSQL database (41 tables, 100% Row-Level Security) paired with Supabase Storage (tsl-media WebP bucket) and 19 serverless API endpoints. Every headline, navigation item, partner logo, service description, Academy syllabus, event price, certificate design, and media file on the public website is controlled from the Admin Console without touching source code.

1. **Real-Time Live Updates:** Changes published in the Admin Console propagate immediately to open browser sessions across 13 Realtime tables without requiring site redeployment.
2. **Strict Public / Admin Separation:** For institutional security, no 'Admin Portal' button or /admin link appears anywhere in the public website header, footer, or 404 screen. Staff always open https://tslsustainability.com/admin directly or via a saved browser bookmark.
3. **Built-In Accessibility & Act 843 Privacy:** Every public page includes the floating Accessibility panel (font scaling, high contrast, reduced motion, readable typography) and the Ghana Data Protection Act (Act 843) Cookie Preference banner.
4. **Global Public Search (Ctrl + K):** Visitors can click the search icon in the navigation bar or press Ctrl+K (Cmd+K on Mac) to run instant hybrid full-text search across services, Academy courses, events, insights, and careers.


## 2. PUBLIC WEBSITE AND ATTENDEE EXPERIENCE WALKTHROUGH


### 2.1 Homepage, Navigation Bar and Act 843 Cookie Consent (/)

The Homepage presents TSL Sustainability's institutional hero, ISSB Training Partner credentials, upcoming flagship IFRS S1 & S2 workshop spotlight, advisory services overview, live Partners & Sponsors bar, summit highlights, latest technical memos, and newsletter sign-up. Desktop navigation automatically adapts across screen sizes using an overflow-proof 'More' dropdown so navigation items never collide with the search or Request Proposal buttons.

![Figure 1: Public Homepage (/) featuring CMS hero, overflow-proof navigation bar, Accessibility launcher, and Ghana Act 843 Cookie Consent bar.](training-screenshots/01-frontend-home.png)

*Figure 1: Public Homepage (/) featuring CMS hero, overflow-proof navigation bar, Accessibility launcher, and Ghana Act 843 Cookie Consent bar.*


### 2.2 About TSL Sustainability, Leadership and Partners (/about)

The About page displays TSL Sustainability's corporate mandate, BlueRock Holdings group context, verified executive leadership biographies, and live tier-grouped Partners & Sponsors managed from /admin/partners. Leadership records also automatically populate structured Person JSON-LD and AI discovery feeds without exposing private email addresses.

![Figure 2: About TSL Sustainability (/about) presenting corporate profile, leadership, and partner ecosystem.](training-screenshots/02-frontend-about-partners.png)

*Figure 2: About TSL Sustainability (/about) presenting corporate profile, leadership, and partner ecosystem.*


### 2.3 ESG Advisory Services (/services) and ESG Knowledge Hub (/esg)

Visitors browse all nine ESG and sustainability advisory practices (/services and individual /services/:slug pages) with scope deliverables and direct RFP inquiry links. The ESG Knowledge Hub (/esg) serves as TSL's authoritative Ghanaian regulatory reference covering the ICAG 2027 SPIE and 2028 OMA mandatory IFRS S1 & S2 adoption timeline, Scope 1 & 2 GHG boundaries, and ISSA 5000 assurance readiness.

![Figure 3: Advisory Services Directory (/services) dynamically driven by the Advisory Services Admin module.](training-screenshots/03-frontend-services.png)

*Figure 3: Advisory Services Directory (/services) dynamically driven by the Advisory Services Admin module.*

![Figure 4: ESG & ICAG IFRS S1/S2 Knowledge Hub (/esg) detailing Ghana's mandatory sustainability reporting phases.](training-screenshots/04-frontend-esg-hub.png)

*Figure 4: ESG & ICAG IFRS S1/S2 Knowledge Hub (/esg) detailing Ghana's mandatory sustainability reporting phases.*


### 2.4 TSL Academy Executive Programmes (/academy)

TSL Academy showcases structured executive programmes across In-Person, Virtual, and Hybrid delivery formats. Each programme card opens a dedicated syllabus page (/academy/:slug) with learning outcomes, target audience, duration, faculty details, and a CAPTCHA-protected corporate training inquiry dialog.

![Figure 5: TSL Academy Portal (/academy) with delivery-mode filtering, ISSB alignment, and programme catalogue.](training-screenshots/05-frontend-academy.png)

*Figure 5: TSL Academy Portal (/academy) with delivery-mode filtering, ISSB alignment, and programme catalogue.*


### 2.5 Events Directory, Calendar Sync and Registration Modal (/events)

The Events Hub (/events) lists upcoming workshops, executive clinics, and completed summits with pagination, category/status filters, one-click RFC 5545 Calendar Sync (Google Calendar, Outlook, Apple Calendar, and .ics download), and event sponsor strips. Clicking 'Register Now' opens the guided Registration Modal supporting individual bookings, multi-delegate corporate rosters (automatically applying early-bird rates and 10% group discounts for 3+ delegates), and the event's configured payment mode (Online Checkout + Proforma Invoice, Bank Transfer / Invoice-Only, or Complimentary/Free).

![Figure 6: Workshops, Summits & Events Directory (/events) with filtering, seat status, and calendar sync.](training-screenshots/06-frontend-events.png)

*Figure 6: Workshops, Summits & Events Directory (/events) with filtering, seat status, and calendar sync.*

![Figure 7: Interactive Event Registration & Payment Modal showing pricing tiers, delegate roster inputs, and payment options.](training-screenshots/07-frontend-event-registration-modal.png)

*Figure 7: Interactive Event Registration & Payment Modal showing pricing tiers, delegate roster inputs, and payment options.*

> **Self-Service Institutional Invoices on Confirmation:** Immediately upon completing a paid or invoice-based registration, delegates receive their sequential invoice number (INV-TSL-YYYY-NNNN), registration code, QR pass, and 6-digit feature-phone check-in PIN, and can print or save an official A4 Invoice/Receipt directly from the confirmation screen.


### 2.6 Insights, Photo Gallery, Careers and Contact / RFP Desk

Editorial publications (/insights), WebP photo albums with full-screen lightbox (/gallery), all 24 Accra Hybrid career openings with structured JobPosting SEO (/careers), and the Contact & RFP desk (/contact) are all dynamically administered from /admin/content. Every public submission form embeds the mandatory PublicFormGuard (automatic Cloudflare Turnstile or server cryptographic SVG arithmetic challenge, hidden honeypot, fill-timing guard, and persistent IP rate limits) and never fires unverified auto-reply emails that could jeopardize TSL's mail reputation.

![Figure 8: Insights, Technical Memos & News (/insights) with pagination, category filters, and OpenGraph article sharing.](training-screenshots/08-frontend-insights.png)

*Figure 8: Insights, Technical Memos & News (/insights) with pagination, category filters, and OpenGraph article sharing.*

![Figure 9: Summit & Workshop Photo Gallery (/gallery) backed by Supabase Storage tsl-media WebP albums.](training-screenshots/09-frontend-gallery.png)

*Figure 9: Summit & Workshop Photo Gallery (/gallery) backed by Supabase Storage tsl-media WebP albums.*

![Figure 10: Careers Portal (/careers) indexing all 24 crawlable Accra Hybrid positions with direct application modals.](training-screenshots/10-frontend-careers.png)

*Figure 10: Careers Portal (/careers) indexing all 24 crawlable Accra Hybrid positions with direct application modals.*

![Figure 11: Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and rate limiting.](training-screenshots/11-frontend-contact-rfp.png)

*Figure 11: Contact & Request for Proposal Desk (/contact) protected by dual-mode CAPTCHA and rate limiting.*


### 2.7 Public Certificate Verification (/verify) and One-Click Opt-Out (/unsubscribe)

Employers, regulators, and graduates verify any TSL Academy certificate at /verify or by scanning the QR code printed on the credential (/verify/:code). Valid credentials display the exact official multi-signatory certificate layout alongside three high-resolution output buttons: Print (exact 1-page A4), Download PDF (300 DPI), and HD 300 DPI Image (PNG). Marketing email and SMS recipients manage opt-outs effortlessly via /unsubscribe (RFC 8058 compliant).

![Figure 12: Public Certificate Verification Portal (/verify) allowing manual code lookup, QR scan, and official 300 DPI credential export.](training-screenshots/12-frontend-verify-certificate.png)

*Figure 12: Public Certificate Verification Portal (/verify) allowing manual code lookup, QR scan, and official 300 DPI credential export.*

![Figure 13: RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) logging preferences to public.opt_out_logs.](training-screenshots/13-frontend-unsubscribe.png)

*Figure 13: RFC 8058 One-Click Email & SMS Opt-Out Portal (/unsubscribe) logging preferences to public.opt_out_logs.*


### 2.8 Mobile Venue Entrance Self-Check-In Portal (/checkin)

At physical workshops and summits, TSL places a printed A4 Venue Entrance QR Standee at the hall entrance. Arriving delegates scan the QR code with any smartphone camera to open the mobile-first /checkin portal. They select the active event/session taking place, enter their attendance details (or tap 'Already Registered' to enter their registration code/PIN), and submit. Their attendance is logged immediately and their lanyard name tag appears live in the front-desk Badge Print Queue inside /admin/attendance and /admin/kiosk.

![Figure 14: Mobile-first Venue Entrance Self-Check-In Portal (/checkin) showing live active events, session picker, and attendee sign-in tabs.](training-screenshots/14-frontend-venue-checkin-mobile.png)

*Figure 14: Mobile-first Venue Entrance Self-Check-In Portal (/checkin) showing live active events, session picker, and attendee sign-in tabs.*


### 2.9 Zero-Flash Maintenance Mode Public Screen

Whenever an Administrator enables Full Maintenance Mode in /admin/system?tab=maintenance, every public route displays the branded Maintenance Screen immediately with zero flash of the underlying live website. Direct office email and phone links remain clickable for urgent corporate inquiries, while authorized TSL staff retain uninterrupted access to /admin.

![Figure 15: Active Zero-Flash Maintenance Mode screen displaying scheduled window and direct Accra office contacts.](training-screenshots/15-frontend-maintenance-mode.png)

*Figure 15: Active Zero-Flash Maintenance Mode screen displaying scheduled window and direct Accra office contacts.*


---

# Part II: Admin Console Operations Manual (All 19 Modules)

_Complete, screen-by-screen operational instructions for every administrative module, role permission, print engine, and governance control._


## 3. ADMIN SIGN-IN, SECURITY AND DRAFT-SAFE WORKSPACE

To access the Admin Console, navigate directly to https://tslsustainability.com/admin in any modern desktop or tablet browser (Chrome, Edge, Safari, or Firefox). Enter your TSL staff email address and password, then click 'Sign In to Admin Console'.

![Figure 16: Direct-URL Admin Console Sign-In screen (/admin) featuring the official TSL logo and self-service Forgot Password link.](training-screenshots/16-admin-login.png)

*Figure 16: Direct-URL Admin Console Sign-In screen (/admin) featuring the official TSL logo and self-service Forgot Password link.*

1. **First-Time Invite or Password Reset:** New staff receive an invitation link (/admin/accept-invite). Staff who forget their password click 'Forgot Password' (/admin/forgot-password) to receive a secure reset link (/admin/reset-password) enforcing strong password rules.
2. **Independent Sidebar & Main Workspace Scroll:** On desktop screens, the dark left navigation sidebar and the light right workspace scroll independently, so navigation links remain pinned while you work through long forms.
3. **Keep-Alive Workspace & Tab-Switch Draft Safety:** You can switch to another browser tab (such as Live Site or Preview Phone Form) or jump to another Admin sidebar module to check a date or partner name without losing unsaved text. Visited modules stay mounted in memory, open dialogs pause cleanly and reopen intact upon return, and background session refreshes never reload the console.
4. **Quick Jump (Ctrl + K) & Table Density:** Press Ctrl+K from any module to search and jump directly to any Admin screen, switch between Comfortable and Compact table rows, or open the Live Site in a new tab.
5. **Safe Confirmations (Zero Accidental Deletes):** Every destructive action (deleting records, revoking certificates, enabling Maintenance Mode, toggling the Master Email Kill Switch, or restoring backups) requires explicit confirmation in an accessible modal dialog.


## 4. MODULE 1: OPERATIONS OVERVIEW DASHBOARD (/admin)

The Operations Overview is your real-time executive command center. It aggregates paid revenue (GHS), active events and workshops, registered and checked-in delegates, active ad campaign clicks, opt-in CRM contacts, pending inquiries, valid certificates, and open accessibility reports, alongside seat utilization bars and live payment/email/SMS integration health.

![Figure 17: Module 1 — Operations Overview Dashboard (/admin) showing live KPIs, seat utilization, and provider integration health.](training-screenshots/17-admin-dashboard.png)

*Figure 17: Module 1 — Operations Overview Dashboard (/admin) showing live KPIs, seat utilization, and provider integration health.*

1. **Monitor Top Header Indicators:** The green 'Operational' pill turns amber ('Maintenance Mode') whenever maintenance is active. A numeric amber inbox badge appears automatically whenever unread Contact/RFP inquiries or accessibility reports require attention.
2. **Verify Provider Health Before Campaigns:** Check the 'Integration Health' card on the right before launching a paid workshop or email broadcast to confirm Paystack, Brevo, and SMS gateways show 'passed'.
3. **Refresh Live Figures:** Click 'Refresh Metrics' at the top right at any time to pull the latest counts from PostgreSQL.


## 5. MODULE 2: REAL-TIME SITE & PAGE CMS (/admin/cms)

The Site & Page CMS controls all 38 seeded content sections across every public page, plus the structured Header Navigation, Footer Columns, Global Organization Settings, Brand Logos, Social Media links, SEO Defaults, and Dynamic /robots.txt AI-crawler directives.

![Figure 18: Module 2a — Site & Page CMS (/admin/cms) showing page filters, published status badges, and live section editors.](training-screenshots/18-admin-cms-sections.png)

*Figure 18: Module 2a — Site & Page CMS (/admin/cms) showing page filters, published status badges, and live section editors.*

![Figure 19: Module 2b — Brand & Global Settings tab (/admin/cms?tab=settings) governing contacts, logos, social links, SEO defaults, and crawler rules.](training-screenshots/19-admin-cms-settings.png)

*Figure 19: Module 2b — Brand & Global Settings tab (/admin/cms?tab=settings) governing contacts, logos, social links, SEO defaults, and crawler rules.*

1. **Edit Any Page Section Live:** Filter by Page (Home, About, Services, ESG, Academy, Events, etc.), click 'Edit' on any section row, update headings, body copy, CTA labels/links, or upload a new WebP image, and click 'Save Section'. Changes appear immediately on the public site via Supabase Realtime.
2. **Control Section Visibility Without Losing Copy:** Toggle 'Published' off to hide an optional section cleanly on the public page without deleting its draft content.
3. **Manage Navigation & Footer Safely:** Open the 'Header & Footer Navigation' tab to add, rename, reorder, or nest menu links. Built-in guardrails prevent malformed URLs or accidental exposure of /admin links in public chrome.
4. **Update Brand Contacts, Logos & AI Crawler Policy:** In 'Brand & Global Settings', update Accra phone numbers, emails, office address, YouTube/LinkedIn/X links, TSL logos (auto-converted to WebP), default OpenGraph share image, and the 'Allow AI Search Bots (/robots.txt)' toggle.


## 6. MODULES 3 & 4: ADVISORY SERVICES AND TSL ACADEMY


### 6.1 Module 3: Advisory Services Manager (/admin/services)

Use Advisory Services to manage TSL Sustainability's nine core consulting practices (ESG Strategy, IFRS S1 & S2 Readiness, Scope 1 & 2 GHG Accounting, Limited Assurance / ISSA 5000, Green Finance, etc.). Each service record dynamically powers both the /services directory card, the dedicated /services/:slug landing page, /sitemap.xml, and the public AI MCP service catalog.

![Figure 20: Module 3 — Advisory Services Manager (/admin/services) with sortable service catalog, featured flags, and edit dialogs.](training-screenshots/20-admin-services.png)

*Figure 20: Module 3 — Advisory Services Manager (/admin/services) with sortable service catalog, featured flags, and edit dialogs.*


### 6.2 Module 4: TSL Academy Manager (/admin/academy)

TSL Academy manages all executive training programmes across In-Person, Virtual, and Hybrid delivery modes. Staff configure programme codes, duration, target audiences, structured curriculum modules, learning outcomes, CPD hours, faculty leads, pricing guidance, and featured WebP cover photography.

![Figure 21: Module 4 — TSL Academy Manager (/admin/academy) managing In-Person, Virtual, and Hybrid training curricula.](training-screenshots/21-admin-academy.png)

*Figure 21: Module 4 — TSL Academy Manager (/admin/academy) managing In-Person, Virtual, and Hybrid training curricula.*

1. **Create or Update a Service / Academy Course:** Click '+ New Service' or '+ New Programme', complete the title, clean URL slug, delivery mode, summary, and deliverables/curriculum items, upload an image (automatically converted to WebP in-browser), and set 'Published' to active.
2. **Control Display Priority:** Adjust the numeric 'Sort Order' field (lower numbers appear first) and toggle 'Featured' to promote flagship IFRS S1/S2 programmes on the Homepage.


## 7. MODULE 5: EVENTS, REGISTRATIONS, INVOICES AND BADGE STUDIO (/admin/events)

Events, Calendar & Badges is the operational backbone for running TSL Sustainability workshops, clinics, and summits. It is organized into dedicated tabs for Events Management, Registrations & Invoices, On-Site Check-In, and the International Physical Badge Studio.

![Figure 22: Module 5a — Events Directory (/admin/events) managing event schedules, seat capacity, pricing tiers, and per-event payment modes.](training-screenshots/22-admin-events-overview.png)

*Figure 22: Module 5a — Events Directory (/admin/events) managing event schedules, seat capacity, pricing tiers, and per-event payment modes.*


### 7.1 Configuring Per-Event Payment Modes and Pricing

1. **Set Standard, Early-Bird & Group Rates:** When creating or editing an event, set the regular ticket fee (e.g., GHS 7,500), optional Early-Bird rate and cutoff date (e.g., GHS 5,000), and automatic Group Discount threshold/percentage (default 10% off for 3+ delegates).
2. **Choose the Per-Event Payment Mode:** Toggle 'Require Payment' and 'Enable Online Payment' to select one of three modes: (1) Online Checkout + Proforma Invoice (Paystack/Hubtel/Flutterwave/Stripe plus Bank Transfer), (2) Invoice / Bank Transfer Only (hides online gateways and generates formal proforma invoices), or (3) Complimentary / Free Registration (streamlined 2-step pass issuance with zero checkout step).
3. **Restrict Specific Payment Gateways (Optional):** Optionally select specific allowed providers per event and enter custom bank settlement instructions printed directly on the delegate's invoice.


### 7.2 Registrations, Walk-Ins and Premium Institutional Invoices (?tab=registrations)

![Figure 23: Module 5b — Event Registrations & Invoices tab (/admin/events?tab=registrations) with payment filters, walk-in entry, and invoice controls.](training-screenshots/23-admin-events-registrations.png)

*Figure 23: Module 5b — Event Registrations & Invoices tab (/admin/events?tab=registrations) with payment filters, walk-in entry, and invoice controls.*

1. **View, Print or Email an Institutional Invoice:** Click the 'Invoice' button on any registration row to open the A4 Premium Invoice & Payment Receipt modal (sequential INV-TSL-YYYY-NNNN). From there, click 'Print / Save PDF' (guaranteed exact 1-page output) or 'Email Invoice to Contact' to dispatch a branded HTML invoice via the configured email provider.
2. **Reconcile Bank Transfers:** Once corporate transfer funds clear TSL's bank account, click 'Mark Paid' (or update invoice status to Paid). This updates registration status to Confirmed, refreshes revenue KPIs, stamps the receipt seal as 'PAID', and records an immutable audit trail entry.
3. **Add Telephone or Walk-In Corporate Bookings:** Click '+ Register Walk-In' to book delegates directly from the Admin desk, automatically generating their registration code, QR pass, 6-digit PIN, and invoice.


### 7.3 International Physical & Thermal Name Badge Studio (?tab=badges)

The Badge Print Studio allows TSL to print executive conference credentials on thermal badge printers, direct-to-card PVC printers (Evolis, Zebra), adhesive name-tag labelers (Brother, Star), or standard office A4 colour printers with guillotine crop marks.

![Figure 24: Module 5c — Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) displaying 8 international print standards and live role-band preview.](training-screenshots/24-admin-events-badges.png)

*Figure 24: Module 5c — Physical Name Badge & Lanyard Tag Studio (/admin/events?tab=badges) displaying 8 international print standards and live role-band preview.*

1. **Select an International Standard:** Pick from 6 pre-seeded templates covering 8 standards: 90x125mm TSL Conference Pouch (Default), ISO 7810 CR80 PVC Landscape/Portrait (85.6 x 53.98 mm), ISO A6 Summit Credential (105 x 148 mm), 4"x6" Thermal Fanfold Badge, 4"x3" Executive Lanyard Insert, 62x100mm Adhesive Thermal Label, or Custom millimeters.
2. **Choose Print Output Mode:** Select 'Single Thermal / Direct-to-Card PVC' (prints 1 exact-size page per attendee with zero margins) or 'Multi-Up A4 Sheet with Crop Marks' (tiles multiple badges per A4 sheet with hairline cutting guides for pouch insertion or lamination).
3. **Customize Role Bands & Sponsor Strip:** Preview all 7 role colours (Delegate, Speaker, VIP Guest, Sponsor, Faculty, Organizer, Media/Press) and toggle the 6-digit Check-In PIN, lanyard slot guide, and event sponsor logo strip.


## 8. MODULES 6 & 7: EVENT PASSES, VENUE QR AND ATTENDANCE KIOSK

Event Passes & Attendance (/admin/attendance) and the Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) replace paper sign-in sheets and third-party check-in vendors with an integrated real-time arrival desk supporting smartphones, feature phones, and walk-in guests.

![Figure 25: Module 6a — Event Passes & Attendance Console (/admin/attendance) featuring pass search, live badge print queue, Venue Entrance QR, and Walk-In Desk buttons.](training-screenshots/25-admin-attendance-passes.png)

*Figure 25: Module 6a — Event Passes & Attendance Console (/admin/attendance) featuring pass search, live badge print queue, Venue Entrance QR, and Walk-In Desk buttons.*

![Figure 26: Module 6b — Venue Entrance Self-Check-In QR Modal allowing staff to print an A4 entrance standee, copy the check-in URL, or preview the attendee mobile form.](training-screenshots/26-admin-attendance-venue-qr.png)

*Figure 26: Module 6b — Venue Entrance Self-Check-In QR Modal allowing staff to print an A4 entrance standee, copy the check-in URL, or preview the attendee mobile form.*

![Figure 27: Module 7 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) engineered for high-contrast venue lobby check-in and instant lanyard tag printing.](training-screenshots/27-admin-kiosk.png)

*Figure 27: Module 7 — Full-Screen Front-Desk Attendance Kiosk (/admin/kiosk) engineered for high-contrast venue lobby check-in and instant lanyard tag printing.*


### 8.1 Operating the Three Venue Arrival Channels

1. **Channel 1 — Venue Entrance Self-Check-In QR Standee:** Before doors open, click 'Venue Entrance QR' in /admin/attendance or /admin/kiosk. Choose 'All Live Events QR' (if multiple workshops run concurrently) or 'Single Event Entrance QR' (locks to one event), then click 'Print A4 Venue Entrance Standee' and display it at the entrance. As delegates scan the QR on their phones and sign in at /checkin, their names appear instantaneously in your live 'Badge Print Queue' via Supabase Realtime. Click 'Print Badge' to send their card straight to the badge printer and mark the tag printed.
2. **Channel 2 — Feature-Phone & Walk-In Front-Desk Entry:** When an attendee arrives with a basic feature phone or without prior registration, click '+ Walk-In / Feature Phone' at the desk. Enter their Name, Organization, Role, Phone, and Email; check 'Print Badge Immediately' to log their attendance and print their physical name tag in one step.
3. **Channel 3 — Pre-Registered Pass QR Scan or 6-Digit PIN Lookup:** In the 'QR Scanner & PIN Check-In' tab or Full-Screen Kiosk (/admin/kiosk), either start the device camera / connect a USB handheld barcode scanner to scan attendee QR passes, or type their 6-digit PIN / phone number / name to check them in instantly. Use 'Send Pass SMS' beforehand so feature-phone delegates arrive with their 6-digit PIN in SMS.
4. **Undoing an Accidental Check-In:** Open the 'Attendance Register' tab and click 'Undo' on any log entry if a delegate was checked in by mistake; the system appends an audited undo record cleanly.


## 9. MODULE 8: MULTI-EVENT CERTIFICATES STUDIO AND 300 DPI EXPORT (/admin/certificates)

The Certificates & Verification module lets TSL Academy design unlimited certificate templates tailored to each event type (Executive Workshop, Summit/Forum, Masterclass, Webinar, Clinic, Conference, Training), configure digital or manual wet-ink signatures, bulk-issue credentials to checked-in attendees, and export true 300 DPI print-grade certificates with exact WYSIWYG parity.

![Figure 28: Module 8a — Multi-Event Certificates Library (/admin/certificates) displaying template filter pills, active default selector, and Bulk Issue Checked-In button.](training-screenshots/28-admin-certificates-designer.png)

*Figure 28: Module 8a — Multi-Event Certificates Library (/admin/certificates) displaying template filter pills, active default selector, and Bulk Issue Checked-In button.*

![Figure 29: Module 8b — Live Certificate Designer & True 300 DPI WYSIWYG Preview showing the 4 layout presets, colour pickers, and Print / Download PDF / HD 300 DPI Image actions.](training-screenshots/28b-admin-certificates-preview.png)

*Figure 29: Module 8b — Live Certificate Designer & True 300 DPI WYSIWYG Preview showing the 4 layout presets, colour pickers, and Print / Download PDF / HD 300 DPI Image actions.*

![Figure 30: Module 8c — Issued Certificates Registry (/admin/certificates?tab=issued) supporting search, single/bulk issuance, verification links, 300 DPI export, and revocation.](training-screenshots/29-admin-certificates-issued.png)

*Figure 30: Module 8c — Issued Certificates Registry (/admin/certificates?tab=issued) supporting search, single/bulk issuance, verification links, 300 DPI export, and revocation.*

1. **Create or Duplicate a Template per Event Type:** Filter templates by event type or click '+ New Template' (or 'Duplicate' on an existing baseline). Choose an Event Type, A4 Orientation (Landscape 297x210mm or Portrait 210x297mm), and one of four presets: Classic Institutional, Modern Executive, Gold Seal Summit, or Minimal Academic.
2. **Configure Signatories (Digital vs. Manual Wet-Ink Signing):** Add 1 to 3 signatories with full name and title. For digital signing, upload a transparent PNG/WebP signature per signatory and keep the master switch on 'Digital Signatures'. For ceremonial physical signing with pen ink, toggle the master switch to 'Manual Wet-Ink Signing' — the layout automatically hides uploaded signature images and leaves crisp ruled white space above each signatory's name.
3. **Print, Download PDF, or Export HD 300 DPI PNG:** Every certificate preview (both in Admin and at public /verify/:code) uses the unified 300 DPI Canvas 2D engine (3508x2480 px landscape / 2480x3508 px portrait with embedded 300 DPI pHYs metadata). Click 'Print' for exact single-page output (zero multi-page overflow), 'Download PDF' for an instant 1-page print-ready PDF, or 'HD 300 DPI Image' for press-ready PNG artwork.
4. **Bulk Issue to All Checked-In Delegates:** At the close of a training workshop, click 'Bulk Issue Checked-In', choose the completed event and certificate template, and issue verifiable credentials with unique codes and QR URLs to every checked-in attendee in a single operation. Revoke or reinstate any credential later from the Issued Certificates Registry if corrections are required.


## 10. MODULES 9 & 10: PARTICIPANT CRM, CAMPAIGNS AND TEMPLATES


### 10.1 Module 9: Participant CRM & Campaigns (/admin/marketing)

Every participant who registers for a TSL workshop, submits an Academy inquiry, or subscribes to updates is retained cleanly in the Participant CRM (with deduplicated email/phone records and explicit email/SMS marketing opt-in flags). Use this module to invite past attendees to new upcoming IFRS S1/S2 cohorts and summits via targeted Email and SMS campaigns.

![Figure 31: Module 9 — Participant CRM & Campaigns (/admin/marketing) showing past participant contacts, opt-in status, and campaign broadcast tools.](training-screenshots/30-admin-marketing-crm.png)

*Figure 31: Module 9 — Participant CRM & Campaigns (/admin/marketing) showing past participant contacts, opt-in status, and campaign broadcast tools.*


### 10.2 Module 10: Custom Email & SMS Template Studio (/admin/templates)

The Template Studio houses 8 pre-seeded formal TSL templates (5 Email + 3 GSM-7 SMS) plus unlimited custom templates you create. Staff insert dynamic placeholders using clickable merge chips ({{participant_name}}, {{event_title}}, {{event_date}}, {{registration_code}}, {{checkin_pin}}, {{invoice_number}}, {{verify_url}}, {{unsubscribe_url}}), inspect live sandboxed HTML previews, monitor real-time GSM-7 vs. UCS-2 SMS character/segment counts to minimize Ghana SMS gateway costs, assign trigger defaults, and dispatch authenticated test messages.

![Figure 32: Module 10 — Custom Email & SMS Template Studio (/admin/templates) with merge tag chips, HTML preview, and GSM-7 SMS segment counter.](training-screenshots/31-admin-templates.png)

*Figure 32: Module 10 — Custom Email & SMS Template Studio (/admin/templates) with merge tag chips, HTML preview, and GSM-7 SMS segment counter.*

> **Controlling Ghana SMS Spend with GSM-7 Encoding:** Keep SMS templates free of emojis or decorative Unicode characters so they stay in GSM-7 encoding (160 characters per single SMS segment). Switching to Unicode (UCS-2) reduces capacity to 70 characters per segment and more than doubles SMS credit consumption. The live segment badge warns you automatically before saving.


## 11. MODULES 11 & 12: PARTNERS & SPONSORS AND INTERACTIVE ADS


### 11.1 Module 11: Partners & Sponsors Manager (/admin/partners)

Manage all strategic partners, regulatory bodies, training alliances, and event sponsors across eight formal tiers (Strategic Partner, Regulatory Partner, Training Partner, Platinum Sponsor, Gold Sponsor, Silver Sponsor, Institutional Sponsor, Media Partner). Logos uploaded here are converted automatically to WebP in tsl-media and synchronize live across Home, About, Events, Event Details, and optional Badge Sponsor Strips.

![Figure 33: Module 11 — Partners & Sponsors Manager (/admin/partners) governing institutional tiers, display ordering, and homepage visibility.](training-screenshots/32-admin-partners.png)

*Figure 33: Module 11 — Partners & Sponsors Manager (/admin/partners) governing institutional tiers, display ordering, and homepage visibility.*


### 11.2 Module 12: Interactive Ads Campaign Engine (/admin/ads)

Launch urgent promotional campaigns (for example, an 8-day countdown ahead of an IFRS S1 & S2 cohort) across five non-intrusive site placements: Announcement Bar, Hero Spotlight, Inline Banner, Slide-In Card, and Modal Offer. Set active start/end timestamps, countdown clocks, target pages, visual themes (Emerald, Gold, Slate, Urgent), and direct Registration or Callback CTAs, while tracking live server-recorded impressions, clicks, and click-through rate (CTR).

![Figure 34: Module 12 — Interactive Ads Manager (/admin/ads) showing active placements, scheduling windows, themes, and click/impression analytics.](training-screenshots/33-admin-ads.png)

*Figure 34: Module 12 — Interactive Ads Manager (/admin/ads) showing active placements, scheduling windows, themes, and click/impression analytics.*


## 12. MODULES 13 & 14: MEDIA, CAREERS, INQUIRIES AND COMPLIANCE


### 12.1 Module 13: Media, Careers & Inquiries (/admin/content)

This unified content hub organizes four operational tabs: Insights / News Articles, Photo Gallery Albums & Media Library, Career Openings (24 Accra Hybrid roles), and Contact / RFP / Academy Inquiries.

![Figure 35: Module 13 — Media, Careers & Inquiries (/admin/content) featuring multi-tab editorial publishing, WebP Gallery uploads, and inquiry triage.](training-screenshots/34-admin-content-media.png)

*Figure 35: Module 13 — Media, Careers & Inquiries (/admin/content) featuring multi-tab editorial publishing, WebP Gallery uploads, and inquiry triage.*

1. **Batch Upload Event Photos with Live WebP Conversion:** Open the Gallery tab, select or create an album, and drag-and-drop multiple JPEG/PNG event photos. Every photo converts automatically to compressed WebP inside the browser before uploading to Supabase Storage tsl-media.
2. **Protected Media Reference Deletion Check:** Before deleting any Gallery photo or album, the system runs check_media_references() across all CMS sections, services, events, articles, partners, badges, and certificates. Assets currently displayed on the live website carry an 'In Use' badge with exact reference details so staff cannot accidentally create broken images.
3. **Triage Inquiries & Career Applications:** Review incoming Contact, RFP, and Academy inquiries, update status (New -> In Progress -> Resolved), record internal follow-up notes, and export filtered CSV registers.


### 12.2 Module 14: Compliance & Accessibility (/admin/compliance)

Maintain auditable evidence of Ghana Data Protection Act, 2012 (Act 843) and WCAG 2.2 AA compliance across three ledgers: persistent Cookie Consent receipts (recording category choices and Global Privacy Control signals), RFC 8058 Email/SMS Opt-Out logs, and public Accessibility Feedback reports with resolution tracking.

![Figure 36: Module 14 — Compliance & Accessibility (/admin/compliance) auditing Act 843 cookie consent receipts, opt-outs, and WCAG feedback.](training-screenshots/35-admin-compliance.png)

*Figure 36: Module 14 — Compliance & Accessibility (/admin/compliance) auditing Act 843 cookie consent receipts, opt-outs, and WCAG feedback.*


## 13. MODULES 15 & 16: USERS, INTERACTIVE RBAC AND MY ACCOUNT


### 13.1 Module 15: Users & Interactive 8-Role RBAC (/admin/users)

Super Administrators and authorized Admins manage staff onboarding, role assignment, account deactivation, password resets, and fine-grained permissions inside /admin/users. Switch to the 'Roles & Permissions' tab to edit role descriptions, batch-assign staff members to a role, or toggle any of the 25 granular permissions across the 8-role matrix atomically.

![Figure 37: Module 15 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive Role Editor, Batch Assignment, and 8-role x 25-permission matrix.](training-screenshots/36-admin-users-rbac.png)

*Figure 37: Module 15 — Users & RBAC (/admin/users?tab=roles) displaying the Interactive Role Editor, Batch Assignment, and 8-role x 25-permission matrix.*

> **Permanent Super Admin Database Safeguards:** Database triggers permanently lock all 25 permissions on the super_admin role and block any request that would demote, deactivate, or delete the last remaining active Super Administrator. This guarantees TSL can never lock itself out of the platform.


### 13.2 Module 16: My Account & Security (/admin/account)

Every staff member updates their own display name, phone number, job title, department, avatar photo, and password in My Account & Security without needing Super Admin assistance. Password rotations enforce complexity checks and log audited security events.

![Figure 38: Module 16 — My Account & Security (/admin/account) for self-service staff profile updates and audited password rotation.](training-screenshots/37-admin-account.png)

*Figure 38: Module 16 — My Account & Security (/admin/account) for self-service staff profile updates and audited password rotation.*


## 14. MODULES 17 & 18: MONITORING, FUNNELS AND BACKUP/RESTORE


### 14.1 Module 17: SEO, Vitals, Funnels & Supabase Monitoring (/admin/analytics)

The Observability & Funnels Console gives TSL leadership and marketing teams four live dashboards backed by /api/monitoring and privacy-preserving telemetry:

![Figure 39: Module 17 — SEO, Vitals & Monitoring Console (/admin/analytics) showing live Supabase PostgreSQL & Storage metrics, SEO audits, CWV, and conversion funnels.](training-screenshots/38-admin-analytics.png)

*Figure 39: Module 17 — SEO, Vitals & Monitoring Console (/admin/analytics) showing live Supabase PostgreSQL & Storage metrics, SEO audits, CWV, and conversion funnels.*

1. **Database & Storage Tab:** Inspect live PostgreSQL 17.12 database size, active connections, 100% RLS compliance (41/41 tables), per-table row counts and sizes, plus tsl-media Storage usage, MIME compliance (100% WebP), and top largest files.
2. **SEO & AI Discovery Tab:** Check live metadata completeness gauges across all pages, /sitemap.xml URL coverage, /robots.txt AI-bot policy, /llms.txt, and 9-tool /api/mcp health, plus actionable checklists for any missing titles or descriptions.
3. **Performance & Core Web Vitals Tab:** Review real visitor p50 and p75 LCP, INP, CLS, FCP, and TTFB metrics color-coded against Google thresholds across desktop and mobile.
4. **SEO & CTA Funnels Tab:** Track incoming traffic across Organic Search, AI Search (ChatGPT, Perplexity, Claude, Gemini, Copilot), Direct, Social, Referral, and Campaigns alongside the 7-stage CTA-to-Attendance funnel (Page View -> CTA Click -> Form Open -> Form Submit -> Registered -> Paid -> Checked In).


### 14.2 Module 18: Enterprise Backup & Restore Console (/admin/backups)

Strictly restricted to Super Administrators, /admin/backups exports complete canonical JSON snapshots across all 29 application tables with a cryptographic SHA-256 integrity hash and logs every backup to system_backups. Before any restore executes, the server runs a mandatory Dry-Run Validation verifying the SHA-256 hash and displaying a side-by-side table row diff, followed by a confirmation gate. Authentication accounts, RBAC tables, and encrypted provider secrets are safely excluded so restores never lock out staff.

![Figure 40: Module 18 — Super-Admin Backup & Restore Console (/admin/backups) for 29-table SHA-256 JSON snapshots and dry-run-validated disaster recovery.](training-screenshots/39-admin-backups.png)

*Figure 40: Module 18 — Super-Admin Backup & Restore Console (/admin/backups) for 29-table SHA-256 JSON snapshots and dry-run-validated disaster recovery.*


## 15. MODULE 19: SYSTEM CONFIGURATION, ANTI-ABUSE AND MAINTENANCE (/admin/system)

System Configuration centralizes all external integrations, outbound email anti-abuse defenses, zero-flash Maintenance Mode controls, and chronological system audit logs across six tabs: Payments, Email, SMS, Email Security & Anti-Abuse, Maintenance & Downtime, and Audit Logs.

![Figure 41: Module 19a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with live Test Provider diagnostics.](training-screenshots/40-admin-system-config.png)

*Figure 41: Module 19a — System Configuration (/admin/system) managing modular Payment, Email, and SMS providers with live Test Provider diagnostics.*

![Figure 42: Module 19b — Maintenance Mode & Downtime Controls (/admin/system?tab=maintenance) featuring Scheduled Downtime Banner and Zero-Flash Full Maintenance Mode.](training-screenshots/41-admin-system-antiabuse-maint.png)

*Figure 42: Module 19b — Maintenance Mode & Downtime Controls (/admin/system?tab=maintenance) featuring Scheduled Downtime Banner and Zero-Flash Full Maintenance Mode.*


### 15.1 Managing Payment, Email and SMS Providers

1. **Switch Sandbox to Live Safely:** Open the Payments, Email, or SMS tab, select your desired provider (Paystack, Hubtel, Flutterwave, Stripe; Brevo API/SMTP, Resend, Custom SMTP; Arkesel, Hubtel SMS, mNotify, Twilio), enter live credentials, toggle 'Active' and 'Default', and click 'Save Provider'.
2. **Always Run 'Test Provider' Before Going Live:** Click 'Test Provider' to verify live API/SMTP connectivity before opening workshop registrations. Secret keys are stored server-side and never returned to the browser.


### 15.2 Operating Email Anti-Abuse & Outbound Master Kill Switch (?tab=anti-abuse)

1. **Keep Unverified Auto-Replies Disabled:** Leave 'Disable Automated Replies to Unverified External Form Submitters' ON so bots submitting public forms can never trigger outgoing mail from @tslsustainability.com.
2. **Adjust Daily Cap & Rate Limits:** Review the daily outbound email cap (default 250/day), public form rate limits (default 5 per 15 min per IP), and optional Cloudflare Turnstile keys (when absent, the built-in server cryptographic SVG arithmetic CAPTCHA operates automatically at GHS 0 cost).
3. **Emergency Master Outbound Email Kill Switch:** If suspicious mail traffic is ever noticed, toggle 'Master Outbound Email' OFF and confirm. All server email dispatches immediately fail closed until re-enabled.


### 15.3 Operating Downtime Banner and Zero-Flash Maintenance Mode (?tab=maintenance)

1. **Scheduled Downtime Banner (Advance Warning):** Before major site updates, enable 'Downtime Banner Active' and enter a concise notice (e.g., 'Scheduled maintenance tonight 22:00–23:00 GMT'). A non-blocking amber banner appears at the top of public pages while keeping registration open.
2. **Zero-Flash Full Maintenance Mode:** Toggle 'Enable Full Maintenance Mode', verify the headline, message, and scheduled start/end timestamps, click 'Save Maintenance Settings', and confirm. Public routes switch immediately to the branded Maintenance screen with zero flash of the underlying website, while /admin stays 100% accessible to staff.


---

# Part III: Operational Playbooks, Checklists and Support Escalation

_Repeatable standard operating procedures for running TSL Academy cohorts and summits smoothly, plus rapid troubleshooting references._


## 16. STANDARD OPERATING PLAYBOOKS (EVENT & ACADEMY LIFECYCLE)

| Stage | Operational Action Checklist | Admin Module |
| :--- | :--- | :--- |
| 1. Pre-Event Setup (2–4 Weeks Out) | Create event with early-bird/group pricing & payment mode; link event sponsors; verify Paystack/Brevo/SMS 'Test Provider'; configure Badge Template & Certificate Template; publish Interactive Ad spotlight; broadcast Email & GSM-7 SMS invitation to CRM contacts. | /events, /partners, /ads, /templates, /marketing |
| 2. Registration & Billing (Ongoing) | Monitor seat utilization on Dashboard; issue and email INV-TSL-YYYY-NNNN proforma invoices for corporate cohorts; reconcile incoming bank transfers ('Mark Paid'); export attendee roster for catering/venue headcount. | /admin, /events?tab=registrations |
| 3. Day Before Event | Send reminder Email + feature-phone 6-digit PIN Pass SMS to all confirmed attendees; print 2 copies of the A4 Venue Entrance Self-Check-In QR Standee; run 1 test badge print on your thermal/PVC/A4 printer to confirm margins. | /attendance, /events?tab=badges |
| 4. Event-Day Entrance Desk | Display printed A4 Venue Entrance QR Standee at hall entry; open /admin/kiosk (or /admin/attendance) on front-desk laptop/tablet; print incoming self-check-in badges live from the Badge Print Queue; register feature-phone or walk-in guests via '+ Walk-In / Feature Phone'. | /attendance, /kiosk, /checkin |
| 5. Post-Event Credentialing & Archive | Click 'Bulk Issue Checked-In' in Certificates to issue verifiable credentials (Digital or Manual Wet-Ink mode); download 300 DPI PDFs/PNGs if printing framed copies; upload compressed WebP summit photos to Gallery; take a fresh 29-table SHA-256 Backup snapshot. | /certificates, /content, /backups |


## 17. TROUBLESHOOTING GUIDE AND SUPPORT ESCALATION

| Observed Symptom | Most Likely Cause | Immediate Staff Resolution |
| :--- | :--- | :--- |
| Outbound test email fails or says 'Blocked by Anti-Abuse Guard' | Master Outbound Email Kill Switch is OFF, daily cap reached, or Brevo/SMTP credentials expired. | Open /admin/system?tab=anti-abuse to confirm Outbound Email is ON and review the Anti-Abuse Audit Log; run 'Test Provider' under /admin/system?tab=email. |
| SMS messages do not arrive on Ghanaian networks | Insufficient prepaid SMS credits, unapproved Alphanumeric Sender ID, or missing +233 phone formatting. | Check prepaid balance in Arkesel/Hubtel/mNotify portal, confirm Sender ID is whitelisted across MTN/Telecel/AT, and test via /admin/system?tab=sms. |
| Certificate prints without digital signatures | Master toggle is set to 'Manual Wet-Ink Signing' or signatory has no transparent signature uploaded. | Open /admin/certificates, verify the master toggle is set to 'Digital Signatures', upload a transparent PNG/WebP signature for each signatory, and save. |
| Badge thermal printer clips text or prints blank second page | Browser print dialog scale/margins overridden or wrong paper size selected in printer driver. | In the print dialog, set Margins to 'None', Scale to '100%' (Default), enable 'Background graphics', and match printer stock size to the chosen Badge Studio standard (e.g., 90x125mm or 4x6 in). |
| Gallery photo cannot be deleted ('In Use' warning) | The image is still referenced by a published CMS section, service, event, partner, or article. | Click the reference list in the confirmation modal, replace the image in that module first, then delete the unused media asset cleanly. |
| Paystack checkout shows 'Test Mode' banner | Paystack provider is still configured with sandbox test keys. | Open /admin/system?tab=payments, replace sandbox credentials with TSL's approved Paystack live keys after KYC verification, save, and click 'Test Provider'. |
| Public website shows Maintenance Screen unexpectedly | Full Maintenance Mode toggle is still ON after an update window. | Sign in directly at /admin, click the amber 'Maintenance Mode' pill in the top header, toggle Maintenance Mode OFF, and save. Public pages recover instantaneously. |

> **Official SectorFusion Enterprise Technical Support & Escalation:** For platform support, DNS/email authentication changes, SLA maintenance requests, or emergency incident escalation, contact SectorFusion Enterprise (REG: BN555610525 | GRA TIN: P0062456873) — Adjringanor, East Legon, Accra, Ghana | Telephone / WhatsApp: +233 246 904 618 | Email: info@sectorfusionenterprise.com | Web: https://www.sectorfusionenterprise.com. During flagship TSL Sustainability summits and IFRS S1/S2 cohorts covered under the Annual Maintenance SLA, critical technical requests receive same-day priority response.

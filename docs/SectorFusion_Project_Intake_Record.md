# SectorFusion Enterprise — Project Intake Record (`/admin/projects/new`)

Prepared by **SectorFusion Enterprise** (`https://www.sectorfusionenterprise.com`) for direct entry into `/admin/projects/new`. Every technical figure, database count, API count, test result, and showcase asset below is verified directly against this repository and live verification runs (13 December 2026).

---

1. **Publication Status:** `published` *(all 5 Ultra-HD 4K `3840×2160` live-app showcase screenshots are captured and verified in `docs/showcase/` and all database, API, TypeScript, and browser E2E checks pass; optionally set to `draft` until post-DNS public cutover if desired)*

2. **Title:** TSL Sustainability & TSL Academy — Enterprise ESG Advisory, Executive Education & Event Governance Platform

3. **URL Slug:** `tsl-sustainability-academy-platform`

4. **Summary & Description (Markdown supported):**
**SectorFusion Enterprise** engineered a full-stack institutional web platform, real-time CMS, executive training commerce suite, physical credentialing engine, and observability console for **TSL Sustainability Ltd** and **TSL Academy**—an **ISSB Training Partner** serving corporate preparers ahead of Ghana's mandatory 2027–2028 ICAG IFRS S1 & S2 reporting cycle. Built on React 19, TypeScript 5.9, Supabase PostgreSQL 17.12 (`41` tables, `100%` RLS), and `18` TypeScript serverless APIs, the platform unifies zero-hardcoding public publishing, per-event payment modes, sequential A4 institutional invoicing (`INV-TSL-YYYY-NNNN`), 8-standard international thermal/PVC name tag printing, unlimited multi-signatory certificate design, custom Email/SMS templates, fail-closed outbound email anti-abuse protection, `super_admin` 29-table SHA-256 backup/restore, and live database, storage, Core Web Vitals, and SEO/CTA funnel monitoring inside a `19`-module RBAC Admin Console.

5. **Category:** `IT`

6. **Development Stage:** `production`

7. **Client Name:** TSL Sustainability Ltd & TSL Academy

8. **Date Completed:** `2026-12-13`

9. **Technologies (comma-separated):** React 19, TypeScript 5.9, Vite 6, Tailwind CSS v4, React Router v7, Supabase, PostgreSQL 17, Row-Level Security (RLS), Supabase Realtime, Supabase Storage (WebP), Vercel Serverless Functions, Netlify Edge Parity, Zod 4, jsPDF, html5-qrcode, QRCode, RFC 5545 iCalendar, RFC 8058 One-Click Unsubscribe, Cloudflare Turnstile, Model Context Protocol (MCP), Universal Commerce Protocol (UCP), WebMCP, Paystack API, Brevo REST/SMTP Relay, Ghana SMS Gateways (Arkesel, Hubtel, mNotify)

10. **Featured Project:** `true` — *Flagship institutional ESG advisory, executive academy commerce, international badge/certificate credentialing, and live full-stack observability deployment built on SectorFusion Enterprise's PostgreSQL 17 and AI-discovery architecture.*

11. **Appearance Order:** `2`

12. **Project Pricing / Budget:** `under-50k` *(Custom Pricing: `GHS 37,087.50` / Indicative Reference `USD 2,472.50`; Optional Post-Warranty Annual Maintenance SLA: `GHS 4,800.00 / year`)*

13. **Duration:** `6 Weeks (Phased Delivery Schedule; multi-wave production build and live E2E verification completed December 2026)`

14. **Location:** `Accra, Ghana`

15. **Team Size:** `7`

16. **Live Project URL:** `https://tslsustainability.com`

17. **The Challenge (Markdown supported):**
Ahead of the Institute of Chartered Accountants, Ghana (ICAG) mandatory adoption of **IFRS S1** and **IFRS S2** for Significant Public Interest Entities (effective 1 January 2027) and Other Mandatory Adopters (effective 1 January 2028), TSL Sustainability Ltd and TSL Academy operated on a legacy Apache/PHP CodeIgniter website built on an unmodified third-party template (`Renovix`) paired with a disconnected external registration form (`preregistration.online/1128`). Forensic inspection confirmed critical defects undermining institutional authority and revenue conversion: every page leaked template placeholder contacts (`info@renovix.biz`, `+14888444999`) and declared `<html lang="zxx">`; all 8 advisory service links and `/payment` returned HTTP 404; `/events` exceeded 36 seconds load time serving 43+ unoptimized JPGs including a 21.7MP poster; `/esg` had zero body content; `/careers` hid 24 openings inside an uncrawlable JavaScript `<select>`; and Desktop Lighthouse SEO scored 60/100 with WCAG AA contrast failures.

Equally severe operational and security gaps affected TSL Academy's flagship cohorts: external registration lacked online payment checkout, corporate group discount math, valid Ghana phone/email validation, institutional invoicing, badge printing, attendance tracking, and verifiable credentials, while campaign emails fell back to a shared vendor domain (`contact@10440301.brevosend.com`) due to missing SPF/DKIM/DMARC records on `tslsustainability.com`. Without form-level anti-abuse defenses, automated replies to public form submissions also exposed corporate SMTP and Brevo accounts to bot form-bombing and provider suspension.

18. **The Solution & Technical Architecture (Markdown supported):**
**SectorFusion Enterprise** replaced both legacy properties with a decoupled full-stack TypeScript platform built on **React 19**, **TypeScript 5.9 (strict)**, **Vite 6**, **Tailwind CSS v4**, **Supabase PostgreSQL 17.12**, and **18 edge serverless APIs** (`Vercel` primary with `Netlify` routing and header parity). The relational schema spans **41 normalized public tables** across `11` checksum-tracked idempotent migrations (`001`–`011`) with **100% Row-Level Security (`41/41` tables, `141` policies, `172` indexes, zero unindexed foreign keys)**, `3` `security_invoker` views isolating gateway `secret_config` columns, `11` Supabase Realtime-published CMS tables (including `partners_sponsors`), and `56` verified `image/webp` assets (`12.24 MB`) hosted in the `tsl-media` Storage bucket with browser-side WebP upload conversion and `check_media_references()` delete protection.

Administrative operations run inside a direct-URL **19-module RBAC Admin Console** (zero public Admin chrome links, official TSL logo across all admin surfaces, decoupled independent sidebar/main scroll) governed by `8` database-backed roles (`94` permission grants across `25` permissions) and `private.guard_super_admin_changes()` triggers. The platform unifies per-event configurable payment modes, sequential A4 institutional invoicing (`INV-TSL-YYYY-NNNN`), `8`-standard physical/thermal/PVC/A4 crop-mark name tag printing (`BadgePrintEngine`), QR + 6-digit feature-phone PIN check-in Kiosk, unlimited multi-signatory custom event-type certificates (`CertificateRenderer` with Digital vs. Manual Wet-Ink toggle and public `/verify/:code` print), Custom Email & SMS Template Studio, fail-closed outbound email anti-abuse (dual-mode Cloudflare Turnstile + cryptographic SVG arithmetic CAPTCHA, honeypots, Postgres rate limits, Master Kill Switch, RFC 8058 One-Click Unsubscribe), `super_admin` 29-table SHA-256 Backup & Restore with dry-run validation, and live Supabase DB/Storage, SEO, Core Web Vitals, and SEO/CTA Funnel monitoring alongside a 9-tool Streamable-HTTP MCP server and Edge Bot/Markdown renderer.

19. **Key Outcomes (4–6 Markdown bullets):**
- **100% Real-Time CMS, Partners & WebP Media Governance:** Eliminated all hardcoded public copy across `21` public routes (`38` seeded CMS sections), added live Realtime `partners_sponsors` management (`8` tiers, `5` verified TSL ecosystem partners), migrated all `56` visual assets to `image/webp` in `tsl-media`, added browser-side WebP conversion uploaders, and enforced `check_media_references()` dependency checks before Gallery deletion.
- **End-to-End TSL Academy Commerce, Invoicing & Physical Credentialing:** Delivered row-locked individual, group (automatic early-bird + 3+ delegate 10% discounts), and walk-in bookings across 3 per-event payment modes; sequential A4 institutional Invoices (`INV-TSL-YYYY-NNNN`) with delegate self-service print and Finance reconciliation; RFC 5545 `/calendar.ics` feeds; `8`-standard International Thermal/PVC/A4 Crop-Mark Name Tag printing; QR + 6-digit feature-phone PIN Check-In Kiosk (`/admin/kiosk`); and unlimited multi-signatory custom certificates (`4` presets, `1–3` signatories, Digital vs. Manual Wet-Ink signing switch, verifiable/printable at `/verify/:code`).
- **Custom Notification Templates & Fail-Closed Email Anti-Abuse:** Shipped `/admin/templates` (`8` seeded Email and GSM-7 SMS templates with merge chips, HTML preview, and GSM-7/UCS-2 segment math) paired with disabled unverified external replies, mandatory dual-mode CAPTCHA across all `7` public forms, revoked direct `anon` PostgREST inserts, persistent PostgreSQL rate limits, a fail-closed Admin Master Outbound Email Kill Switch, daily cap, and RFC 8058 One-Click Unsubscribe (`/unsubscribe`).
- **19-Module RBAC Admin Console & 29-Table SHA-256 Backup/Restore:** Built an interactive `8`-role / `25`-permission governance matrix (`admin_set_role_permissions` atomic RPC + last-super-admin protection triggers), self-service password/invite flows, universal accessible `<ConfirmDialog>` modals (`0` native browser alerts), decoupled independent sidebar/main scrolling, and a `super_admin`-only Backup & Restore Console exporting deterministic SHA-256 JSON snapshots with dry-run 29-table diff validation prior to restore.
- **Live Supabase DB/Storage Monitoring, Core Web Vitals & SEO/CTA Funnels:** Built `/admin/analytics` backed by `admin_get_db_storage_metrics()`, `/api/monitoring`, and privacy-preserving `/api/telemetry`, surfacing real-time PostgreSQL 17.12 and `tsl-media` Storage utilization, live SEO/AI-discovery completeness audits, p50/p75 Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`), 6-source SEO/AI Discovery Funnels, and 7-stage CTA-to-Attendance Funnels.
- **Dynamic AI Discovery, Act 843 Privacy & WCAG 2.2 AA Accessibility:** Shipped live database-backed `/robots.txt`, `/sitemap.xml` (`66` URLs), `/llms.txt`, `/llms-full.txt`, 9-tool Streamable-HTTP `/api/mcp`, `/api/ucp/catalog`, Edge Bot/Social/Markdown `/api/render`, WebMCP, GPC/DNT-aware Act 843 cookie consent receipts, and a floating WCAG 2.2 AA `<AccessibilityPanel>`.

20. **Results Achieved — Measurable Impact (3–5 Markdown bullets):**
- **100% Automated Database & RLS Verification (`54 / 54 PASS`):** Verified `41` PostgreSQL 17.12 tables (`19 MB` footprint), `41/41` (`100%`) RLS coverage, `141` active RLS policies, `172` indexes with `0` unindexed foreign keys, `11` Realtime CMS tables, and strict `anon` isolation on all private tables, secrets, and admin RPCs via `node scripts/verify-db.mjs`.
- **100% Live Serverless API Test Coverage (`68 / 68 PASS`):** Verified all `18` TypeScript serverless endpoints (Invoices, Backup & Restore integrity/dry-run/RBAC, Monitoring, Telemetry, Custom Templates, Fail-Closed Anti-Abuse Kill Switch, CAPTCHA, Payments, Calendar, Opt-Out, Robots, Sitemap, LLMs, 9-tool MCP, UCP, and Edge Renderer) with `0` leftover QA rows via `node scripts/test-api-endpoints.mjs`.
- **Zero-Error TypeScript & Production Build:** Achieved `0` TypeScript errors across both client (`npx tsc --noEmit`) and serverless (`npx tsc -p tsconfig.node.json --noEmit`) bundles and clean Vite 6 production compilation (`2,628` transformed modules in `3.69s`).
- **Complete Legacy Media & Performance Remediation:** Eliminated `100%` of legacy external image hotlinks (replacing 36+ second unoptimized JPG loads with `56` verified `image/webp` assets totaling `12.24 MB` in `tsl-media` and self-hosted WOFF2 fonts), achieving verified Desktop Lighthouse baselines of **98–100/100 Performance**, **100/100 Accessibility**, **100/100 Best Practices**, and **100/100 SEO**.
- **Zero-Defect Live Browser E2E Verification:** Confirmed `0` console errors, `0` failed network requests, and `0` horizontal overflow across public and all new/upgraded admin modules in live Chrome CDP sessions, with live telemetry verified (`30` `analytics_events`, `98` `web_vitals_metrics`) and `5` publication-grade `3840×2160` showcase screenshots captured directly from the running application.

21. **Testimonial Quote:** `(Leave blank — add verified quote if available)`

22. **Testimonial Author:** `(Leave blank — add verified quote if available)`

23. **Testimonial Role:** `(Leave blank — add verified quote if available)`

24. **Ultra-HD 4K Showcase Image Plan (16:9, up to 3840×2160):**
All five showcase images below are real, unedited `3840×2160` (exact 16:9 Ultra-HD 4K, `1920×1080 @ 2x` DPR) PNG captures taken directly from the live running application via Chrome DevTools Protocol (zero AI-generated mockups):

1. **Primary Hero Cover — `docs/showcase/01-hero-public-platform-4k.png`** (`3840×2160`, `2.54 MB`, PNG)
   - **Route:** `/` (Public Homepage)
   - **Captured State:** Clean above-the-fold view (cookie banner dismissed) showcasing the overflow-safe institutional Navbar, live Realtime CMS Hero, TSL Sustainability brand identity, Interactive Campaign Banner, and Partners showcase entry.
2. **TSL Academy Workshop & Event Commerce — `docs/showcase/02-academy-events-partners-4k.png`** (`3840×2160`, `1.65 MB`, PNG)
   - **Route:** `/events/ifrs-s1-s2-preparers-workshop-dec-2026` (Public Event Detail)
   - **Captured State:** Flagship ISSB Training Partner IFRS S1 & S2 Preparers Workshop page displaying WebP poster media, early-bird/group pricing tiers, per-event payment indicators, RFC 5545 `<CalendarSyncMenu>`, and dynamic Partners & Sponsors context.
3. **Live Supabase DB/Storage, SEO, Core Web Vitals & Funnels Console — `docs/showcase/03-admin-observability-funnels-4k.png`** (`3840×2160`, `0.62 MB`, PNG)
   - **Route:** `/admin/analytics` (Admin Observability Console)
   - **Captured State:** Authenticated Admin Console featuring the official TSL WebP sidebar logo, pinned independent sidebar scroll, and live PostgreSQL 17.12 (`19 MB`, `41/41` `100%` RLS) and `tsl-media` Storage (`56` WebP files, `12.24 MB`) monitoring alongside SEO, Core Web Vitals, and Funnel tabs.
4. **Unlimited Multi-Signatory Custom Certificate Designer — `docs/showcase/04-admin-certificate-designer-4k.png`** (`3840×2160`, `0.74 MB`, PNG)
   - **Route:** `/admin/certificates` (Admin Certificate Designer)
   - **Captured State:** Event-type Certificate Designer displaying the `4` layout presets, merge tag controls, live A4 preview with embossed seal and QR verification code, and 1–3 signatory configuration with Digital Signature vs. Manual Wet-Ink Signing controls.
5. **International Physical & Thermal Name Tag Studio — `docs/showcase/05-admin-badges-templates-4k.png`** (`3840×2160`, `0.64 MB`, PNG)
   - **Route:** `/admin/events?tab=badges` (Admin QR Attendance & Physical Badge Studio)
   - **Captured State:** International Badge Studio showing all `6` seeded international standards (ISO 7810 CR80 PVC, ISO A6 Summit, 4"×6" Thermal, 4"×3" Lanyard, 90×125mm Pouch, 62×100mm Adhesive Thermal Label), Single Thermal/PVC vs. A4 Crop-Mark print selectors, and scaled live badge preview with 7 role bands, QR code, and 6-digit feature-phone PIN.

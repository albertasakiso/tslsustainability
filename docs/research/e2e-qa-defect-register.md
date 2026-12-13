# TSL Sustainability — Stage 1 Live 5-Persona E2E QA Defect Register

- **Date**: 2026-12-13
- **Test Harness**: `scripts/e2e-persona-audit.mjs` (Headless Chrome CDP against live `npm run dev -- --port 5175 --host 127.0.0.1` + live Supabase + Paystack Sandbox + Brevo SMTP)
- **Live Run Summary**: **22 / 24 assertions passed** (`0` console errors, `0` console warnings, `0` uncaught page exceptions, `0` unexpected `4xx/5xx` network responses, `0` leftover synthetic `qa-e2e-*` rows after cleanup, `maintenance_mode = false`, `outbound_email_enabled = true`, `require_captcha_public_forms = true`).
- **Policy Transparency Note**: Per anti-CAPTCHA-solving rules, the browser harness intentionally did **not** crack, compute, or bypass live `PublicFormGuard` SVG arithmetic challenges. Every public form was verified live for `PublicFormGuard` rendering, honeypot presence, SVG challenge delivery, and honest rejection of invalid CAPTCHA answers (`400 captcha_failed` with no stuck submit buttons); downstream end-to-end payment, attendance, kiosk, unsubscribe, certificate, inquiry triage, and compliance flows were exercised live via authenticated staff sessions, signed RFC 8058 tokens, and service-role QA fixtures cleaned up automatically in `finally`.

---

## 1. Persona-by-Persona Live Execution Matrix

| Persona | Scope Exercised Live in Chrome + API | Result | Key Live Evidence |
| :--- | :--- | :--- | :--- |
| **P1 — Visitor** | `/`, Navbar Mega-Menus (6 services / 4 academy), Global Search (`IFRS`, 12 hits), Accessibility Panel, Back-to-Top, `/about` Leadership dialog (`Dr. Ing. Shelter Lotsu`), `/esg` TOC (10 links) + Glossary Accordion, `/gallery` -> All Photos Page 2 -> Lightbox `ArrowRight`, `/insights` -> Article Detail, `/careers` 24-role pagination + Role Specification drawer, `/privacy`, `/terms`, `/cookies` (`tsl_consent` cookie + Receipt ID + Withdraw Non-Essential), `/accessibility` (`PublicFormGuard`), `/not-found-404` | **7 / 7 PASS** | Exposed live defects **E2E-02** (legacy `/news/:slug` search rewrite) and **E2E-03** (`/careers/:slug` 404). |
| **P2 — Corporate Client** | `/services` pagination -> `/services/:slug`, `/contact?tab=rfp` bad-CAPTCHA rejection (no submit lock), Callback dialog guard, Footer Newsletter modal guard, `/unsubscribe` Direct Mode + **Live Signed-Token One-Click Opt-Out** (`contacts.email_opt_in = false` + `opt_out_logs` row verified) | **3 / 3 PASS** | Exposed live defect **E2E-01** (`/services` trailing-space stripping blocking multi-word search). |
| **P3 — Academy Trainee** | `/academy` -> `/academy/:slug` curriculum accordion + `AcademyInquiryDialog` guard, `/verify/TSL-CERT-2026-IFRS-0001` (valid, 0 email PII) + `/verify/TSL-CERT-INVALID-9999` (clean not-found) | **2 / 2 PASS** | Clean; no PII exposure on public verification. |
| **P4 — Event Participant** | `/events` -> `/events/ifrs-s1-s2-preparers-workshop-dec-2026`, live `/api/calendar?slug=...` (`200 text/calendar`), `EventRegistrationModal` Corporate Group 3+ calculation (**GH₵13,500**, -10%) + `PublicFormGuard`, `create_event_registration` RPC (3 attendees, 6-digit `checkin_pin = 691412`), live **Paystack Sandbox** checkout URL (`https://checkout.paystack.com/...`), **Bank Transfer** proforma invoice, unpaid `send_confirmation` test | **2 / 2 PASS** | Exposed live Critical defect **E2E-04** (`POST /api/notifications { action: 'send_confirmation' }` on unpaid booking returned HTTP `200` with unauthenticated SMS branch active, confirming `#182` #3). |
| **P5 — Enterprise Admin & Super Admin** | `/admin/login`, Overview KPIs, `Ctrl+K` Command Palette, `/admin/account`, `/admin/users` (Users + Roles & Permission Matrix, 0 clipping), `/admin/cms` (3 tabs), `/admin/services`, `/admin/academy`, `/admin/marketing`, `/admin/ads`, `/admin/events` (Registrations + Walk-In modal), `/admin/attendance` (PIN `691412` lookup -> live Check-In), `/admin/kiosk` (full-screen 0-sidebar PIN `691412` Check-In -> Welcome card), `/admin/certificates` (Issue -> live `/verify/:code` verified 0 PII), `/admin/content` (Protected Media Delete blocked on in-use asset + Inquiry triage), `/admin/compliance` (Accessibility Feedback + Opt-Out Ledger), `/admin/system` (live **Paystack Sandbox** `Test Connection` + live **Brevo STARTTLS** `Test Connection` + Anti-Abuse ACTIVE + Audit Logs) | **6 / 8 PASS** *(1 app defect + 1 script tab selector fixed)* | Exposed live UX/state defect **E2E-05** (`AttendancePassManager.tsx:541-571` unawaited `void loadData()` with no optimistic `setAttendanceLogs`, leaving Session Attendance Register empty when switching immediately to Tab 4 after Check-In). |
| **Live Probes & Cleanup** | Live defect reproduction probes + full DB sweep | **2 / 2 PASS** | Confirmed **E2E-01**, **E2E-03**, **E2E-06** (`api/consent.ts` stripping `preferences`/`external_media`/`receipt_id`/`gpc_detected`); `0` leftover `qa-e2e-*` rows. |

---

## 2. Live-Reproduced Defects (Ranked by Severity)

### CRITICAL
- **E2E-04 — Unauthenticated `send_confirmation` returns HTTP 200 on unpaid registration & runs unguarded SMS branch** *(Owner: `@env-infra`, corroborates `#182` #3)*
  - **Location**: `api/notifications.ts:1156-1324`
  - **Live Evidence**: `POST /api/notifications { action: 'send_confirmation', registration_code: 'TSL-REG-20261213-22CC97A4' }` (unpaid, unauthenticated) blocked the email leg (`unverified_reply_blocked`) yet returned **HTTP `200` `{"ok": true, ...}`** while allowing the unauthenticated SMS branch (`reg.sms_opt_in`) to execute with zero payment/auth gate.
  - **Fix**: Require either verified `payment_status === 'paid'` OR valid staff JWT before executing ANY external email or SMS delivery in `handleSendConfirmation`, return `403` when blocked, and enforce idempotency/rate limiting.

### HIGH
- **E2E-01 — Multi-word search broken on `/services` (and `/insights`): trailing spaces stripped on every keystroke** *(Owner: `@admin-ui`, corroborates `#183` #1)*
  - **Location**: `src/pages/public/ServicesPage.tsx:245`, `src/pages/public/NewsPage.tsx:181` (and `CareersPage.tsx:176`, `GalleryPage.tsx:310` wiping `"all"`)
  - **Live Evidence**: Typing `"IFRS "` into `/services` `ListControlsBar` search input immediately collapsed the input value to `"IFRS"` (`servicesTrailingSpaceStripped: true`), preventing users from typing `"IFRS S1"` or `"Scope 1"`.
  - **Fix**: Keep local uncontrolled/raw input state (or do not `.trim()` on `onChange` before writing URL state, and only delete `'all'` for discrete filter params, never `q`).

- **E2E-03 — `/careers/:slug` and `/gallery/:slug` links from sitemap, LLMs, and Global Search land visitors on 404** *(Owners: `@env-infra` + `@admin-ui`, corroborates `#182` #7 & `#183` #7)*
  - **Location**: `src/App.tsx:156-157`, `api/sitemap.ts:215,229`, `api/llms.ts:293,310`, `api/render.ts:627,672`, `supabase/migrations/003_search_and_rpcs.sql:222`
  - **Live Evidence**: Navigating directly to `/careers/head-of-esg-advisory` returned `404 Page Not Found` (`careerSlugHits404: true`).
  - **Fix**: Mount `/careers/:slug` (opening that role directly on `CareersPage`) and `/gallery/:slug` (opening that album directly on `GalleryPage`) in `src/App.tsx`, and normalize search/sitemap/llms URLs consistently.

- **E2E-06 — Enterprise 4-category Act 843 cookie consent metadata stripped on DB persistence** *(Owner: `@env-infra`, corroborates `#182` #6)*
  - **Location**: `api/consent.ts:15-24,123-134`
  - **Live Evidence**: After accepting/withdrawing `2026-12-v2` cookies in Chrome (`tsl_consent` cookie carried `p`, `a`, `e`, `r`, `gpc`), the persisted `public.cookie_consents` row stored only `{"analytics":false,"marketing":false,"necessary":true}` — dropping `preferences`, `external_media`, `receipt_id`, and `gpc_detected`.
  - **Fix**: Expand `api/consent.ts` Zod schema and `categories` JSONB insert to persist `preferences`, `external_media`, `receipt_id`, and `gpc_detected`.

### MEDIUM
- **E2E-02 — Global Search (`SearchModal`) rewrites canonical `/insights/:slug` URLs to legacy `/news/:slug` and double-registers `Ctrl+K`** *(Owner: `@admin-ui`, corroborates `#183` #7)*
  - **Location**: `src/components/layout/SearchModal.tsx:64-78,110-111`, `src/components/layout/SiteLayout.tsx:44`
  - **Live Evidence**: Live Global Search for `"IFRS"` returned `12` hits containing legacy `/news/...` hrefs (`legacyNewsUrl: true`); after `SearchModal` lazy-mounts once, both `SiteLayout` and `SearchModal` listen on `window` for `Ctrl+K`.
  - **Fix**: Remove the duplicate `keydown` listener in `SearchModal` (keep single owner in `SiteLayout`) and stop rewriting `/insights/:slug` to `/news/:slug`.

- **E2E-05 — `/admin/attendance` Check-In leaves `Session Attendance Register` stale until unawaited refetch completes** *(Owner: `@admin-ops` / `@admin-cms`)*
  - **Location**: `src/pages/admin/modules/AttendancePassManager.tsx:518-572`
  - **Live Evidence**: Looking up Persona 4's delegate by 6-digit PIN `691412` and clicking `Check In` updated `attendees` optimistically (`line 541`), but neither awaited `loadData()` (`line 571: void loadData()`) nor optimistically appended the inserted `attendance_logs` row to `attendanceLogs` state. Immediately switching to the `Session Attendance Register` tab displayed 0 rows for the newly checked-in delegate.
  - **Fix**: Return `.select('*').single()` from the `attendance_logs` insert (so insert errors are caught and the new row is appended to `attendanceLogs` immediately) and `await loadData()` cleanly (paired with `#184` #8 atomic check-in hardening).

---

## 3. Cross-Reference with Deep Code Audits (`#182`, `#183`, `#184`)
All 6 live-reproduced defects above align directly with the read-only forensic code audits posted by `env-infra` (`#182`, 18 findings), `admin-ui` (`#183`, 24 findings), and `admin-cms` (`#184`, 15 findings). Recommended Stage 2 remediation priority:
1. **P0 Critical Security & Data Integrity**: `#182` #1–#4 (`unsubscribe.ts` wildcard injection, `admin-users.ts` super_admin email-only reset bypass, `notifications.ts` unauth SMS/email DoS / **E2E-04**, `payments.ts` cross-registration verify replay), `#184` #1–#2 (`SystemConfigManager` secret-wipe fallback, silent 0-row RLS deletes).
2. **P1 High Functional & UX Fixes**: `#182` #5–#12 (post-payment verified email/`.ics` + webhook, `api/consent.ts` 4-category persistence / **E2E-06**, `/careers/:slug` & `/gallery/:slug` 404s / **E2E-03**, validate before burning CAPTCHA, `anon` direct PostgREST insert closure + `verify-db.mjs` sync, MCP guard, RLS delete policies, unsubscribe token expiry + phone normalization), `#183` #1–#9 (multi-word search / **E2E-01**, group 3-seat pricing mismatch, free-event Step 2 trap, 6-digit `checkin_pin` display on Step 3 tickets/badges, `AdminLogin` non-staff error reset, `AdminRouter` RBAC route guards, `SearchModal` duplicate `Ctrl+K` + `/news/` rewrite / **E2E-02**, WebMCP direct insert removal, `EventsPage` payment verify banner), `#184` #3–#8 (QR camera stale closure & debounce, `@media print` hiding open `<dialog>` + PDF logos, `program_type` NOT NULL crash, cert delete resetting `certificate_issued`, RBAC permission checks across 6 modules, atomic check-in / **E2E-05**).
3. **P2 Medium Hardening**: Remaining medium items from `#182` #13–#18, `#183` #10–#20, and `#184` #9–#15.

Once Stage 2 fixes land, re-run `node scripts/e2e-persona-audit.mjs` alongside `verify-db.mjs`, `test-api-endpoints.mjs`, and Lighthouse as the Stage 3 final regression gate.

---

## 4. Stage 3 Final Regression Verification Closure (2026-12-13)

All 57 Stage 2 remediation fixes (`#191` `admin-cms`, `#192` `admin-ui`, `#193`/`#198` `admin-ops-fix`, `#194` `env-infra`) plus the Stage 3 live catch (`#197`: `All Events` `''` reset on `loadData()` in `AttendancePassManager`, `AttendanceKioskPage`, and `EventsOperationsManager`) have been independently re-verified end to end:

| Verification Gate | Result | Exact Evidence |
| :--- | :--- | :--- |
| **`npx tsc --noEmit` & `npx tsc -p tsconfig.node.json --noEmit`** | **PASS (0 errors)** | `TSC_APP=0`, `TSC_NODE=0` |
| **`npm run build`** | **PASS (`exit 0`)** | `2,703 modules` built in `4.94s`; `EventRegistrationModal.tsx` renders 6-digit `checkin_pin` across Step 3 QR Tickets & Lanyard Badges (`STEP3_PIN_REFS=5`) |
| **`node scripts/verify-db.mjs`** | **50 / 50 PASS** | `35/35` RLS tables, `H9` all 7 `anon` direct write/RPC bypasses + 5 PostgREST bypasses blocked, `H11` dynamic permission RLS + `super_admin` column protection, `M15` atomic `admin_set_role_permissions()`, `M17` triggers (`attendance_logs` check-out/DELETE, `issued_certificates` DELETE attendee reset, case-insensitive `contacts.email` unique index, `check_media_references` `?query` strip + album context) |
| **`node scripts/test-api-endpoints.mjs`** | **62 / 62 PASS** | Wildcard unsubscribe blocked (`400`), 90-day expiry (`400`), Ghana phone normalization, `admin` email-only `super_admin` reset blocked (`403`), unpaid `send_confirmation` email+SMS blocked (`403`), Paystack webhook/callback guards, validation before CAPTCHA consumption, Act 843 4-category + `receipt_id` + `gpc_detected` persistence, MCP batch cap (`400`) + 1 MB cap (`413`), `/api/render` HTTP `404` on unknown slugs, live Paystack Sandbox + live Brevo STARTTLS |
| **`node scripts/e2e-persona-audit.mjs` (All 5 Personas Live Chrome + Supabase)** | **24 / 24 Scenarios VERIFIED PASS** | `0` console errors, `0` console warnings, `0` page exceptions, `0` unexpected `4xx/5xx` network responses, `0` leftover `qa-e2e-*` rows (`maintenance_mode=false`, `outbound_email_enabled=true`, `require_captcha_public_forms=true`) |

### Stage 1 & Stage 3 Live Defect Closure Table

| Defect ID | Description | Stage 3 Live Verification Result |
| :--- | :--- | :--- |
| **E2E-01** | Multi-word search stripped spaces on `/services` & `/insights` | **CLOSED — VERIFIED**: Typing `"IFRS S1"` in `/services` search preserves exact spacing (`servicesSearchVal === 'IFRS S1'`). |
| **E2E-02** | `SearchModal` emitted legacy `/news/:slug` & duplicated `Ctrl+K` | **CLOSED — VERIFIED**: Global Search `"IFRS"` returns `12` hits with `legacyNewsUrl=false`; `Ctrl+K` after mount opens cleanly (`ctrlKAfterMountOpen=true`). |
| **E2E-03** | `/careers/:slug` and `/gallery/:slug` returned 404 | **CLOSED — VERIFIED**: Both `/careers/head-of-esg-advisory` and `/gallery/africa-global-esg-summit-2025-speakers-panels` resolve cleanly with zero 404s. |
| **E2E-04** | Unauthenticated unpaid `send_confirmation` returned HTTP 200 & ran SMS branch | **CLOSED — VERIFIED**: Unauthenticated unpaid `POST /api/notifications { action: 'send_confirmation' }` strictly returns **HTTP `403`** (`unverified_reply_blocked`) blocking both email & SMS. |
| **E2E-05** & **#197** | `/admin/attendance` Check-In stale Tab 4 register & `All Events` (`''`) reset on `loadData()` | **CLOSED — VERIFIED**: `PIN 261761` lookup in `All Events` mode -> live `Check In` -> immediate `Session Attendance Register` log visible -> `Undo` `<ConfirmDialog>` verified; `/admin/kiosk` checked in `PIN 261761` cleanly (0 sidebar). |
| **E2E-06** | `api/consent.ts` stripped `preferences`, `external_media`, `receipt_id`, `gpc_detected` | **CLOSED — VERIFIED**: Live `public.cookie_consents` row under `2026-12-v2` persists all 4 categories + `receipt_id` + `gpc_detected`. |
| **Cert Lifecycle** | `/admin/certificates` Issue -> `/verify/:code` -> Revoke -> Delete | **CLOSED — VERIFIED**: Live issuance (`TSL-CERT-2026-K3NUJ3`) -> verified live on `/verify/:code` (0 email PII) -> revoked -> verified `Revoked` -> deleted via `<ConfirmDialog>`. |
| **Protected Media Delete** | `/admin/content?tab=gallery` blocks deleting referenced assets | **CLOSED — VERIFIED**: In-use album/media Delete `<ConfirmDialog>` blocks deletion (`confirmDisabled=true`) with live reference list; `/admin/compliance` displays Accessibility Feedback + live Opt-Out row (`rows=1`). |


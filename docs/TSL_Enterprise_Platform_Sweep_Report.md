# TSL Sustainability & TSL Academy — Whole-App Performance, SEO, Security & Visual Performance Sweep Report

**Prepared by:** SectorFusion Enterprise (`https://www.sectorfusionenterprise.com` | `REG: BN555610525` | `GRA TIN: P0062456873`)  
**Prepared for:** TSL Sustainability Ltd & TSL Academy (`https://tslsustainability.com`)  
**Audit Date:** 25 December 2026  
**Scope:** Production Frontend (`24` public routes), Admin Console (`22` modules), Serverless API Layer (`25` endpoints), Supabase PostgreSQL (`51` tables) & Storage (`tsl-media`), Dependencies, Headers & Core Web Vitals  

---

## 1. Executive Summary

Following a whole-application audit and remediation cycle across performance, technical SEO, security, and visual stability, the platform achieved **100 / 100 across all four Lighthouse categories (Performance, Accessibility, Best Practices, and SEO) on all 8 audited public routes for both Desktop and Mobile (`16 / 16` runs)**, **0 production dependency vulnerabilities**, **68 / 68 database integrity checks passing**, and **78 / 78 live API tests passing**.

| Category | Baseline (`/` Desktop / Mobile) | Post-Sweep (`16 / 16` Desktop & Mobile) | Key Measurable Improvement |
|---|---:|---:|---|
| **Performance** | `94` / `99` | **`100` / `100`** | Hero image `-87.8%` (`513.9 KB -> 62.8 KB`); total Storage `-7.99 MB`; root `index.js` `398 KB -> 246 KB`; inner Mobile LCP `3.8s -> 0.9s` |
| **SEO** | `100` / `100` | **`100` / `100`** | Full JSON-LD (`WebSite` + `SearchAction`, `Organization`, `BreadcrumbList`, domain schemas) across `21` indexable routes + `noIndex` on `3` utility routes |
| **Accessibility** | `100` / `100` | **`100` / `100`** | Zero target-size overlaps, zero contrast defects, zero label-content mismatches, `44px` minimum hit targets |
| **Best Practices** | `96` / `96` | **`100` / `100`** | Zero console errors, zero failed network requests, strict CSP & `vite preview` parity |
| **Visual Stability (CLS)** | `0.011` / `0.064` | **`0.000` (Home) / `0.000` (all 8 Mobile)** | Live Hero snapshot sync, `font-size-adjust: from-font`, explicit `width`/`height` on 100% of images |
| **Security (`npm audit`)** | `1` HIGH (`dompurify < 3.5.0`) | **`0` vulnerabilities** | Patched `GHSA-hrxw-jjj6-2g2j`, tightened CSP, hardened 3 API endpoints, `51 / 51` RLS tables |

---

## 2. Measured Lighthouse Results (`16 / 16` Perfect `100 / 100 / 100 / 100`)

Measured via headless Chromium (`ms-playwright/chromium-1259`) and Lighthouse CLI against the production build (`vite preview`, production-equivalent CSP & immutable asset headers):

| Route | Mode | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | Desktop | **100** | **100** | **100** | **100** | 0.4 s | 0.8 s | 0 ms | 0.000 | 0.6 s |
| `/about` | Desktop | **100** | **100** | **100** | **100** | 0.4 s | 0.8 s | 0 ms | 0.010 | 0.6 s |
| `/services` | Desktop | **100** | **100** | **100** | **100** | 0.2 s | 0.2 s | 0 ms | 0.006 | 0.5 s |
| `/academy` | Desktop | **100** | **100** | **100** | **100** | 0.4 s | 0.4 s | 0 ms | 0.008 | 0.6 s |
| `/events` | Desktop | **100** | **100** | **100** | **100** | 0.4 s | 0.4 s | 0 ms | 0.001 | 0.7 s |
| `/esg` | Desktop | **100** | **100** | **100** | **100** | 0.2 s | 0.2 s | 0 ms | 0.001 | 0.6 s |
| `/newsletters` | Desktop | **100** | **100** | **100** | **100** | 0.2 s | 0.2 s | 0 ms | 0.000 | 0.5 s |
| `/contact` | Desktop | **100** | **100** | **100** | **100** | 0.2 s | 0.2 s | 0 ms | 0.002 | 0.5 s |
| `/` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 30 ms | 0.000 | 1.5 s |
| `/about` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 20 ms | 0.000 | 1.7 s |
| `/services` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 20 ms | 0.000 | 1.8 s |
| `/academy` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 20 ms | 0.000 | 1.4 s |
| `/events` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 20 ms | 0.000 | 1.5 s |
| `/esg` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 30 ms | 0.000 | 1.8 s |
| `/newsletters` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 20 ms | 0.000 | 1.6 s |
| `/contact` | Mobile | **100** | **100** | **100** | **100** | 0.9 s | 0.9 s | 10 ms | 0.000 | 1.5 s |

---

## 3. Remediations Shipped in This Sweep

### 3.1 Performance (`94 -> 100` Desktop, `99 -> 100` Mobile, Inner Mobile `89 -> 100`)
- **Storage Media Right-Sizing (`scripts/optimize-storage-images.py`)**: Re-encoded all `47` images over `110 KB` in `tsl-media` to crisp Lanczos WebP (`method=6`) with `Cache-Control: public, max-age=31536000, immutable`, reducing total footprint from **`11.85 MB` to `3.86 MB`** (`-7.99 MB` / `-67.4%`). Primary Hero LCP image `events/group2.webp` dropped from **`513.9 KB` to `62.8 KB`** (`-87.8%`).
- **Zero-Preflight Settings Bootstrap & Dual Preconnect**: Added both CORS and non-CORS `<link rel="preconnect">` hints for Supabase Storage/REST in `index.html`, and switched `requestLiveSiteSettings()` in `src/context/CmsContext.tsx` to a CORS Simple Request (zero custom headers, eliminating the cross-origin `OPTIONS` preflight while preserving Zero-Flash Maintenance Mode).
- **2-Tier Deduplicated CMS Hydration**: Fixed a mount-time race that fetched the 13-table CMS catalog twice (`inFlightRefreshRef` deduplication), prioritizing Tier 1 above-the-fold data (`site_settings`, `cms_sections`, `services`, `academy_programs`, `events`) and deferring Tier 2 below-the-fold collections (`partners_sponsors`, `news_articles`, `gallery_*`, `team_members`, `career_openings`, `newsletter_issues`, `ad_campaigns`) to idle frames.
- **Root-Only Hero LCP Preload & Synchronous Route Chunk Bypass**: Injected `<link rel="preload" as="image" fetchpriority="high">` for `events/group2.webp` in `src/main.tsx` strictly on `/` and `/home` (avoiding unused-preload warnings on `/admin` and inner routes), and introduced `lazyPreloadable()` in `src/App.tsx` to render preloaded inner routes synchronously on first pass—bypassing React's `300 ms` `<Suspense>` fallback throttle and cutting simulated Mobile 4G LCP from `3.8 s` to `0.9 s`.
- **Vendor Chunk Splitting**: Split `react`, `react-dom`, and `scheduler` into `vendor-react` (`186.73 kB` / `58.62 kB` gzip) in `vite.config.ts`, trimming root `index.js` from `398 kB` to `246.47 kB` (`65.33 kB` gzip).

### 3.2 Technical SEO & AI Discovery (`100 / 100` Across All 16 Runs)
- **Full 24-Route Metadata & Structured Data**: Audited `usePageSeo()` across all 24 public pages (`src/lib/seo.ts`): added `buildWebSiteJsonLd` (with `SearchAction`), `buildBreadcrumbJsonLd`, and `buildWebPageJsonLd`, ensuring every indexable route emits unique `<title>`, `<meta name="description">`, canonical URL, Open Graph/Twitter card tags, and schema.org JSON-LD, while private/transactional routes (`/unsubscribe`, `/checkin`, `NotFoundPage`) emit `noindex, nofollow`.
- **AI Discovery Spec Compliance**: Updated `api/llms.ts` to follow the `llmstxt.org` Markdown link structure (`# H1`, `> summary`, `##` sections with `- [Title](URL): Description`), expanded `api/robots.ts` disallow rules for internal operational endpoints (`/api/cron-jobs`, `/api/finance`, `/api/my-pass`, `/api/venue-checkin`), and wired `/robots.txt`, `/llms.txt`, `/sitemap.xml`, and `/.well-known/*` cleanly in `vite.config.ts` preview mode.

### 3.3 Security Hardening (`0` Vulnerabilities, `51 / 51` RLS, `25` APIs Audited)
- **Dependency Patch**: Resolved the single high-severity vulnerability (`dompurify < 3.5.0`, `GHSA-hrxw-jjj6-2g2j`) via `npm audit fix` while preserving the Netlify-safe `overrides.postcss = "8.5.33"` pin (`npm audit --omit=dev`: `0 vulnerabilities`).
- **Stricter Security & Cache Headers (`netlify.toml`, `vercel.json`, `vite.config.ts`)**:
  - Removed unused `https://fonts.googleapis.com` and `https://fonts.gstatic.com` origins from CSP (`style-src 'self' 'unsafe-inline'; font-src 'self' data:;`) since all fonts are self-hosted.
  - Added explicit `worker-src 'self'; manifest-src 'self';` directives and `X-Permitted-Cross-Domain-Policies: none`.
  - Configured `Cache-Control: no-cache, must-revalidate` on `/sw.js` and `public, max-age=86400` on `/manifest.webmanifest` and `/favicon.svg`.
- **Serverless API Hardening**: Added CORS + `nosniff` + `413` body-size enforcement (`assertBodyWithinLimit`) to `api/venue-checkin.ts`, and added a sliding IP rate limit (`30 req / 15 min`) on unauthenticated `?registration=` calendar lookups in `api/calendar.ts`.

### 3.4 UI Visual Performance & Accessibility (`100 / 100` Accessibility, `0.000` Mobile CLS)
- **Zero-Shift Hero & ESG Hub**: Synchronized `HomePage.tsx` Hero fallback content with live `home/hero` and cached `tsl_home_hero_snapshot_v1`, applied `font-size-adjust: from-font` in `src/styles/tokens.css`, removed a redundant loading skeleton in `EsgHubPage.tsx` (`CLS 0.088 -> 0.001`), and ensured explicit `width`/`height`/`alt` on `100%` of public images.
- **Accessibility Hygiene**: Removed off-screen `content-visibility: auto` wrappers from `HomePage.tsx` that caused axe-core bounding-box overlaps on mobile/desktop, and removed redundant `aria-label` overrides on `PartnerCard` and `#in-the-media` buttons to satisfy `label-content-name-mismatch`.

---

## 4. Package & Module Replacement Advisory (Based on Live `npm outdated` Audit)

Every recommendation below is derived directly from this repository's current `package.json` and `npm outdated` output, ranked by real engineering return versus migration risk.

### Tier 1 — Safe, Immediate Drop-In Upgrades (Low Risk, Recommended Next Maintenance Window)
| Package / Module | Current | Latest | Advisory Recommendation |
|---|---:|---:|---|
| `@supabase/supabase-js` | `2.119.2` | `2.121.0` | Patch/minor bugfixes for Realtime & Auth MFA; drop-in compatible. |
| `react` & `react-dom` | `19.1.10` | `19.3.1` | Latest React 19 minor with improved `<Suspense>` scheduling and hydration diagnostics. Pair with `@types/react` `19.3.4`. |
| `react-router-dom` | `7.18.6` | `7.18.8` | Patch release; zero breaking changes. |
| `lucide-react` | `1.77.0` | `1.96.0` | Expanded icon set; drop-in compatible. |
| `tailwind-merge` | `3.7.1` | `3.7.3` | Patch release; zero breaking changes. |
| `html5-qrcode` | `2.3.8` | `2.3.9` | Patch update. **Longer-term replacement note**: `html5-qrcode` (`375 kB` chunk) is lightly maintained; consider replacing it in a future release with native **`BarcodeDetector` API** (built into Chrome/Edge/Android) with a tiny `@zxing/browser` or `jsqr` (`~45 kB`) fallback for Safari/Firefox, cutting kiosk scanner JS by ~`85%`. |

### Tier 2 — High-Impact Module Replacements (Medium Effort, High Operational Payoff)
1. **Replace `html2canvas` (bundled inside `jspdf` `4.2.1`) for Server-Side PDF Certificates & Invoices (`~408 kB` client bundle)**:
   - Currently, `CertificateRenderer` / `certificateExport` runs `html2canvas` + `jsPDF` in the browser (already lazy-loaded so initial page speed is unaffected). For enterprise scale (100+ delegates per summit), moving PDF generation to a lightweight server-side **Playwright/Chromium print service** or **`@react-pdf/renderer` / `pdf-lib`** eliminates subtle cross-browser font differences and enables automatic background PDF attachment directly inside `api/payments.ts` and `api/cron-jobs.ts` without an admin browser tab open.
2. **Replace `vite` `6.4.6` + `@vitejs/plugin-react` `5.2.0` -> `vite` `8.4.6` + `@vitejs/plugin-react` `6.4.0` (Rolldown)**:
   - Vite 8 adopts the Rust-based **Rolldown** bundler, cutting production build times by 3–5× (`4s -> ~1s`) and unifying esbuild/Rollup behavior. Requires testing `vite.config.ts` `manualChunks` (`advancedChunks` in Rolldown) and Netlify Node 22 build compatibility on a staging branch before merging to `main`.
3. **Evaluate `typescript` `5.9.3` -> `typescript` `7.1.2` (Native Go Compiler `tsgo`)**:
   - TypeScript 7 offers ~10× faster `tsc --noEmit` checking. Validate `tsconfig.json` and `tsconfig.node.json` strict flags on a feature branch before switching CI/Netlify builds.
4. **Upgrade `@vercel/node` (`32.0.0` -> `44.0.0`) & `@types/node` (`22.20.5` -> keep on `22.x` LTS)**:
   - Keep `@types/node` pinned to the **`22.x` LTS line** to match `NODE_VERSION = "22"` in `netlify.toml` (avoid jumping to `26.x` types while Netlify runs Node 22). Upgrade `@vercel/node` only when deploying on Vercel's Node 22 runtime.

---

## 5. Enterprise-Grade Feature Upgrades Worth Prioritizing Next

1. **Multi-Currency Automatic FX & Corporate Invoicing Automation**:
   - Connect `fx_usd_rate` in `site_settings` to a daily Bank of Ghana / ExchangeRate API cron check (with admin manual override lock) and add **Purchase Order (PO) upload + Net-15 / Net-30 Corporate Approval Workflow** directly in `/events` group registration and `/admin/finance`.
2. **Delegate Learning Management & CPD Transcript Portal (Extending `/my-pass`)**:
   - Expand `/my-pass` with optional passwordless email OTP sign-in so repeat TSL Academy alumni can view their **multi-year ICAG/CPD credit history**, download all historical certificates, access course slides/workbooks hosted in private signed-URL Supabase Storage buckets, and re-download past tax invoices in one place.
3. **True Server-Side Pre-Rendering / Edge SSR (or Static Prerendering) for Public Pages**:
   - Today `api/render.ts` serves full SSR HTML/Markdown to AI and social crawlers while browsers render the React SPA (already scoring `100 / 100` in Lighthouse). Adding build-time prerendering for static marketing routes (`/`, `/about`, `/services`, `/esg`, `/academy`) would also reduce cold first-paint dependency on client JS for older enterprise browsers.
4. **Database Staging Branch & Automated Off-Site Encrypted Backups**:
   - Pair the built-in 37-table SHA-256 manual export in `/admin/backups` with **Supabase Pro ($25/month)** to eliminate Free-tier 7-day inactivity pausing, unlock Point-in-Time Recovery (PITR), and schedule automated weekly encrypted snapshots to an independent Cloudflare R2 or AWS S3 bucket.
5. **Real-Time Webhook & Delivery Alerting (Slack / Microsoft Teams / WhatsApp Business)**:
   - Extend `internal_alert_recipients` in `/admin/system` to push instant webhook alerts to TSL Finance and Academy Ops whenever a `deducted_not_reflected` Payment Challenge (`PC-TSL-YYYY-NNNN`) is logged, a webhook signature fails, or `/api/health` detects degraded database latency.
6. **CSP Nonce Mode for Zero `'unsafe-inline'` Styles**:
   - At the edge (Netlify Edge Functions / Vercel Middleware), migrate `style-src 'self' 'unsafe-inline'` to per-request cryptographic nonces for an A+ Observatory header posture once inline print/preview styles are moved to external sheets.

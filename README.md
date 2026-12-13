# TSL Sustainability & TSL Academy Platform

Enterprise web platform, real-time content management system, executive training and event lifecycle suite, certificate verification portal, and AI-discoverable service layer for **TSL Sustainability** and **TSL Academy** (Accra, Ghana), engineered by **SectorFusion Enterprise**.

---

## 1. System Overview

This platform replaces the static site previously hosted at `tslsustainability.com` and disconnected third-party registration links with a unified, database-backed web application covering:

- **Real-Time CMS Public Website**: Home, About & Leadership, ESG & Sustainability Advisory Services, ESG & IFRS S1/S2 Knowledge Hub, TSL Academy Executive Programmes, Upcoming & Past Events, Insights & Technical Memos, Media Galleries, Careers, Public Certificate Verification (`/verify`), Privacy Notice (`/privacy`), and Consultation/RFP Intake (`/contact`). All published content updates propagate live to active browser sessions via Supabase Realtime without page refresh.
- **Event & Academy Lifecycle Operations**: Individual and corporate group bookings with authoritative server-side fee calculation (regular, early-bird/seasonal, and 3+ delegate 10% group discounts), modular online payment and corporate invoice checkout, automated email and SMS confirmations, scannable QR tickets, printable physical lanyard name badges, camera/manual QR check-in attendance logs, configurable completion certificates with PDF export, and public credential verification.
- **Interactive Campaign & CRM Suite**: Placement-based promotional campaigns (`announcement_bar`, `hero_spotlight`, `slide_in_card`, `modal_offer`, `inline_banner`) with impression/click analytics, participant CRM segmentation, and opt-in-enforced Email/SMS campaign dispatch.
- **Role-Based Admin Console (`/admin`)**: Authenticated management portal with strict role separation (`super_admin`, `content_manager`, `event_coordinator`, `finance_officer`, `marketing_officer`), paginated/sortable/filterable data tables with CSV export, live Maintenance Mode and downtime banner controls, provider configuration and live connection tests, and audit logging.
- **2026 AI-Discoverable & MCP Architecture**: Dynamic XML sitemap, `llms.txt` and `llms-full.txt`, Streamable HTTP public MCP server, A2A Agent Card, UCP discovery and live catalog, Edge Bot/Markdown content negotiation (`Accept: text/markdown`), browser-side WebMCP (`navigator.modelContext`), and PostgreSQL hybrid full-text + trigram search.

---

## 2. Technology Stack & Repository Layout

- **Frontend**: Vite 6, React 19, TypeScript 5, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, `lucide-react`, `qrcode`, `html5-qrcode`, `jsPDF`.
- **Backend & Serverless API**: Vercel Node Functions (`api/**/*.ts`) with `zod` schema validation and server-side Supabase admin client (`SUPABASE_SECRET_KEY` isolated strictly to server runtimes).
- **Database & Realtime**: PostgreSQL 17 on Supabase (`supabase/migrations/`) with Row-Level Security enabled on all 26 tables, least-privilege grants, `security_invoker` views isolating provider secrets, weighted `tsvector` + `pg_trgm` hybrid search, and `supabase_realtime` publication.

```text
.
├── api/                         # Serverless API routes (MCP, UCP, llms, sitemap, render, payments, notifications)
│   └── _lib/supabase.ts         # Server-only Supabase admin client, JWT/RBAC verifier, HTTP & Zod helpers
├── docs/                        # Formal audit, TRD, proposal (.md/.docx), and research artifacts
├── public/                      # Static assets, robots.txt, and _redirects
├── scripts/                     # Migration runner, admin bootstrap, DB verifier, and API endpoint test suite
├── src/
│   ├── components/              # Public layout, ad campaign engine, registration modal, admin data table
│   ├── context/                 # Real-time CMS & settings context
│   ├── lib/                     # Browser Supabase client, Database types, WebMCP tool registry
│   ├── pages/                   # Public routes (`pages/public`) and lazy-loaded Admin console (`pages/admin`)
│   └── styles/                  # WCAG-calibrated design tokens (`tokens.css`) and Tailwind v4 / print styles (`index.css`)
├── supabase/migrations/         # Idempotent PostgreSQL schema, RLS/indexes, RPCs, and verified TSL content seeds
├── vercel.json                  # Production rewrites, bot/Markdown routing, security headers, discovery CORS
└── netlify.toml                 # Netlify build, redirects, and security/CORS header parity
```

---

## 3. Local Development Setup

### Prerequisites

- Node.js `>= 20.0.0` (verified on Node 24 LTS) and npm
- Access to the target Supabase project (`wkrgdrzqiwspcmsaodcm`)

### Installation & Local Server

1. Copy `.env.example` to `.env.local` and supply the project Supabase URL, publishable key, server secret key, and PostgreSQL connection strings. Never commit `.env.local`.
2. Install exact pinned dependencies:

   ```bash
   npm install
   ```

3. Start the Vite development server:

   ```bash
   npm run dev
   ```

4. Run strict TypeScript validation and production bundle build:

   ```bash
   npm run typecheck
   npm run build
   ```

### Environment Variable Separation

| Prefix / Scope | Purpose | Exposure |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL` | Browser Supabase client and Realtime subscriptions | Public client bundle (safe publishable key only) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL` | Serverless API routes (`api/**/*.ts`) and admin verification | Server-only (never expose to browser) |
| `DATABASE_URL`, `DIRECT_URL`, `SESSION_POOLER_URL` | Migration execution and verification scripts (`scripts/*.mjs`) | Local / CI server-only |
| Payment, Email & SMS env vars (`.env.example`) | Optional fallback credentials when not yet saved in Admin System Config | Server-only |

---

## 4. Database Migrations, Bootstrap & Verification

All database scripts load credentials from `.env.local` and run idempotently against PostgreSQL:

```bash
# 1. Apply all SQL migrations in supabase/migrations/ (001 through 004) and reload PostgREST schema cache
node scripts/apply-migrations.mjs

# 2. Ensure the initial super_admin account exists in Supabase Auth and public.user_profiles
node scripts/bootstrap-admin.mjs

# 3. Verify all 26 tables, RLS policies, indexes, Realtime publication, views, and RPCs
node scripts/verify-db.mjs

# 4. Run end-to-end live verification of all serverless API endpoints against Supabase
node scripts/test-api-endpoints.mjs
```

---

## 5. Deployment (Vercel & Netlify)

### Vercel (Primary Full-Stack Target)

`vercel.json` configures Vite static output (`dist/`), 30-second max duration for `api/**/*.ts` serverless functions, discovery endpoint rewrites, `Accept: text/markdown` and AI/social crawler routing to `/api/render`, SPA fallback to `/index.html`, strict security headers (preserving `camera=(self)` in `Permissions-Policy` for QR badge check-in via `html5-qrcode`), and open CORS on public discovery endpoints.

Set all variables listed in `.env.example` in the Vercel Project Settings (marking `SUPABASE_SECRET_KEY`, database URLs, and gateway keys as server-only).

### Netlify (Static & Redirect Parity)

`netlify.toml` and `public/_redirects` mirror the public discovery rewrites, SPA fallback (`/* -> /index.html 200`), cache control rules, and security/CORS headers for Netlify deployments.

---

## 6. 2026 AI-Discoverability, MCP & UCP Endpoints

| Public Path | Target Handler | Format | Purpose |
| :--- | :--- | :--- | :--- |
| `/sitemap.xml` | `api/sitemap.ts` | `application/xml` | Live XML sitemap covering core routes and all published services, programmes, events, insights, albums, and careers |
| `/llms.txt` | `api/llms.ts?mode=summary` | `text/markdown` | Concise machine-readable organization, service, Academy, and pricing index |
| `/llms-full.txt` | `api/llms.ts?mode=full` | `text/markdown` | Expanded Markdown catalog with deliverables, curricula, agendas, inclusions, and pricing tiers |
| `/.well-known/mcp.json` | `api/mcp.ts?manifest=mcp` | `application/json` | Public Model Context Protocol discovery manifest |
| `/.well-known/agent.json` | `api/mcp.ts?manifest=agent` | `application/json` | Agent-to-Agent (A2A) capability card |
| `/api/mcp` | `api/mcp.ts` | `application/json` | Streamable HTTP JSON-RPC 2.0 public MCP server (`initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`) exposing 8 live Supabase tools and 4 `tsl://` resources |
| `/.well-known/ucp.json` | `api/ucp.ts?mode=discovery` | `application/json` | Universal Commerce Protocol (UCP) merchant discovery manifest |
| `/api/ucp/catalog` | `api/ucp.ts?mode=catalog` | `application/json` | Live UCP catalog of open events, pricing/group tiers, Academy courses, advisory services, and active checkout methods |
| `/*` (`Accept: text/markdown` or crawler UA) | `api/render.ts` | `text/markdown` or `text/html` | Edge AEO/GEO renderer returning live Markdown or lightweight semantic HTML with Schema.org JSON-LD (`Organization`, `EducationalOrganization`, `Service`, `Course`, `Event`, `Article`, `JobPosting`) |
| Browser `navigator.modelContext` | `src/lib/webmcp.ts` | WebMCP | Feature-detected browser tool registry (`search_tsl_catalog`, `filter_academy_programs`, `open_event_registration`, `verify_certificate_code`, `request_consultation`) |

---

## 7. Modular Payment, Email & SMS Configuration

Provider credentials are stored in `public.payment_providers` and `public.notification_providers` with `secret_config` blocked at the PostgreSQL column level from `anon` and `authenticated` roles. Configuration updates, live credential tests, checkout initialization, and message dispatch execute exclusively through server-side API endpoints (`/api/payments`, `/api/notifications`):

- **Payment Gateways (`/api/payments`)**: Paystack Ghana (default configurable template supporting MTN MoMo, Telecel Cash, AT Money, cards), Hubtel Online Checkout, Flutterwave, Stripe International, and Direct Bank Transfer / Corporate Proforma Invoice. Supports `list_public_providers`, `initiate`, `verify`, plus admin-authenticated `test_provider` and `save_provider_config`.
- **Email Providers (`/api/notifications`)**: Brevo API v3 (default template), Resend API, and Custom SMTP (implicit TLS port 465 or STARTTLS port 587 with `AUTH LOGIN` for `tslsustainability.com` domain mail relays).
- **SMS Providers (`/api/notifications`)**: Arkesel SMS Ghana (default template), Hubtel SMS, mNotify, and Twilio Programmable SMS. Supports transactional registration confirmations (`send_confirmation`), admin-authenticated `test_provider` (live probe or test dispatch), opt-in-enforced bulk campaigns (`send_campaign`), and `save_provider_config`.

---

## 8. Project Documentation & Formal Deliverables

All audit evidence, technical specifications, and commercial documents reside under `docs/`:

- **Forensic Audit & Technical Requirements Document**: `docs/TSL_Website_Audit_and_Technical_Requirements_Document.md`
- **Technical & Financial Proposal (Markdown)**: `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.md`
- **Technical & Financial Proposal (Client DOCX)**: `docs/TSL_Technical_and_Financial_Proposal_SFE-TSL-2026-001.docx`
- **Modern Web Platform & Accessibility Standards**: `docs/research/modern-web-guidance-notes.md`
- **Research & Live Audit Dossiers**: `docs/research/tsl-live-site-audit.md`, `docs/research/preregistration-and-sfe-audit.md`, `docs/research/industry-and-vendor-research.md`, and `docs/research/reference-proposals-analysis.md`

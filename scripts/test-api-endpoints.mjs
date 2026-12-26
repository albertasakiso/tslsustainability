/**
 * End-to-End Live Verification Suite for TSL Sustainability Serverless API Endpoints
 *
 * Compiles api/*.ts on the fly with Vite's bundled `esbuild` (zero extra deps),
 * loads `.env.local`, and invokes every Vercel handler directly against live Supabase,
 * Paystack Sandbox API, and Brevo SMTP Relay STARTTLS.
 *
 * Usage: node scripts/test-api-endpoints.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { build } from 'esbuild';
import { PDFDocument } from 'pdf-lib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function createMockReq({ method = 'GET', query = {}, headers = {}, body = undefined } = {}) {
  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }
  return {
    method,
    query,
    headers: normalizedHeaders,
    body,
    cookies: {},
    url: '/',
    socket: { remoteAddress: '127.0.0.1' },
  };
}

function createMockRes() {
  const headers = {};
  const state = {
    statusCode: 200,
    headers,
    body: undefined,
    ended: false,
  };

  const res = {
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
      return res;
    },
    getHeader(name) {
      return headers[name.toLowerCase()];
    },
    status(code) {
      state.statusCode = code;
      return res;
    },
    json(payload) {
      state.body = payload;
      state.ended = true;
      return res;
    },
    send(payload) {
      state.body = payload;
      state.ended = true;
      return res;
    },
    end(payload) {
      if (payload !== undefined) state.body = payload;
      state.ended = true;
      return res;
    },
  };

  return { res, state };
}

async function invokeHandler(handler, reqOptions) {
  const req = createMockReq(reqOptions);
  const { res, state } = createMockRes();
  await handler(req, res);
  return state;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  loadEnvFile(path.join(ROOT_DIR, '.env.local'));

  const cacheRoot = path.join(ROOT_DIR, 'node_modules', '.cache');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'tsl-api-test-'));

  const endpoints = [
    'robots',
    'sitemap',
    'llms',
    'mcp',
    'ucp',
    'render',
    'calendar',
    'payments',
    'notifications',
    'admin-users',
    'consent',
    'captcha',
    'public-submit',
    'unsubscribe',
    'invoices',
    'backup-restore',
    'telemetry',
    'monitoring',
    'venue-checkin',
    'health',
    'finance',
    'my-pass',
    'newsletters',
    'qr-links',
    'cron-jobs',
  ];

  const results = [];
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();

  const cleanupIds = {
    disposableUserId: null,
    consentId: null,
    a11yFeedbackId: null,
    publicInquiryId: null,
    publicInquiryRetryId: null,
    rateLimitIpHash: null,
    backupId: null,
    telemetrySessionId: null,
    telemetryVitalPath: null,
  };

  try {
    await build({
      entryPoints: endpoints.map((name) => path.join(ROOT_DIR, 'api', `${name}.ts`)),
      outdir: tmpDir,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      packages: 'external',
      outExtension: { '.js': '.mjs' },
      sourcemap: false,
      logLevel: 'silent',
    });

    const handlers = {};
    for (const name of endpoints) {
      const modUrl = pathToFileURL(path.join(tmpDir, `${name}.mjs`)).href;
      const mod = await import(modUrl);
      handlers[name] = mod.default;
    }

    async function runCheck(label, fn) {
      const started = Date.now();
      try {
        const detail = await fn();
        const ms = Date.now() - started;
        results.push({ label, ok: true, ms, detail: detail || 'ok' });
        console.log(`PASS  ${label} (${ms}ms) — ${detail || 'ok'}`);
      } catch (err) {
        const ms = Date.now() - started;
        const msg = err instanceof Error ? err.message : String(err);
        results.push({ label, ok: false, ms, detail: msg });
        console.error(`FAIL  ${label} (${ms}ms) — ${msg}`);
      }
    }

    async function findOpenFutureEvent(adminClient) {
      const nowIso = new Date().toISOString();
      const { data: candidates, error } = await adminClient
        .from('events')
        .select('id, slug, title, status, start_date, registration_deadline, online_payment_enabled, require_payment, registered_count')
        .in('status', ['registration_open', 'published'])
        .order('start_date', { ascending: true });
      assert(!error && Array.isArray(candidates) && candidates.length > 0, `No active events found: ${error?.message || 'empty'}`);
      const openFuture = candidates.find((e) => {
        if (e.registration_deadline) return e.registration_deadline > nowIso;
        return e.start_date > nowIso;
      });
      assert(
        Boolean(openFuture?.id),
        `No active open future event found after ${nowIso}; candidates=${candidates.map((c) => `${c.slug}@${c.registration_deadline || c.start_date}`).join(', ')}`
      );
      return openFuture;
    }

    // 0. Dynamic Robots.txt
    await runCheck('GET /api/robots (dynamic admin-driven robots.txt)', async () => {
      const r = await invokeHandler(handlers.robots, { method: 'GET' });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/plain'), 'Expected text/plain');
      const txt = String(r.body ?? '');
      assert(
        txt.includes('Disallow: /admin/') &&
          txt.includes('Disallow: /api/admin-*') &&
          txt.includes('Disallow: /unsubscribe') &&
          txt.includes('Disallow: /api/unsubscribe') &&
          txt.includes('Disallow: /api/consent') &&
          txt.includes('Sitemap:') &&
          txt.includes('/llms.txt'),
        'Missing required directives in dynamic robots.txt'
      );
      return `${txt.length} chars dynamic robots.txt`;
    });

    // 1. Sitemap XML
    await runCheck('GET /api/sitemap', async () => {
      const r = await invokeHandler(handlers.sitemap, { method: 'GET' });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('application/xml'), 'Expected application/xml');
      const xml = String(r.body ?? '');
      assert(xml.includes('<urlset') && xml.includes('tslsustainability.com'), 'Missing XML urlset/domain');
      const urlCount = (xml.match(/<url>/g) || []).length;
      return `${urlCount} URLs indexed`;
    });

    // 2. LLMs Summary & Full
    let summaryLen = 0;
    await runCheck('GET /api/llms?mode=summary', async () => {
      const r = await invokeHandler(handlers.llms, { method: 'GET', query: { mode: 'summary' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/markdown'), 'Expected text/markdown');
      const md = String(r.body ?? '');
      assert(
        md.includes('# ') &&
          md.includes('/api/mcp') &&
          md.includes('## Leadership & Staff Directory') &&
          md.includes('Dr. Ing. Shelter Lotsu'),
        'Missing heading, MCP link, or dynamic Leadership & Staff Directory'
      );
      summaryLen = md.length;
      return `${summaryLen} chars Markdown (incl. Staff Directory)`;
    });

    await runCheck('GET /api/llms?mode=full', async () => {
      const r = await invokeHandler(handlers.llms, { method: 'GET', query: { mode: 'full' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/markdown'), 'Expected text/markdown');
      const md = String(r.body ?? '');
      assert(md.length >= summaryLen, 'Full mode shorter than summary');
      return `${md.length} chars full Markdown`;
    });

    // 3. MCP Manifests & Streamable HTTP JSON-RPC
    await runCheck('GET /api/mcp?manifest=mcp', async () => {
      const r = await invokeHandler(handlers.mcp, { method: 'GET', query: { manifest: 'mcp' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(r.body?.transport === 'streamable-http', 'Missing streamable-http transport');
      assert(Array.isArray(r.body?.tools) && r.body.tools.length === 9, 'Expected 9 MCP tools');
      return `${r.body.tools.length} tools declared`;
    });

    await runCheck('GET /api/mcp?manifest=agent', async () => {
      const r = await invokeHandler(handlers.mcp, { method: 'GET', query: { manifest: 'agent' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(Boolean(r.body?.capabilities?.mcp?.endpoint), 'Missing capabilities.mcp.endpoint');
      return `Agent Card (${r.body.skills?.length ?? 0} skills)`;
    });

    await runCheck('POST /api/mcp (initialize)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', clientInfo: { name: 'verify-cli', version: '1.0' } },
        },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(Boolean(r.headers['mcp-session-id']), 'Missing Mcp-Session-Id header');
      assert(r.body?.result?.serverInfo?.name === 'tsl-sustainability-mcp', 'Unexpected serverInfo.name');
      return `session=${String(r.headers['mcp-session-id']).slice(0, 8)}...`;
    });

    await runCheck('POST /api/mcp (tools/list)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const tools = r.body?.result?.tools;
      assert(Array.isArray(tools) && tools.length === 9, 'Expected 9 tools in tools/list');
      return tools.map((t) => t.name).join(', ');
    });

    await runCheck('POST /api/mcp (tools/call: list_leadership_and_staff)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 22,
          method: 'tools/call',
          params: { name: 'list_leadership_and_staff', arguments: {} },
        },
      });
      assert(r.statusCode === 200 && r.body?.result?.isError === false, 'list_leadership_and_staff failed');
      const sc = r.body.result.structuredContent;
      assert(sc?.count >= 4, `Expected >=4 leadership/staff profiles, got ${sc?.count}`);
      assert(!JSON.stringify(sc).includes('admin@tslsustainability.com'), 'Must not leak private admin auth email');
      return `${sc.count} public leadership/staff profiles`;
    });

    await runCheck('POST /api/mcp (tools/call: list_services)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'list_services', arguments: {} },
        },
      });
      assert(r.statusCode === 200 && r.body?.result?.isError === false, 'list_services failed');
      return `${r.body.result.structuredContent?.count ?? 0} published services`;
    });

    await runCheck('POST /api/mcp (tools/call: list_events)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'list_events', arguments: {} },
        },
      });
      assert(r.statusCode === 200 && r.body?.result?.isError === false, 'list_events failed');
      return `${r.body.result.structuredContent?.count ?? 0} published events`;
    });

    await runCheck('POST /api/mcp (tools/call: search_tsl_content "IFRS")', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: { name: 'search_tsl_content', arguments: { query: 'IFRS', max_results: 5 } },
        },
      });
      assert(r.statusCode === 200 && r.body?.result?.isError === false, 'search_tsl_content failed');
      return `${r.body.result.structuredContent?.count ?? 0} hybrid search hit(s)`;
    });

    await runCheck('POST /api/mcp (tools/call: verify_certificate)', async () => {
      const r = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'verify_certificate',
            arguments: { certificate_code: 'TSL-CERT-2026-IFRS-0001' },
          },
        },
      });
      assert(r.statusCode === 200 && r.body?.result?.isError === false, 'verify_certificate failed');
      const verified = Boolean(r.body.result.structuredContent?.verified);
      return `verified=${verified}`;
    });

    await runCheck('POST /api/mcp (batch > 10 -> 400, >1MB JSON without Content-Length -> 413, invalid UUID -> tool error)', async () => {
      const bigBatch = Array.from({ length: 11 }, (_, i) => ({
        jsonrpc: '2.0',
        id: i + 1,
        method: 'tools/list',
      }));
      const rBatch = await invokeHandler(handlers.mcp, { method: 'POST', body: bigBatch });
      assert(rBatch.statusCode === 400, `Expected 400 for batch>10, got ${rBatch.statusCode}`);

      const rLarge = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 99,
          method: 'tools/call',
          params: { name: 'search_tsl_content', arguments: { query: 'x'.repeat(1_050_000) } },
        },
      });
      assert(rLarge.statusCode === 413, `Expected 413 for >1MB object body, got ${rLarge.statusCode}`);

      const rUuid = await invokeHandler(handlers.mcp, {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: 100,
          method: 'tools/call',
          params: { name: 'get_event_details', arguments: { event_id: 'not-a-uuid' } },
        },
      });
      assert(
        rUuid.statusCode === 200 && rUuid.body?.result?.isError === true,
        `Expected MCP tool error for invalid UUID, got ${JSON.stringify(rUuid.body)}`
      );
      return 'batch cap (400), serialized-body 1MB cap (413), UUID validation verified';
    });

    // 4. UCP Discovery & Catalog
    await runCheck('GET /api/ucp?mode=discovery', async () => {
      const r = await invokeHandler(handlers.ucp, { method: 'GET', query: { mode: 'discovery' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(Boolean(r.body?.ucp_version) && Array.isArray(r.body?.capabilities?.checkout_providers), 'Invalid UCP discovery');
      return `${r.body.capabilities.checkout_providers.length} active checkout provider(s)`;
    });

    await runCheck('GET /api/ucp?mode=catalog', async () => {
      const r = await invokeHandler(handlers.ucp, { method: 'GET', query: { mode: 'catalog' } });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const c = r.body?.counts;
      assert(c && typeof c.events === 'number', 'Invalid UCP catalog counts');
      return `events=${c.events}, programs=${c.academy_programs}, services=${c.services}`;
    });

    // 5. Edge Bot HTML & Accept: text/markdown Renderer
    await runCheck('GET /api/render?path=/ (Bot HTML + JSON-LD)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/' },
        headers: { 'user-agent': 'OAI-SearchBot/1.0', accept: 'text/html' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/html'), 'Expected text/html');
      const html = String(r.body ?? '');
      assert(html.includes('application/ld+json') && html.includes('<main>'), 'Missing JSON-LD or <main>');
      return `${html.length} bytes HTML + JSON-LD`;
    });

    await runCheck('GET /api/render?path=/ (Accept: text/markdown)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/' },
        headers: { accept: 'text/markdown, text/html;q=0.8' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/markdown'), 'Expected text/markdown');
      const md = String(r.body ?? '');
      assert(md.startsWith('# '), 'Expected Markdown H1');
      return `${md.length} chars Markdown`;
    });

    // 5b. Social Crawler Dynamic OpenGraph Image Resolution & Supabase Storage WebP Checks
    await runCheck('GET /api/render (WhatsApp crawler on article -> entity Storage WebP OG image)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: art } = await adminClient
        .from('news_articles')
        .select('slug, cover_image_url')
        .eq('is_published', true)
        .not('cover_image_url', 'is', null)
        .limit(1)
        .maybeSingle();
      assert(art?.slug && art?.cover_image_url, 'Expected at least 1 published article with cover_image_url');
      assert(
        art.cover_image_url.includes('/storage/v1/object/public/tsl-media/') &&
          art.cover_image_url.endsWith('.webp'),
        `Expected Storage WebP cover_image_url, got: ${art.cover_image_url}`
      );

      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: `/insights/${art.slug}` },
        headers: { 'user-agent': 'WhatsApp/2.23.20.76', accept: 'text/html' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const html = String(r.body ?? '');
      assert(html.includes(`property="og:image" content="${art.cover_image_url}"`), 'Missing article og:image');
      assert(html.includes(`property="og:image:secure_url" content="${art.cover_image_url}"`), 'Missing og:image:secure_url');
      assert(html.includes('property="og:image:width" content="1200"'), 'Missing og:image:width=1200');
      assert(html.includes('property="og:image:height" content="630"'), 'Missing og:image:height=630');
      assert(html.includes('property="og:image:alt"'), 'Missing og:image:alt');
      assert(html.includes('name="twitter:card" content="summary_large_image"'), 'Missing summary_large_image');
      assert(html.includes(`name="twitter:image" content="${art.cover_image_url}"`), 'Missing twitter:image');
      assert(html.includes(`"image":"${art.cover_image_url}"`), 'Missing JSON-LD image');
      assert(!/tslsustainability\.com\/(?:assets\/images|images|uploads)\//i.test(html), 'Legacy external image URL leaked in HTML');
      return `/insights/${art.slug} -> ${art.cover_image_url.split('/tsl-media/')[1]}`;
    });

    await runCheck('GET /api/render (Facebook crawler on event -> event Storage WebP banner)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/events/ifrs-s1-s2-preparers-workshop-dec-2026' },
        headers: { 'user-agent': 'facebookexternalhit/1.1', accept: 'text/html' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const html = String(r.body ?? '');
      const expectedSuffix = '/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp';
      assert(html.includes(expectedSuffix), `Expected event banner ${expectedSuffix} in OG tags`);
      assert(html.includes('property="og:image:secure_url"') && html.includes('name="twitter:image"'), 'Missing secure_url/twitter:image');
      return 'events/ifrs-s1-s2-preparers-banner.webp emitted';
    });

    await runCheck('GET /api/render (LinkedInBot on /verify -> brand/tsl-og-default.webp fallback)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/verify' },
        headers: { 'user-agent': 'LinkedInBot/1.0', accept: 'text/html' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const html = String(r.body ?? '');
      const expectedFallback = `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-og-default.webp`;
      assert(html.includes(`property="og:image" content="${expectedFallback}"`), `Expected fallback ${expectedFallback}`);
      assert(html.includes(`name="twitter:image" content="${expectedFallback}"`), 'Expected twitter:image fallback');
      assert(html.includes(`"image":"${expectedFallback}"`), 'Expected JSON-LD image fallback');
      return 'fallback -> brand/tsl-og-default.webp';
    });

    await runCheck('GET /api/render?path=/about (Person JSON-LD & Leadership Directory)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/about' },
        headers: { 'user-agent': 'LinkedInBot/1.0', accept: 'text/html' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      const html = String(r.body ?? '');
      assert(html.includes('"@type":"Person"') && html.includes('Dr. Ing. Shelter Lotsu'), 'Missing Person JSON-LD on /about');
      return 'Person JSON-LD + Leadership Directory verified';
    });

    await runCheck('GET /api/render?path=/events/nonexistent-qa-slug (unknown detail slug -> 404)', async () => {
      const r = await invokeHandler(handlers.render, {
        method: 'GET',
        query: { path: '/events/nonexistent-qa-slug' },
        headers: { 'user-agent': 'Googlebot/2.1', accept: 'text/html' },
      });
      assert(r.statusCode === 404, `Expected 404 for unknown event slug, got ${r.statusCode}`);
      return 'HTTP 404 emitted cleanly for nonexistent detail slug';
    });

    await runCheck('Supabase Storage public WebP assets (brand + 6 editorial Accra ESG) respond HTTP 200 image/webp', async () => {
      const urls = [
        `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-og-default.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-logo.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/services/scope-1-2-ghg-industrial.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/services/issa-5000-assurance-boardroom.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/services/green-finance-accra.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/services/supply-chain-esg-assessment.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/events/ifrs-virtual-executive-clinic.webp`,
        `${supabaseUrl}/storage/v1/object/public/tsl-media/news/icag-ifrs-roadmap-briefing.webp`,
      ];
      for (const u of urls) {
        const resp = await fetch(u, { method: 'HEAD' });
        const ct = resp.headers.get('content-type') || '';
        assert(resp.status === 200 && ct.toLowerCase().includes('image/webp'), `Expected 200 image/webp for ${u}, got ${resp.status} (${ct})`);
      }
      return `${urls.length}/${urls.length} WebP assets verified (HTTP 200 image/webp)`;
    });

    // 5c. Public Form Anti-Abuse Pipeline (/api/captcha & /api/public-submit)
    const qaIp = '198.51.100.77';
    let issuedChallengeId = '';
    await runCheck('GET /api/captcha (issues cryptographic SVG arithmetic challenge)', async () => {
      const r = await invokeHandler(handlers.captcha, {
        method: 'GET',
        headers: { 'x-forwarded-for': qaIp },
      });
      assert(r.statusCode === 200 && r.body?.ok === true, `Captcha endpoint failed: ${JSON.stringify(r.body)}`);
      assert(r.body.mode === 'svg_math' || r.body.mode === 'turnstile', `Unexpected mode: ${r.body.mode}`);
      if (r.body.mode === 'svg_math') {
        assert(Boolean(r.body.challenge_id) && String(r.body.svg_data_uri).startsWith('data:image/svg+xml;base64,'), 'Invalid SVG challenge payload');
        issuedChallengeId = r.body.challenge_id;
      }
      return `mode=${r.body.mode}, min_fill_ms=${r.body.min_fill_ms}`;
    });

    await runCheck('POST /api/public-submit (honeypot populated -> 400 honeypot_triggered)', async () => {
      const r = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'Spam Bot',
          email: 'bot@example.com',
          message: 'Automated spam test',
          honeypot: 'https://spam.example',
          started_at: Date.now() - 10_000,
        },
      });
      assert(r.statusCode === 400 && r.body?.code === 'honeypot_triggered', `Expected honeypot_triggered, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
      return 'honeypot_triggered enforced';
    });

    await runCheck('POST /api/public-submit (timing too fast -> 400 timing_too_fast)', async () => {
      const r = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'Fast Bot',
          email: 'fast@example.com',
          message: 'Too fast submission',
          honeypot: '',
          started_at: Date.now(),
        },
      });
      assert(r.statusCode === 400 && r.body?.code === 'timing_too_fast', `Expected timing_too_fast, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
      return 'timing_too_fast enforced';
    });

    await runCheck('POST /api/public-submit (wrong CAPTCHA answer -> 400 captcha_failed)', async () => {
      const r = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'Wrong Captcha',
          email: 'wrong@example.com',
          message: 'Testing wrong captcha answer',
          honeypot: '',
          started_at: Date.now() - 10_000,
          challenge_id: issuedChallengeId || 'invalid-token',
          challenge_answer: '9999',
        },
      });
      assert(r.statusCode === 400 && r.body?.code === 'captcha_failed', `Expected captcha_failed, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
      return 'captcha_failed enforced';
    });

    const hmacSecret = process.env.ANTI_ABUSE_HMAC_SECRET || secretKey;
    const hmac = (scope, val) =>
      crypto.createHmac('sha256', hmacSecret).update(`${scope}:${val}`).digest('hex');
    cleanupIds.rateLimitIpHash = hmac('ip', qaIp);

    async function mintQaChallenge(answerStr = '42') {
      const token = `qa-${crypto.randomBytes(12).toString('base64url')}`;
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await adminClient.from('captcha_challenges').insert({
        token_hash: hmac('captcha_token', token),
        answer_hash: hmac('captcha_answer', answerStr),
        ip_hash: cleanupIds.rateLimitIpHash,
        expires_at: new Date(Date.now() + 300_000).toISOString(),
      });
      assert(!error, `Failed seeding QA challenge: ${error?.message}`);
      return { token, answer: answerStr };
    }

    await runCheck('POST /api/public-submit (valid single-use CAPTCHA -> 201 & replay blocked -> 400)', async () => {
      const ch = await mintQaChallenge('42');
      const r1 = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'QA Verified Submitter',
          email: 'qa-contact@tslsustainability.com',
          subject: 'QA Anti-Abuse Test',
          message: 'Automated verification of hardened public submission endpoint.',
          guard: {
            honeypot: '',
            started_at: Date.now() - 10_000,
            captcha_mode: 'svg_math',
            challenge_id: ch.token,
            challenge_answer: ch.answer,
          },
        },
      });
      assert(
        r1.statusCode === 201 && r1.body?.ok === true && r1.body?.automated_external_email_sent === false,
        `Valid submit failed: ${r1.statusCode} ${JSON.stringify(r1.body)}`
      );
      cleanupIds.publicInquiryId = r1.body.id;

      const r2 = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'Replay Attacker',
          email: 'replay@example.com',
          message: 'Attempting single-use challenge replay.',
          guard: {
            honeypot: '',
            started_at: Date.now() - 10_000,
            captcha_mode: 'svg_math',
            challenge_id: ch.token,
            challenge_answer: ch.answer,
          },
        },
      });
      assert(r2.statusCode === 400 && r2.body?.code === 'captcha_failed', `Replay should be blocked, got ${r2.statusCode}: ${JSON.stringify(r2.body)}`);
      return `id=${String(r1.body.id).slice(0, 8)}..., automated_external_email_sent=false, replay blocked`;
    });

    await runCheck('POST /api/public-submit (validation error preserves single-use CAPTCHA for immediate valid retry)', async () => {
      const ch = await mintQaChallenge('58');
      const rBad = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'QA Retry User',
          email: 'qa-contact@tslsustainability.com',
          message: 'no',
          guard: {
            honeypot: '',
            started_at: Date.now() - 10_000,
            captcha_mode: 'svg_math',
            challenge_id: ch.token,
            challenge_answer: ch.answer,
          },
        },
      });
      assert(
        rBad.statusCode === 400 && rBad.body?.code === 'validation_failed',
        `Expected 400 validation_failed, got ${rBad.statusCode}: ${JSON.stringify(rBad.body)}`
      );

      const rGood = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          form_type: 'contact_inquiry',
          full_name: 'QA Retry User',
          email: 'qa-contact@tslsustainability.com',
          subject: 'QA Retry After Validation Error',
          message: 'Valid inquiry immediately reusing unconsumed CAPTCHA token.',
          guard: {
            honeypot: '',
            started_at: Date.now() - 10_000,
            captcha_mode: 'svg_math',
            challenge_id: ch.token,
            challenge_answer: ch.answer,
          },
        },
      });
      assert(
        rGood.statusCode === 201 && rGood.body?.ok === true,
        `Valid retry with same CAPTCHA should succeed, got ${rGood.statusCode}: ${JSON.stringify(rGood.body)}`
      );
      cleanupIds.publicInquiryRetryId = rGood.body.id;
      return 'validation_failed (400) did not burn CAPTCHA; immediate retry succeeded (201)';
    });

    await runCheck('POST /api/public-submit (oversized >1MB payload -> 413)', async () => {
      const r = await invokeHandler(handlers['public-submit'], {
        method: 'POST',
        headers: { 'content-length': String(1_200_000), 'x-forwarded-for': qaIp },
        body: { form_type: 'contact_inquiry' },
      });
      assert(r.statusCode === 413, `Expected 413, got ${r.statusCode}`);
      return '1 MB payload cap enforced (HTTP 413)';
    });

    // 5d. One-Click Email & SMS Opt-Out API (/api/unsubscribe)
    await runCheck('GET & POST /api/unsubscribe (RFC 8058 + wildcard rejection + 90d expiry + Ghana phone normalization)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const qaOptEmail = `qa-optout-${Date.now()}@example.com`;
      const { data: qaContact, error: cErr } = await adminClient
        .from('contacts')
        .insert({
          full_name: 'QA OptOut Contact',
          email: qaOptEmail,
          phone: '+233 24 000 9988',
          source: 'newsletter',
          email_opt_in: true,
          sms_opt_in: true,
        })
        .select('id')
        .single();
      assert(!cErr && qaContact?.id, `Failed creating QA contact: ${cErr?.message}`);

      try {
        const unsubSecret = process.env.UNSUBSCRIBE_HMAC_SECRET || secretKey;
        const signToken = (payloadObj) => {
          const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
          const sig = crypto
            .createHmac('sha256', unsubSecret)
            .update(`unsub:v1:${payloadB64}`)
            .digest('base64url');
          return `${payloadB64}.${sig}`;
        };

        const signedToken = signToken({
          email: qaOptEmail,
          phone: '+233240009988',
          contactId: qaContact.id,
          iat: Math.floor(Date.now() / 1000),
        });

        // 0a. C1: Wildcard LIKE injection payload `%@%.%` MUST be rejected with HTTP 400
        const rWildcard = await invokeHandler(handlers.unsubscribe, {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: { identifier: '%@%.%', channel: 'all', action: 'opt_out' },
        });
        assert(
          rWildcard.statusCode === 400,
          `SECURITY FAILURE: wildcard %@%.% must return 400, got ${rWildcard.statusCode}: ${JSON.stringify(rWildcard.body)}`
        );

        // 0b. H7: Token older than 90 days MUST be rejected with HTTP 400
        const expiredToken = signToken({
          email: qaOptEmail,
          contactId: qaContact.id,
          iat: Math.floor(Date.now() / 1000) - 91 * 86400,
        });
        const rExpired = await invokeHandler(handlers.unsubscribe, {
          method: 'GET',
          query: { token: expiredToken },
        });
        assert(
          rExpired.statusCode === 400,
          `Expired (>90d) unsubscribe token must return 400, got ${rExpired.statusCode}`
        );

        // 0c. H7: Phone-only signed token works on GET /api/unsubscribe?token=
        const phoneOnlyToken = signToken({
          phone: '+2330240009988',
          iat: Math.floor(Date.now() / 1000),
        });
        const rPhoneGet = await invokeHandler(handlers.unsubscribe, {
          method: 'GET',
          query: { token: phoneOnlyToken },
        });
        assert(
          rPhoneGet.statusCode === 200 && rPhoneGet.body?.ok === true && rPhoneGet.body?.sms_opt_in === true,
          `Phone-only token lookup failed: ${JSON.stringify(rPhoneGet.body)}`
        );

        // 1. GET with signed token returns masked details
        const rGet = await invokeHandler(handlers.unsubscribe, {
          method: 'GET',
          query: { token: signedToken },
        });
        assert(
          rGet.statusCode === 200 && rGet.body?.ok === true && rGet.body?.masked_email?.includes('***@example.com') && rGet.body?.email_opt_in === true,
          `GET /api/unsubscribe failed: ${JSON.stringify(rGet.body)}`
        );

        // 2. POST RFC 8058 List-Unsubscribe=One-Click immediately opts out email with zero login
        const rOneClick = await invokeHandler(handlers.unsubscribe, {
          method: 'POST',
          query: { token: signedToken },
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: 'List-Unsubscribe=One-Click',
        });
        assert(
          rOneClick.statusCode === 200 &&
            rOneClick.body?.ok === true &&
            rOneClick.body?.source === 'one_click_header' &&
            rOneClick.body?.email_opt_in === false,
          `RFC 8058 one-click failed: ${JSON.stringify(rOneClick.body)}`
        );

        // 3. Direct self-service opt-out for SMS using local Ghana format `0240009988` against stored `+233 24 000 9988`
        const ch = await mintQaChallenge('31');
        const rSelf = await invokeHandler(handlers.unsubscribe, {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            identifier: '0240009988',
            channel: 'sms',
            action: 'opt_out',
            guard: {
              honeypot: '',
              started_at: Date.now() - 10_000,
              captcha_mode: 'svg_math',
              challenge_id: ch.token,
              challenge_answer: ch.answer,
            },
          },
        });
        assert(rSelf.statusCode === 200 && rSelf.body?.ok === true && rSelf.body?.source === 'self_service_form', `Self-service opt-out failed: ${JSON.stringify(rSelf.body)}`);

        const { data: afterContact } = await adminClient
          .from('contacts')
          .select('email_opt_in, sms_opt_in')
          .eq('id', qaContact.id)
          .single();
        assert(afterContact?.email_opt_in === false && afterContact?.sms_opt_in === false, 'Expected both email_opt_in and sms_opt_in to be false');

        const { count: logCount } = await adminClient
          .from('opt_out_logs')
          .select('id', { count: 'exact', head: true })
          .eq('contact_id', qaContact.id);
        assert((logCount ?? 0) >= 2, `Expected >=2 opt_out_logs rows, got ${logCount}`);
        return 'wildcard blocked (400), >90d expired (400), phone-only GET, RFC 8058 + Ghana 024->+233 spaced match verified';
      } finally {
        try { await adminClient.from('opt_out_logs').delete().eq('contact_id', qaContact.id); } catch {}
        try { await adminClient.from('contacts').delete().eq('id', qaContact.id); } catch {}
      }
    });

    // 6. RFC 5545 Calendar Feed & Single Event Download
    await runCheck('GET /api/calendar (live subscribable .ics feed)', async () => {
      const r = await invokeHandler(handlers.calendar, { method: 'GET' });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/calendar'), 'Expected text/calendar');
      const ics = String(r.body ?? '');
      assert(ics.includes('BEGIN:VCALENDAR') && ics.includes('METHOD:PUBLISH'), 'Missing VCALENDAR header');
      assert(ics.includes('X-WR-TIMEZONE:Africa/Accra'), 'Missing Africa/Accra timezone');
      const vevents = (ics.match(/BEGIN:VEVENT/g) || []).length;
      assert(vevents >= 1, 'Expected at least 1 VEVENT');
      return `${vevents} VEVENT(s), ${ics.length} bytes RFC 5545`;
    });

    await runCheck('GET /api/calendar?slug=ifrs-s1-s2-preparers-workshop-dec-2026', async () => {
      const r = await invokeHandler(handlers.calendar, {
        method: 'GET',
        query: { slug: 'ifrs-s1-s2-preparers-workshop-dec-2026' },
      });
      assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}`);
      assert(String(r.headers['content-type']).includes('text/calendar'), 'Expected text/calendar');
      assert(String(r.headers['content-disposition']).includes('.ics'), 'Expected attachment filename');
      const ics = String(r.body ?? '');
      assert(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT') && ics.includes('BEGIN:VALARM'), 'Missing VEVENT/VALARM');
      return `${ics.length} bytes single-event .ics`;
    });

    // 7. Public Providers & Unauthenticated RBAC Gates
    await runCheck('GET /api/payments?action=list_public_providers', async () => {
      const r = await invokeHandler(handlers.payments, {
        method: 'GET',
        query: { action: 'list_public_providers' },
      });
      assert(r.statusCode === 200 && r.body?.ok === true, 'list_public_providers failed');
      const serialized = JSON.stringify(r.body);
      assert(!serialized.includes('secret_config'), 'SECURITY FAILURE: secret_config leaked!');
      assert(!serialized.includes('sb_secret_') && !serialized.includes('sk_test_'), 'SECURITY FAILURE: secret key leaked!');
      return `${r.body.providers.length} active provider(s), 0 secret leaks`;
    });

    await runCheck('POST /api/payments (unauthenticated test_provider -> 401)', async () => {
      const r = await invokeHandler(handlers.payments, {
        method: 'POST',
        body: { action: 'test_provider', provider_key: 'paystack' },
      });
      assert(r.statusCode === 401, `Expected 401, got ${r.statusCode}`);
      return 'Admin JWT gate enforced (HTTP 401)';
    });

    await runCheck('POST /api/notifications (unauthenticated test_provider -> 401)', async () => {
      const r = await invokeHandler(handlers.notifications, {
        method: 'POST',
        body: { action: 'test_provider', provider_key: 'brevo' },
      });
      assert(r.statusCode === 401, `Expected 401, got ${r.statusCode}`);
      return 'Admin JWT gate enforced (HTTP 401)';
    });

    await runCheck('POST /api/admin-users (unauthenticated -> 401)', async () => {
      const r = await invokeHandler(handlers['admin-users'], {
        method: 'POST',
        body: { action: 'list' },
      });
      assert(r.statusCode === 401, `Expected 401, got ${r.statusCode}`);
      return 'Permission JWT gate enforced (HTTP 401)';
    });

    await runCheck('GET /api/backup-restore, /api/monitoring & POST /api/invoices (unauthenticated -> 401)', async () => {
      const [rBak, rMon, rInv] = await Promise.all([
        invokeHandler(handlers['backup-restore'], { method: 'GET' }),
        invokeHandler(handlers.monitoring, { method: 'GET', query: { range: '30d' } }),
        invokeHandler(handlers.invoices, { method: 'POST', body: { action: 'list' } }),
      ]);
      assert(
        rBak.statusCode === 401 && rMon.statusCode === 401 && rInv.statusCode === 401,
        `Expected 401/401/401, got ${rBak.statusCode}/${rMon.statusCode}/${rInv.statusCode}`
      );
      return 'All 3 new admin endpoints enforce JWT auth (HTTP 401)';
    });

    // 8. Sign in as Super Admin to verify Live Paystack Sandbox, Live Brevo SMTP Relay, and Admin Users CRUD
    let adminJwt = '';
    let adminUserId = '';
    await runCheck('Supabase Auth sign-in (admin@tslsustainability.com)', async () => {
      const anonClient = createClient(supabaseUrl, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const adminEmail =
        process.env.TEST_ADMIN_EMAIL ||
        process.env.TSL_ADMIN_EMAIL ||
        process.env.TSL_BOOTSTRAP_ADMIN_EMAIL ||
        'admin@tslsustainability.com';
      const adminPassword =
        process.env.TEST_ADMIN_PASSWORD ||
        process.env.TSL_ADMIN_PASSWORD ||
        process.env.TSL_BOOTSTRAP_ADMIN_PASSWORD ||
        '';
      assert(
        Boolean(adminPassword),
        'Missing TSL_ADMIN_PASSWORD (or TEST_ADMIN_PASSWORD) in .env.local / environment'
      );
      const { data, error } = await anonClient.auth.signInWithPassword({
        email: adminEmail,
        password: adminPassword,
      });
      assert(!error && data?.session?.access_token, `Admin sign-in failed: ${error?.message || 'no token'}`);
      adminJwt = data.session.access_token;
      adminUserId = data.user.id;
      return `JWT issued for ${data.user.email}`;
    });

    if (adminJwt) {
      const authHeaders = { authorization: `Bearer ${adminJwt}` };

      // 8a. Live Paystack Sandbox API Auth Test
      await runCheck('POST /api/payments (live Paystack sandbox test_provider)', async () => {
        const r = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'test_provider', provider_key: 'paystack' },
        });
        assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        assert(r.body?.ok === true && r.body?.status === 'passed', `Paystack test failed: ${r.body?.message}`);
        return r.body.message;
      });

      // 8b. Live Brevo SMTP Relay STARTTLS + AUTH Handshake Test (no email dispatched)
      await runCheck('POST /api/notifications (live Brevo SMTP STARTTLS handshake)', async () => {
        const r = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'test_provider', provider_key: 'brevo' },
        });
        assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        assert(r.body?.ok === true && r.body?.status === 'passed', `Brevo SMTP test failed: ${r.body?.message}`);
        return r.body.message;
      });

      // 8c. Live Custom SMTP STARTTLS + AUTH Handshake Test
      await runCheck('POST /api/notifications (live Custom SMTP STARTTLS handshake)', async () => {
        const r = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'test_provider', provider_key: 'custom_smtp' },
        });
        assert(r.statusCode === 200, `Expected 200, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        assert(r.body?.ok === true && r.body?.status === 'passed', `Custom SMTP test failed: ${r.body?.message}`);
        return r.body.message;
      });

      // 8d. Admin Users List
      await runCheck('POST /api/admin-users (list with admin JWT)', async () => {
        const r = await invokeHandler(handlers['admin-users'], {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'list', page: 1, page_size: 25, status: 'all' },
        });
        assert(r.statusCode === 200 && r.body?.ok === true, `List failed: ${JSON.stringify(r.body)}`);
        assert(Array.isArray(r.body.items) && r.body.items.length >= 1, 'Expected at least 1 admin user');
        return `${r.body.total} user(s) listed`;
      });

      // 8e. Self-Deactivation Guard
      await runCheck('POST /api/admin-users (self-deactivate guard -> 409)', async () => {
        const r = await invokeHandler(handlers['admin-users'], {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'deactivate', user_id: adminUserId, reason: 'Self test' },
        });
        assert(r.statusCode === 409, `Expected 409 Conflict, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        return r.body.message || r.body.error;
      });

      // 8f. Disposable User Lifecycle: Create -> Viewer/Admin RBAC & C2 Guard -> Update -> Deactivate -> Reactivate -> Hard Delete
      const qaEmail = `qa+${Date.now()}@tslsustainability.com`;
      let qaTempPassword = '';
      const superAdminEmail =
        process.env.TEST_ADMIN_EMAIL ||
        process.env.TSL_ADMIN_EMAIL ||
        process.env.TSL_BOOTSTRAP_ADMIN_EMAIL ||
        'admin@tslsustainability.com';

      await runCheck(`POST /api/admin-users (create ${qaEmail})`, async () => {
        const r = await invokeHandler(handlers['admin-users'], {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'create',
            email: qaEmail,
            full_name: 'QA Verification User',
            role: 'viewer',
            job_title: 'QA Analyst',
            department: 'Compliance',
            must_change_password: true,
          },
        });
        assert(r.statusCode === 201 && r.body?.ok === true, `Create failed: ${JSON.stringify(r.body)}`);
        assert(Boolean(r.body.user?.id) && Boolean(r.body.temporary_password), 'Missing user.id or temporary_password');
        cleanupIds.disposableUserId = r.body.user.id;
        qaTempPassword = r.body.temporary_password;
        return `id=${r.body.user.id.slice(0, 8)}..., role=${r.body.user.role}`;
      });

      if (cleanupIds.disposableUserId) {
        if (qaTempPassword) {
          await runCheck('POST /api/admin-users (H11 viewer users.view list=200/create=403 + C2 admin email-only super_admin reset=403)', async () => {
            const disposableClient = createClient(supabaseUrl, publishableKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
            const { data: signInData, error: signInErr } = await disposableClient.auth.signInWithPassword({
              email: qaEmail,
              password: qaTempPassword,
            });
            assert(!signInErr && signInData?.session?.access_token, `Disposable sign-in failed: ${signInErr?.message}`);
            const qaAuthHeaders = { authorization: `Bearer ${signInData.session.access_token}` };

            // Viewer has users.view -> list succeeds (200), create denied (403)
            const rViewerList = await invokeHandler(handlers['admin-users'], {
              method: 'POST',
              headers: qaAuthHeaders,
              body: { action: 'list', page: 1, page_size: 10 },
            });
            assert(rViewerList.statusCode === 200 && rViewerList.body?.ok === true, `Viewer list should succeed (200), got ${rViewerList.statusCode}: ${JSON.stringify(rViewerList.body)}`);

            const rViewerCreate = await invokeHandler(handlers['admin-users'], {
              method: 'POST',
              headers: qaAuthHeaders,
              body: { action: 'create', email: 'blocked@example.com', full_name: 'Blocked', role: 'viewer' },
            });
            assert(rViewerCreate.statusCode === 403, `Viewer create should be 403, got ${rViewerCreate.statusCode}`);

            // Promote disposable user to 'admin' and verify C2: email-only send_password_reset targeting super_admin is BLOCKED (403)
            const rProm = await invokeHandler(handlers['admin-users'], {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'update', user_id: cleanupIds.disposableUserId, role: 'admin' },
            });
            assert(rProm.statusCode === 200 && rProm.body?.user?.role === 'admin', 'Failed promoting QA user to admin');

            const rEscalateReset = await invokeHandler(handlers['admin-users'], {
              method: 'POST',
              headers: qaAuthHeaders,
              body: { action: 'send_password_reset', email: superAdminEmail },
            });
            assert(
              rEscalateReset.statusCode === 403,
              `SECURITY FAILURE (C2): admin email-only password reset on super_admin MUST return 403, got ${rEscalateReset.statusCode}: ${JSON.stringify(rEscalateReset.body)}`
            );

            const rAdminSetPerms = await invokeHandler(handlers['admin-users'], {
              method: 'POST',
              headers: qaAuthHeaders,
              body: { action: 'set_role_permissions', role: 'viewer', permissions: ['cms.view'] },
            });
            assert(rAdminSetPerms.statusCode === 403, `Non-super_admin set_role_permissions must return 403, got ${rAdminSetPerms.statusCode}`);

            const rAdminBackup = await invokeHandler(handlers['backup-restore'], {
              method: 'GET',
              headers: qaAuthHeaders,
            });
            assert(rAdminBackup.statusCode === 403, `Non-super_admin /api/backup-restore must return 403, got ${rAdminBackup.statusCode}`);

            return 'viewer list=200/create=403; admin super_admin reset=403, set_role_permissions=403 & backup-restore=403';
          });
        }
        await runCheck('POST /api/admin-users (update role & profile)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update',
              user_id: cleanupIds.disposableUserId,
              role: 'content_manager',
              department: 'Advisory',
            },
          });
          assert(r.statusCode === 200 && r.body?.user?.role === 'content_manager', `Update failed: ${JSON.stringify(r.body)}`);
          return `role -> ${r.body.user.role}`;
        });

        await runCheck('POST /api/admin-users (deactivate disposable user)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'deactivate',
              user_id: cleanupIds.disposableUserId,
              reason: 'Automated QA deactivation verification',
            },
          });
          assert(r.statusCode === 200 && r.body?.ok === true, `Deactivate failed: ${JSON.stringify(r.body)}`);
          return r.body.message;
        });

        await runCheck('POST /api/admin-users (reactivate disposable user)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'reactivate',
              user_id: cleanupIds.disposableUserId,
            },
          });
          assert(r.statusCode === 200 && r.body?.ok === true, `Reactivate failed: ${JSON.stringify(r.body)}`);
          return r.body.message;
        });

        await runCheck('POST /api/admin-users (assign_role_members -> event_coordinator)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'assign_role_members',
              role: 'event_coordinator',
              user_ids: [cleanupIds.disposableUserId],
            },
          });
          assert(r.statusCode === 200 && r.body?.ok === true && r.body?.summary?.succeeded === 1, `assign_role_members failed: ${JSON.stringify(r.body)}`);
          return r.body.results?.[0]?.message || 'Assigned to event_coordinator';
        });

        await runCheck('POST /api/admin-users (assign_role_members self-demote guard)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'assign_role_members',
              role: 'viewer',
              user_ids: [adminUserId],
            },
          });
          assert(r.statusCode === 200 && r.body?.summary?.failed === 1, `Self-demote should fail per-item: ${JSON.stringify(r.body)}`);
          return r.body.results?.[0]?.message || 'Self-demote blocked';
        });

        await runCheck('POST /api/admin-users (hard delete disposable user)', async () => {
          const r = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'delete',
              user_id: cleanupIds.disposableUserId,
              hard: true,
              confirmation_token: `DELETE:${qaEmail}`,
              reason: 'QA cleanup',
            },
          });
          assert(r.statusCode === 200 && r.body?.ok === true && r.body?.mode === 'hard', `Hard delete failed: ${JSON.stringify(r.body)}`);
          cleanupIds.disposableUserId = null;
          return r.body.message;
        });
      }

      // 8g. Interactive Role Management & Permission Matrix Endpoints (Super Admin Only)
      await runCheck('POST /api/admin-users (update_role round-trip on viewer)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: origRole, error: origErr } = await adminClient
          .from('roles')
          .select('role, display_name, description, is_staff, rank')
          .eq('role', 'viewer')
          .single();
        assert(!origErr && origRole, 'Could not load viewer role');

        const updatedDesc = `${origRole.description || 'Executive viewer'} [QA]`;
        try {
          const r1 = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update_role',
              role: 'viewer',
              display_name: origRole.display_name,
              description: updatedDesc,
              is_staff: origRole.is_staff,
              rank: origRole.rank,
            },
          });
          assert(r1.statusCode === 200 && r1.body?.ok === true && r1.body?.role?.description === updatedDesc, `update_role failed: ${JSON.stringify(r1.body)}`);
        } finally {
          // Restore exact original description
          await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update_role',
              role: 'viewer',
              display_name: origRole.display_name,
              description: origRole.description,
              is_staff: origRole.is_staff,
              rank: origRole.rank,
            },
          });
        }
        return 'viewer updated & restored cleanly';
      });

      await runCheck('POST /api/admin-users (update_role super_admin invariant guard -> 400)', async () => {
        const r = await invokeHandler(handlers['admin-users'], {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'update_role',
            role: 'super_admin',
            display_name: 'Super Administrator',
            description: 'Attempt to disable staff flag',
            is_staff: false,
            rank: 100,
          },
        });
        assert(r.statusCode === 400, `Expected 400, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        return r.body.error;
      });

      await runCheck('POST /api/admin-users (set_role_permissions super_admin lock -> 403)', async () => {
        const r = await invokeHandler(handlers['admin-users'], {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'set_role_permissions',
            role: 'super_admin',
            permissions: ['cms.view'],
          },
        });
        assert(r.statusCode === 403, `Expected 403, got ${r.statusCode}: ${JSON.stringify(r.body)}`);
        return r.body.error;
      });

      await runCheck('POST /api/admin-users (set_role_permissions round-trip on viewer)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: origRows, error: origErr } = await adminClient
          .from('role_permissions')
          .select('permission')
          .eq('role', 'viewer');
        assert(!origErr && Array.isArray(origRows), 'Could not load viewer permissions');
        const origPerms = origRows.map((x) => x.permission);
        const testPerm = 'ads.manage';
        const toggledPerms = origPerms.includes(testPerm)
          ? origPerms.filter((p) => p !== testPerm)
          : [...origPerms, testPerm];

        try {
          const r1 = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'set_role_permissions',
              role: 'viewer',
              permissions: toggledPerms,
            },
          });
          assert(r1.statusCode === 200 && r1.body?.ok === true, `set_role_permissions failed: ${JSON.stringify(r1.body)}`);
          assert(r1.body.added.length + r1.body.removed.length === 1, `Expected 1 diff change: ${JSON.stringify(r1.body)}`);
        } finally {
          // Restore exact original viewer permissions
          const rRestore = await invokeHandler(handlers['admin-users'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'set_role_permissions',
              role: 'viewer',
              permissions: origPerms,
            },
          });
          assert(rRestore.statusCode === 200 && rRestore.body?.ok === true, 'Failed restoring viewer permissions');
        }
        return `toggled ${testPerm} & restored ${origPerms.length} original viewer permissions`;
      });

      // 8h. Outbound Email Anti-Abuse Status, Master Kill Switch & Per-Event Payments
      await runCheck('POST /api/notifications (get_anti_abuse_status with admin JWT)', async () => {
        const r = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'get_anti_abuse_status' },
        });
        assert(r.statusCode === 200 && r.body?.ok === true, `get_anti_abuse_status failed: ${JSON.stringify(r.body)}`);
        assert(r.body.settings?.id === 1 && (r.body.captcha_mode === 'svg_math' || r.body.captcha_mode === 'turnstile'), 'Invalid anti-abuse status payload');
        return `mode=${r.body.captcha_mode}, outbound=${r.body.settings.outbound_email_enabled}, today=${r.body.today_outbound_email_count}/${r.body.daily_outbound_email_cap}`;
      });

      await runCheck('POST /api/notifications (Master Kill Switch blocks outbound calendar invite -> 403 & restores)', async () => {
        try {
          const rOff = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_anti_abuse_settings', outbound_email_enabled: false },
          });
          assert(rOff.statusCode === 200 && rOff.body?.settings?.outbound_email_enabled === false, 'Failed pausing outbound email');

          const rBlocked = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'send_calendar_invite',
              event_slug: 'ifrs-s1-s2-preparers-workshop-dec-2026',
              recipient_email: 'qa-blocked@example.com',
              recipient_name: 'QA Blocked',
            },
          });
          assert(
            rBlocked.statusCode === 403 && rBlocked.body?.code === 'master_switch_blocked',
            `Expected 403 master_switch_blocked, got ${rBlocked.statusCode}: ${JSON.stringify(rBlocked.body)}`
          );
          return 'master_switch_blocked enforced (HTTP 403) & restored';
        } finally {
          await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_anti_abuse_settings', outbound_email_enabled: true },
          });
        }
      });

      await runCheck('POST /api/payments (per-event online_payment_enabled=false blocks paystack & unverified email reply)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const ev = await findOpenFutureEvent(adminClient);
        assert(ev?.id, 'Expected an active open future event');

        let testRegId = null;
        try {
          await adminClient.from('events').update({ online_payment_enabled: false }).eq('id', ev.id);
          const { data: regReceipt, error: regErr } = await adminClient.rpc('create_event_registration', {
            p_event_id: ev.id,
            p_booking_type: 'individual',
            p_primary_contact_name: 'QA Invoice Delegate',
            p_primary_contact_email: 'qa-invoice@example.com',
            p_primary_contact_phone: '+233240000099',
          });
          assert(!regErr && regReceipt?.registration_id, `RPC failed: ${regErr?.message}`);
          testRegId = regReceipt.registration_id;
          assert(regReceipt.payment_provider === 'bank_transfer', `Expected bank_transfer, got ${regReceipt.payment_provider}`);

          // C3 / E2E-04: Unauthenticated send_confirmation on unpaid registration MUST return HTTP 403 for BOTH email AND sms
          const rUnverifiedEmail = await invokeHandler(handlers.notifications, {
            method: 'POST',
            body: { action: 'send_confirmation', registration_id: testRegId, channels: ['email'] },
          });
          assert(
            rUnverifiedEmail.statusCode === 403 && rUnverifiedEmail.body?.code === 'unverified_reply_blocked',
            `Expected 403 unverified_reply_blocked for email, got ${rUnverifiedEmail.statusCode}: ${JSON.stringify(rUnverifiedEmail.body)}`
          );

          const rUnverifiedSms = await invokeHandler(handlers.notifications, {
            method: 'POST',
            body: { action: 'send_confirmation', registration_id: testRegId, channels: ['sms'] },
          });
          assert(
            rUnverifiedSms.statusCode === 403 && rUnverifiedSms.body?.code === 'unverified_reply_blocked',
            `Expected 403 unverified_reply_blocked for sms, got ${rUnverifiedSms.statusCode}: ${JSON.stringify(rUnverifiedSms.body)}`
          );

          // H5: Foreign callback_url rejected with HTTP 400 invalid_callback_url (even with spoofed Host header or mismatched Netlify host)
          const rEvilCallback = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { host: 'evil-phish.example.com' },
            body: {
              action: 'initiate',
              registration_id: testRegId,
              provider_key: 'paystack',
              callback_url: 'https://evil-phish.example.com/steal',
            },
          });
          assert(
            rEvilCallback.statusCode === 400 && rEvilCallback.body?.code === 'invalid_callback_url',
            `Expected 400 invalid_callback_url for phishing domain, got ${rEvilCallback.statusCode}: ${JSON.stringify(rEvilCallback.body)}`
          );

          const rCrossNetlify = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { host: 'tslsustainability.netlify.app' },
            body: {
              action: 'initiate',
              registration_id: testRegId,
              provider_key: 'paystack',
              callback_url: 'https://attacker-site.netlify.app/steal',
            },
          });
          assert(
            rCrossNetlify.statusCode === 400 && rCrossNetlify.body?.code === 'invalid_callback_url',
            `Expected 400 invalid_callback_url for cross-tenant netlify host, got ${rCrossNetlify.statusCode}: ${JSON.stringify(rCrossNetlify.body)}`
          );

          // Matching Netlify deploy Host + https://tslsustainability.netlify.app callback_url MUST pass callback guard
          const rNetlifyCallback = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { host: 'tslsustainability.netlify.app' },
            body: {
              action: 'initiate',
              registration_id: testRegId,
              provider_key: 'paystack',
              callback_url: 'https://tslsustainability.netlify.app/events/payment-callback',
            },
          });
          assert(
            rNetlifyCallback.body?.code !== 'invalid_callback_url' &&
              rNetlifyCallback.statusCode === 400 &&
              rNetlifyCallback.body?.code === 'online_payment_disabled',
            `Expected matching Netlify callback_url to pass open-redirect guard (and hit online_payment_disabled), got ${rNetlifyCallback.statusCode}: ${JSON.stringify(rNetlifyCallback.body)}`
          );

          // C4: Invalid Paystack webhook signature rejected with HTTP 401; verify nonexistent returns ok:false, verified:false
          const rBadWebhook = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { 'x-paystack-signature': '0000deadbeef' },
            body: { event: 'charge.success', data: { reference: 'FAKE-REF' } },
          });
          assert(
            rBadWebhook.statusCode === 401,
            `Expected 401 for bad Paystack webhook signature, got ${rBadWebhook.statusCode}`
          );

          const rBadVerify = await invokeHandler(handlers.payments, {
            method: 'POST',
            body: { action: 'verify', reference: 'TSL-NONEXISTENT-QA-REF' },
          });
          assert(
            rBadVerify.statusCode === 404 && rBadVerify.body?.ok === false && rBadVerify.body?.verified === false,
            `Expected 404 ok:false verified:false, got ${rBadVerify.statusCode}: ${JSON.stringify(rBadVerify.body)}`
          );

          const rPay = await invokeHandler(handlers.payments, {
            method: 'POST',
            body: { action: 'initiate', registration_id: testRegId, provider_key: 'paystack' },
          });
          assert(
            rPay.statusCode === 400 && rPay.body?.code === 'online_payment_disabled',
            `Expected 400 online_payment_disabled, got ${rPay.statusCode}: ${JSON.stringify(rPay.body)}`
          );

          // Verify feature-phone 6-digit PIN & send_feature_phone_pass_sms staff action
          const { data: attRow } = await adminClient
            .from('registration_attendees')
            .select('id, checkin_pin')
            .eq('registration_id', testRegId)
            .single();
          assert(attRow?.id && /^[0-9]{6}$/.test(attRow.checkin_pin || ''), `Expected 6-digit checkin_pin, got ${attRow?.checkin_pin}`);

          const rSmsPass = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'send_feature_phone_pass_sms', attendee_id: attRow.id },
          });
          assert(
            rSmsPass.statusCode === 200 &&
              rSmsPass.body?.checkin_pin === attRow.checkin_pin &&
              String(rSmsPass.body?.pass_text || '').includes(attRow.checkin_pin),
            `send_feature_phone_pass_sms failed: ${JSON.stringify(rSmsPass.body)}`
          );
          return `online_payment_disabled (400) + email/sms unverified_reply_blocked (403) + callback_url/webhook guards + PIN ${attRow.checkin_pin} verified`;
        } finally {
          if (testRegId) {
            try { await adminClient.from('event_registrations').delete().eq('id', testRegId); } catch {}
            try { await adminClient.from('contacts').delete().eq('email', 'qa-invoice@example.com'); } catch {}
          }
          await adminClient
            .from('events')
            .update({ online_payment_enabled: ev.online_payment_enabled, require_payment: ev.require_payment })
            .eq('id', ev.id);
        }
      });

      // 8i. Enterprise Notification Templates (preview_template, SMS GSM-7/UCS-2 segments, test_template kill-switch)
      await runCheck('POST /api/notifications (preview_template HTML-escaping + GSM-7/UCS-2 SMS segments + test_template kill-switch)', async () => {
        const rEmailPrev = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_template',
            channel: 'email',
            subject: 'Welcome {{participant_name}}',
            body_html: '<p>Hello {{participant_name}} — Ref {{invoice_number}}</p>',
            body_text: 'Hello {{participant_name}} — Ref {{invoice_number}}',
            sample_vars: { participant_name: '<script>alert(1)</script>' },
          },
        });
        assert(
          rEmailPrev.statusCode === 200 &&
            rEmailPrev.body?.ok === true &&
            String(rEmailPrev.body?.body_html || '').includes('&lt;script&gt;alert(1)&lt;/script&gt;') &&
            !String(rEmailPrev.body?.body_html || '').includes('<script>'),
          `HTML escaping failed in preview_template: ${JSON.stringify(rEmailPrev.body)}`
        );

        const rSmsGsm = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_template',
            channel: 'sms',
            body_text: 'TSL Pass {{checkin_pin}} for {{event_title}}. Reply STOP to opt out.',
          },
        });
        assert(
          rSmsGsm.statusCode === 200 &&
            rSmsGsm.body?.sms_metrics?.encoding === 'GSM-7' &&
            rSmsGsm.body?.sms_metrics?.segments === 1,
          `GSM-7 SMS segment check failed: ${JSON.stringify(rSmsGsm.body)}`
        );

        const rSmsUcs = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_template',
            channel: 'sms',
            body_text: 'TSL Pass ✅ ' + 'A'.repeat(70),
          },
        });
        assert(
          rSmsUcs.statusCode === 200 &&
            rSmsUcs.body?.sms_metrics?.encoding === 'UCS-2' &&
            rSmsUcs.body?.sms_metrics?.segments === 2,
          `UCS-2 SMS segment check failed: ${JSON.stringify(rSmsUcs.body)}`
        );

        // Verify test_template strictly obeys assertOutboundEmailAllowed() master kill switch
        try {
          await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_anti_abuse_settings', outbound_email_enabled: false },
          });
          const rBlocked = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'test_template',
              channel: 'email',
              recipient: 'qa-blocked@tslsustainability.com',
              subject: 'Test {{event_title}}',
              body_text: 'Hello {{participant_name}}',
            },
          });
          assert(
            rBlocked.statusCode === 403 && rBlocked.body?.code === 'master_switch_blocked',
            `test_template must obey kill switch (403), got ${rBlocked.statusCode}: ${JSON.stringify(rBlocked.body)}`
          );
        } finally {
          await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_anti_abuse_settings', outbound_email_enabled: true },
          });
        }
        return 'HTML-escaped preview + GSM-7/UCS-2 segment math + test_template kill-switch verified';
      });

      // 8j. Premium Invoices API (/api/invoices + send_invoice_email gate)
      await runCheck('POST /api/invoices (create_from_registration -> public_get -> update_status -> list + send_invoice_email gate)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const ev = await findOpenFutureEvent(adminClient);
        assert(ev?.id, 'Expected an active open future event');

        const qaInvEmail = `qa-inv-${Date.now()}@example.com`;
        let regId = null;
        let invoiceId = null;
        try {
          const { data: regReceipt, error: regErr } = await adminClient.rpc('create_event_registration', {
            p_event_id: ev.id,
            p_booking_type: 'individual',
            p_primary_contact_name: 'QA Invoice Test',
            p_primary_contact_email: qaInvEmail,
            p_primary_contact_phone: '+233240000123',
            p_organization: 'Accra QA Org',
          });
          assert(!regErr && regReceipt?.registration_id, `RPC failed: ${regErr?.message}`);
          regId = regReceipt.registration_id;

          const rCreate = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'create_from_registration', registration_id: regId },
          });
          assert(
            (rCreate.statusCode === 201 || rCreate.statusCode === 200) &&
              rCreate.body?.ok === true &&
              /^INV-TSL-\d{4}-\d{4,}$/.test(rCreate.body?.invoice?.invoice_number || ''),
            `create_from_registration failed: ${JSON.stringify(rCreate.body)}`
          );
          invoiceId = rCreate.body.invoice.id;

          // Public lookup with exact registration_code + email succeeds & hides created_by
          const rPub = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'public_get',
              registration_code: regReceipt.registration_code,
              email: qaInvEmail,
            },
          });
          assert(
            rPub.statusCode === 200 &&
              rPub.body?.ok === true &&
              rPub.body?.invoice?.invoice_number === rCreate.body.invoice.invoice_number &&
              !('created_by' in rPub.body.invoice),
            `public_get failed: ${JSON.stringify(rPub.body)}`
          );

          // Wrong email returns 404
          const rPubWrong = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'public_get',
              registration_code: regReceipt.registration_code,
              email: 'wrong-person@example.com',
            },
          });
          assert(rPubWrong.statusCode === 404, `Wrong email public_get should return 404, got ${rPubWrong.statusCode}`);

          // Update status -> paid
          const rPaid = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update_status',
              invoice_id: invoiceId,
              status: 'paid',
              payment_method: 'bank_transfer',
              payment_reference: 'QA-BANK-REF-01',
            },
          });
          assert(
            rPaid.statusCode === 200 &&
              rPaid.body?.invoice?.status === 'paid' &&
              Boolean(rPaid.body?.invoice?.paid_at),
            `update_status failed: ${JSON.stringify(rPaid.body)}`
          );

          const rList = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'list', search: rCreate.body.invoice.invoice_number },
          });
          assert(
            rList.statusCode === 200 && rList.body?.items?.length >= 1 && rList.body?.summary,
            `list invoices failed: ${JSON.stringify(rList.body)}`
          );

          // Verify send_invoice_email strictly obeys kill switch
          try {
            await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'save_anti_abuse_settings', outbound_email_enabled: false },
            });
            const rInvMail = await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'send_invoice_email', invoice_id: invoiceId },
            });
            assert(
              rInvMail.statusCode === 403 && rInvMail.body?.code === 'master_switch_blocked',
              `send_invoice_email must obey kill switch (403), got ${rInvMail.statusCode}: ${JSON.stringify(rInvMail.body)}`
            );
          } finally {
            await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'save_anti_abuse_settings', outbound_email_enabled: true },
            });
          }

          // Verify server-side archival PDF generation (GET /api/invoices?action=download_pdf)
          const rPdfUnauth = await invokeHandler(handlers.invoices, {
            method: 'GET',
            query: { action: 'download_pdf', id: invoiceId },
          });
          assert(rPdfUnauth.statusCode === 401, `Expected 401 for unauth invoice PDF, got ${rPdfUnauth.statusCode}`);

          const rPdf = await invokeHandler(handlers.invoices, {
            method: 'GET',
            headers: authHeaders,
            query: { action: 'download_pdf', id: invoiceId },
          });
          assert(
            rPdf.statusCode === 200 &&
              String(rPdf.headers['content-type'] || '').includes('application/pdf') &&
              Buffer.isBuffer(rPdf.body) &&
              rPdf.body.subarray(0, 5).toString('utf8') === '%PDF-',
            `Invoice PDF download failed: status=${rPdf.statusCode}, ct=${rPdf.headers['content-type']}`
          );

          return `${rCreate.body.invoice.invoice_number} created, public_get + Server PDF (${rPdf.body.byteLength}B) verified, status->paid synced, send_invoice_email gated`;
        } finally {
          if (invoiceId) {
            try {
              const { data: rcps } = await adminClient
                .from('payment_receipts')
                .select('id')
                .eq('invoice_id', invoiceId);
              for (const r of rcps ?? []) {
                try { await adminClient.from('admin_notifications').delete().eq('entity_id', r.id); } catch {}
              }
              await adminClient.from('payment_receipts').delete().eq('invoice_id', invoiceId);
            } catch {}
            try { await adminClient.from('invoices').delete().eq('id', invoiceId); } catch {}
          }
          if (regId) {
            try { await adminClient.from('admin_notifications').delete().eq('entity_id', regId); } catch {}
            try { await adminClient.from('event_registrations').delete().eq('id', regId); } catch {}
          }
          try { await adminClient.from('contacts').delete().eq('email', qaInvEmail); } catch {}
        }
      });

      // 8k. Super-Admin Backup & Restore API (/api/backup-restore)
      await runCheck('POST /api/backup-restore (export SHA-256 -> validate -> tamper block -> safe scoped restore)', async () => {
        const rExp = await invokeHandler(handlers['backup-restore'], {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'export', label: 'QA Automated Verification Snapshot' },
        });
        assert(
          rExp.statusCode === 200 &&
            rExp.body?.ok === true &&
            rExp.body?.snapshot?.schema_version === '023' &&
            rExp.body?.snapshot?.sha256?.length === 64 &&
            rExp.body?.snapshot?.tables?.length === 40,
          `Export failed: ${rExp.statusCode} ${JSON.stringify(rExp.body?.error || rExp.body)}`
        );
        cleanupIds.backupId = rExp.body.backup?.id || null;

        const snap = rExp.body.snapshot;
        // Confirm zero forbidden tables & zero generated search_vector columns exported
        for (const forbidden of [
          'user_profiles',
          'roles',
          'role_permissions',
          'payment_providers',
          'notification_providers',
          'captcha_challenges',
          'alumni_otp_sessions',
          'audit_logs',
        ]) {
          assert(!(forbidden in snap.data), `SECURITY FAILURE: forbidden table ${forbidden} exported!`);
        }
        assert('course_materials' in snap.data, 'course_materials missing from schema 023 backup');
        assert('registration_qr_links' in snap.data, 'registration_qr_links missing from schema 023 backup');
        assert('payment_receipts' in snap.data, 'payment_receipts missing from schema 023 backup');
        assert(
          !(snap.data.services?.[0] && 'search_vector' in snap.data.services[0]),
          'Generated column search_vector should be stripped from backup'
        );

        const rVal = await invokeHandler(handlers['backup-restore'], {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'validate', snapshot: snap },
        });
        assert(
          rVal.statusCode === 200 && rVal.body?.valid === true && rVal.body?.integrity_ok === true,
          `Validate failed: ${JSON.stringify(rVal.body)}`
        );

        // Tampered snapshot must fail SHA-256 integrity check on restore
        const tampered = { ...snap, sha256: '0'.repeat(64) };
        const rTamper = await invokeHandler(handlers['backup-restore'], {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'restore', snapshot: tampered, confirm_restore: true },
        });
        assert(
          rTamper.statusCode === 400 && rTamper.body?.code === 'integrity_mismatch',
          `Tampered restore must return 400 integrity_mismatch, got ${rTamper.statusCode}`
        );

        // Non-destructive scoped idempotent upsert restore on partners_sponsors
        const rRes = await invokeHandler(handlers['backup-restore'], {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'restore',
            snapshot: snap,
            confirm_restore: true,
            tables: ['partners_sponsors'],
          },
        });
        assert(
          rRes.statusCode === 200 && rRes.body?.ok === true && rRes.body?.errors?.length === 0,
          `Scoped restore failed: ${JSON.stringify(rRes.body)}`
        );

        return `40 tables (${snap.total_rows} rows, schema ${snap.schema_version}) exported, SHA-256 checked, tamper blocked (400), scoped restore ok`;
      });

      await runCheck('POST /api/backup-restore (AES-256-GCM encrypted .tslbackup.enc round-trip + get_offsite_config)', async () => {
        const qaPass = 'TSL-QA-AES256-Passphrase-2026!';
        let encBackupId = null;
        try {
          const rEnc = await invokeHandler(handlers['backup-restore'], {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'export', label: 'QA Encrypted Snapshot', encrypt: true, passphrase: qaPass },
          });
          assert(
            rEnc.statusCode === 200 &&
              rEnc.body?.ok === true &&
              rEnc.body?.encrypted === true &&
              String(rEnc.body?.filename || '').endsWith('.tslbackup.enc') &&
              rEnc.body?.encrypted_envelope?.cipher === 'aes-256-gcm' &&
              rEnc.body?.encrypted_envelope?.iterations === 210000,
            `Encrypted export failed: ${rEnc.statusCode} ${JSON.stringify(rEnc.body?.error || rEnc.body)}`
          );
          encBackupId = rEnc.body.backup?.id || null;

          const rBadPass = await invokeHandler(handlers['backup-restore'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'validate',
              encrypted_envelope: rEnc.body.encrypted_envelope,
              passphrase: 'Wrong-Passphrase-Value!',
            },
          });
          assert(
            rBadPass.statusCode === 400 && rBadPass.body?.code === 'decryption_failed',
            `Expected 400 decryption_failed on wrong passphrase, got ${rBadPass.statusCode}`
          );

          const rGoodPass = await invokeHandler(handlers['backup-restore'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'validate',
              encrypted_envelope: rEnc.body.encrypted_envelope,
              passphrase: qaPass,
            },
          });
          assert(
            rGoodPass.statusCode === 200 &&
              rGoodPass.body?.valid === true &&
              rGoodPass.body?.encrypted === true &&
              rGoodPass.body?.integrity_ok === true,
            `Encrypted validate failed: ${rGoodPass.statusCode} ${JSON.stringify(rGoodPass.body)}`
          );

          const rOff = await invokeHandler(handlers['backup-restore'], {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'get_offsite_config' },
          });
          assert(
            rOff.statusCode === 200 &&
              rOff.body?.ok === true &&
              rOff.body?.config &&
              rOff.body?.secrets_configured,
            `get_offsite_config failed: ${rOff.statusCode} ${JSON.stringify(rOff.body)}`
          );
          return `AES-256-GCM (PBKDF2 210k) round-trip + wrong-passphrase 400 + get_offsite_config passed`;
        } finally {
          if (encBackupId) {
            const adminClient = createClient(supabaseUrl, secretKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
            try { await adminClient.from('system_backups').delete().eq('id', encBackupId); } catch {}
          }
        }
      });

      // 8l. First-Party Telemetry (/api/telemetry) + Unified Monitoring & Funnels (/api/monitoring)
      const qaSession = `qa-sess-${Date.now()}`;
      const qaVitalPath = `/qa-vital-${Date.now()}`;
      cleanupIds.telemetrySessionId = qaSession;
      cleanupIds.telemetryVitalPath = qaVitalPath;

      await runCheck('POST /api/telemetry (analytics event + DNT privacy opt-out + Core Web Vital)', async () => {
        const rEv = await invokeHandler(handlers.telemetry, {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            kind: 'event',
            session_id: qaSession,
            event_type: 'page_view',
            path: '/services?utm_source=chatgpt',
            traffic_source: 'ai_search',
            referrer_host: 'chatgpt.com',
            device_type: 'desktop',
            analytics_consented: true,
            metadata: { section: 'hero', email: 'should-be-stripped@example.com' },
          },
        });
        assert(rEv.statusCode === 201 && rEv.body?.recorded_events === 1, `Telemetry event failed: ${JSON.stringify(rEv.body)}`);

        // DNT header without explicit consent skips behavioral event cleanly (HTTP 200)
        const rDnt = await invokeHandler(handlers.telemetry, {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp, dnt: '1' },
          body: {
            kind: 'event',
            session_id: qaSession,
            event_type: 'cta_click',
            path: '/services',
            cta_id: 'dnt-skipped',
            traffic_source: 'direct',
          },
        });
        assert(
          rDnt.statusCode === 200 && rDnt.body?.recorded_events === 0 && rDnt.body?.skipped_for_privacy === 1,
          `DNT opt-out failed: ${JSON.stringify(rDnt.body)}`
        );

        // Anonymous Core Web Vital beacon
        const rVital = await invokeHandler(handlers.telemetry, {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            kind: 'vital',
            path: qaVitalPath,
            metric_name: 'LCP',
            metric_value: 1420.5,
            device_type: 'desktop',
            navigation_type: 'navigate',
          },
        });
        assert(rVital.statusCode === 201 && rVital.body?.recorded_vitals === 1, `Web vital failed: ${JSON.stringify(rVital.body)}`);

        return 'page_view (ai_search) + DNT opt-out respected + LCP vital recorded';
      });

      await runCheck('GET /api/monitoring?range=30d (live DB/Storage + SEO + Vitals + SEO/CTA Funnels)', async () => {
        const r = await invokeHandler(handlers.monitoring, {
          method: 'GET',
          headers: authHeaders,
          query: { range: '30d' },
        });
        assert(r.statusCode === 200 && r.body?.ok === true, `Monitoring failed: ${r.statusCode} ${JSON.stringify(r.body)}`);
        const d = r.body;
        assert(
          d.db_storage?.available === true &&
            d.db_storage?.total_public_tables >= 50 &&
            d.db_storage?.rls_enabled_tables === d.db_storage?.total_public_tables &&
            d.db_storage?.rls_coverage_pct === 100 &&
            d.db_storage?.storage?.object_count >= 1,
          `Unexpected db_storage payload: ${JSON.stringify(d.db_storage)}`
        );
        const pubCounts = d.seo?.published_counts || {};
        const expectedSitemapFloor =
          13 +
          Number(pubCounts.services || 0) +
          Number(pubCounts.academy_programs || 0) +
          Number(pubCounts.events || 0) +
          Number(pubCounts.news_articles || 0) +
          Number(pubCounts.gallery_albums || 0) +
          Number(pubCounts.career_openings || 0);
        assert(
          d.seo?.sitemap_url_count >= expectedSitemapFloor &&
            d.seo?.sitemap_url_count >= 25 &&
            d.seo?.ai_discovery?.mcp_tool_count === 9,
          `Unexpected seo payload (expected sitemap_url_count >= ${expectedSitemapFloor}): ${JSON.stringify(d.seo)}`
        );
        assert(
          d.performance?.total_samples >= 1 && d.performance?.metrics?.LCP?.p75 !== null,
          `Unexpected performance payload: ${JSON.stringify(d.performance)}`
        );
        assert(
          d.funnels?.seo_discovery_funnel?.traffic_sources?.length === 6 &&
            d.funnels?.cta_registration_funnel?.stages?.length === 7,
          `Unexpected funnels payload: ${JSON.stringify(d.funnels)}`
        );
        return `DB=${d.db_storage.database_size_pretty} (${d.db_storage.total_public_tables} tables, 100% RLS), storage=${d.db_storage.storage.object_count} objs, sitemap=${d.seo.sitemap_url_count}, vitals=${d.performance.total_samples}`;
      });

      await runCheck('POST /api/monitoring (Real-Time Ops Alerting get_alert_config + save_alert_config round-trip)', async () => {
        const rGet = await invokeHandler(handlers.monitoring, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'get_alert_config' },
        });
        assert(
          rGet.statusCode === 200 &&
            rGet.body?.ok === true &&
            rGet.body?.config &&
            rGet.body?.secrets_configured &&
            typeof rGet.body.config.events?.po_submitted === 'boolean',
          `get_alert_config failed: ${rGet.statusCode} ${JSON.stringify(rGet.body)}`
        );

        const rSave = await invokeHandler(handlers.monitoring, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'save_alert_config',
            config: rGet.body.config,
          },
        });
        assert(
          rSave.statusCode === 200 && rSave.body?.ok === true,
          `save_alert_config failed: ${rSave.statusCode} ${JSON.stringify(rSave.body)}`
        );
        return `enabled=${rSave.body.config.enabled}, channels(slack=${rSave.body.config.slack_enabled}, teams=${rSave.body.config.teams_enabled}, wa=${rSave.body.config.whatsapp_enabled})`;
      });

      // 8m. Finance Operations Dashboard API (/api/finance)
      await runCheck('POST /api/finance (admin dashboard with finance.view JWT)', async () => {
        const r = await invokeHandler(handlers.finance, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'dashboard' },
        });
        assert(r.statusCode === 200 && r.body?.ok === true, `Finance dashboard failed: ${r.statusCode} ${JSON.stringify(r.body)}`);
        assert(
          r.body.summary &&
            typeof r.body.summary.count_receipts === 'number' &&
            Array.isArray(r.body.invoices) &&
            Array.isArray(r.body.payments) &&
            Array.isArray(r.body.credit_notes) &&
            Array.isArray(r.body.challenges) &&
            Array.isArray(r.body.receipts) &&
            Array.isArray(r.body.webhook_events),
          'Missing required Finance dashboard collections'
        );
        return `invoices=${r.body.invoices.length}, payments=${r.body.payments.length}, receipts=${r.body.receipts.length}, credit_notes=${r.body.credit_notes.length}, challenges=${r.body.challenges.length}, webhooks=${r.body.webhook_events.length}`;
      });

      await runCheck('POST /api/finance (FX manual lock guard + save_fx_settings round-trip + PO URL validation & auth gate)', async () => {
        const rDash = await invokeHandler(handlers.finance, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'dashboard' },
        });
        const origAuto = Boolean(rDash.body?.fx_auto_sync_enabled);
        const origLocked = Boolean(rDash.body?.fx_locked_manual);

        try {
          const rLock = await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_fx_settings', fx_locked_manual: true },
          });
          assert(rLock.statusCode === 200 && rLock.body?.fx_locked_manual === true, `Lock FX failed: ${JSON.stringify(rLock.body)}`);

          const rSkip = await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'sync_fx_rate', force: false },
          });
          assert(
            rSkip.statusCode === 200 && rSkip.body?.skipped === true && rSkip.body?.synced === false,
            `Expected sync_fx_rate to respect fx_locked_manual: ${JSON.stringify(rSkip.body)}`
          );

          // PO external SSRF URL must be rejected
          const rPoBadUrl = await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'submit_po',
              registration_code: 'TSL-REG-NONEXISTENT',
              email: 'qa@example.com',
              po_number: 'PO-2026-001',
              po_document_url: 'https://evil.example/fake.pdf',
              payment_terms: 'net_30',
            },
          });
          assert(rPoBadUrl.statusCode === 400, `Expected 400 on external po_document_url, got ${rPoBadUrl.statusCode}`);

          // Unauthenticated approve_po must return 401
          const rApproveUnauth = await invokeHandler(handlers.finance, {
            method: 'POST',
            body: { action: 'approve_po', invoice_id: '00000000-0000-0000-0000-000000000000' },
          });
          assert(rApproveUnauth.statusCode === 401, `Expected 401 for unauth approve_po, got ${rApproveUnauth.statusCode}`);
        } finally {
          await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_fx_settings',
              fx_auto_sync_enabled: origAuto,
              fx_locked_manual: origLocked,
            },
          });
        }

        return 'FX manual-lock guard + settings round-trip + PO Storage URL guard (400) + approve_po 401 gate passed';
      });

      await runCheck('POST /api/finance (save_settlement_accounts round-trip + public_policy & dashboard exposure)', async () => {
        const rDash = await invokeHandler(handlers.finance, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'dashboard' },
        });
        assert(
          rDash.statusCode === 200 &&
            rDash.body?.settlement_accounts_config &&
            Array.isArray(rDash.body.settlement_accounts_config.accounts) &&
            rDash.body.settlement_accounts_config.accounts.length >= 1 &&
            rDash.body.settlement_accounts_config.stamps,
          `Dashboard missing settlement_accounts_config: ${JSON.stringify(rDash.body?.settlement_accounts_config)}`
        );
        const origCfg = rDash.body.settlement_accounts_config;

        try {
          const updatedCfg = {
            accounts: [
              ...origCfg.accounts,
              {
                id: 'qa-eur-account',
                currency: 'EUR',
                label: 'TSL EUR Advisory Account (QA)',
                is_default: true,
                bank_name: 'Stanbic Bank Ghana Ltd',
                branch: 'Airport City Branch, Accra',
                account_name: 'TSL Sustainability Limited',
                account_number: '9040009998887',
                swift_code: 'SBICGHAC',
                momo_network: null,
                momo_number: null,
                momo_merchant_id: null,
              },
            ],
            stamps: {
              ...origCfg.stamps,
              show_status_stamp: true,
              paid_label: 'PAID',
            },
          };

          const rSave = await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_settlement_accounts',
              settlement_accounts_config: updatedCfg,
            },
          });
          assert(
            rSave.statusCode === 200 &&
              rSave.body?.ok === true &&
              rSave.body?.settlement_accounts_config?.accounts?.some((a) => a.id === 'qa-eur-account'),
            `save_settlement_accounts failed: ${rSave.statusCode} ${JSON.stringify(rSave.body)}`
          );

          const rPub = await invokeHandler(handlers.finance, {
            method: 'GET',
            query: { action: 'public_policy' },
          });
          assert(
            rPub.statusCode === 200 &&
              rPub.body?.settlement_accounts_config?.accounts?.some((a) => a.id === 'qa-eur-account'),
            `public_policy did not reflect updated settlement_accounts_config: ${JSON.stringify(rPub.body?.settlement_accounts_config)}`
          );

          const rUnauth = await invokeHandler(handlers.finance, {
            method: 'POST',
            body: { action: 'save_settlement_accounts', settlement_accounts_config: updatedCfg },
          });
          assert(rUnauth.statusCode === 401, `Expected 401 for unauth save_settlement_accounts, got ${rUnauth.statusCode}`);
        } finally {
          await invokeHandler(handlers.finance, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_settlement_accounts',
              settlement_accounts_config: origCfg,
            },
          });
        }

        return `save_settlement_accounts round-trip (${origCfg.accounts.length} default accounts) + public_policy + 401 gate passed`;
      });

      // 8n. Company Newsletters Admin CRUD, Preview & Cron Maintenance (/api/newsletters & /api/cron-jobs)
      await runCheck('POST /api/newsletters (admin list, preview_html, create -> update -> duplicate -> delete)', async () => {
        const rList = await invokeHandler(handlers.newsletters, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'list' },
        });
        assert(
          rList.statusCode === 200 &&
            rList.body?.ok === true &&
            Array.isArray(rList.body?.issues) &&
            rList.body.issues.length >= 2 &&
            rList.body?.audience_counts &&
            typeof rList.body.audience_counts.all_subscribers === 'number',
          `Newsletter list failed: ${rList.statusCode} ${JSON.stringify(rList.body)}`
        );

        const rPreview = await invokeHandler(handlers.newsletters, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_html',
            issue_number: 'TSL-NL-QA-99',
            title: 'QA Briefing Preview',
            edition_type: 'monthly_briefing',
            content_markdown: '## Executive Update\n\nKey IFRS S1 & S2 governance notes.',
            pdf_url: `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-logo.webp`,
          },
        });
        assert(
          rPreview.statusCode === 200 &&
            rPreview.body?.ok === true &&
            String(rPreview.body?.html || '').includes('Download PDF Edition') &&
            String(rPreview.body?.html || '').includes('Act 843'),
          `Newsletter preview_html failed: ${JSON.stringify(rPreview.body)}`
        );

        let createdId = null;
        let dupId = null;
        try {
          const rCreate = await invokeHandler(handlers.newsletters, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'create',
              title: `QA Newsletter Edition ${Date.now()}`,
              edition_type: 'special_report',
              summary: 'Automated API test edition.',
              content_markdown: '## Heading\n\nBody paragraph.',
              target_audience: 'all_subscribers',
              published_publicly: false,
            },
          });
          assert(
            rCreate.statusCode === 201 && rCreate.body?.ok === true && rCreate.body?.issue?.id,
            `Newsletter create failed: ${rCreate.statusCode} ${JSON.stringify(rCreate.body)}`
          );
          createdId = rCreate.body.issue.id;

          const rUpdate = await invokeHandler(handlers.newsletters, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update',
              id: createdId,
              subtitle: 'Updated QA Subtitle',
            },
          });
          assert(
            rUpdate.statusCode === 200 && rUpdate.body?.issue?.subtitle === 'Updated QA Subtitle',
            `Newsletter update failed: ${JSON.stringify(rUpdate.body)}`
          );

          const rDup = await invokeHandler(handlers.newsletters, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'duplicate', id: createdId },
          });
          assert(
            rDup.statusCode === 201 && rDup.body?.issue?.id && rDup.body.issue.id !== createdId,
            `Newsletter duplicate failed: ${JSON.stringify(rDup.body)}`
          );
          dupId = rDup.body.issue.id;

          const rDel1 = await invokeHandler(handlers.newsletters, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'delete', id: dupId },
          });
          assert(rDel1.statusCode === 200 && rDel1.body?.ok === true, 'Delete duplicate failed');
          dupId = null;

          const rDel2 = await invokeHandler(handlers.newsletters, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'delete', id: createdId },
          });
          assert(rDel2.statusCode === 200 && rDel2.body?.ok === true, 'Delete created failed');
          createdId = null;

        return `${rList.body.issues.length} editions listed, preview HTML + CRUD + duplicate + delete passed`;
        } finally {
          const adminClient = createClient(supabaseUrl, secretKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          if (dupId) {
            try { await adminClient.from('newsletter_issues').delete().eq('id', dupId); } catch {}
          }
          if (createdId) {
            try { await adminClient.from('newsletter_issues').delete().eq('id', createdId); } catch {}
          }
        }
      });

      await runCheck('POST /api/newsletters (sponsor hotlink 400 guardrail + trusted Storage sponsor banner in preview_html)', async () => {
        const externalHotlink = 'https://evil.example/hotlink-sponsor-logo.png';
        const trustedLogo = `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-logo.webp`;

        // 1. External sponsor logo hotlink MUST be blocked with HTTP 400 on preview_html and create
        const rPreviewBad = await invokeHandler(handlers.newsletters, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_html',
            title: 'Hotlink Rejection Preview',
            content_markdown: 'Body text.',
            sponsor_snapshot: {
              name: 'External Hotlink Corp',
              logo_url: externalHotlink,
            },
          },
        });
        assert(
          rPreviewBad.statusCode === 400 && rPreviewBad.body?.ok === false,
          `Expected 400 on external sponsor logo in preview_html, got ${rPreviewBad.statusCode}: ${JSON.stringify(rPreviewBad.body)}`
        );

        const rCreateBad = await invokeHandler(handlers.newsletters, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'create',
            title: `QA Hotlink Block ${Date.now()}`,
            content_markdown: 'Body text.',
            sponsor_snapshot: {
              name: 'External Hotlink Corp',
              logo_url: externalHotlink,
            },
          },
        });
        assert(
          rCreateBad.statusCode === 400 && rCreateBad.body?.ok === false,
          `Expected 400 on external sponsor logo in create, got ${rCreateBad.statusCode}: ${JSON.stringify(rCreateBad.body)}`
        );

        // 2. Trusted TSL Storage sponsor logo renders executive "This Edition Is Sponsored By" banner in HTML & text
        const rPreviewGood = await invokeHandler(handlers.newsletters, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'preview_html',
            issue_number: 'TSL-NL-SPON-01',
            title: 'Sponsored ESG Briefing',
            edition_type: 'monthly_briefing',
            content_markdown: '## IFRS S2 Update\n\nClimate disclosure milestones for Ghana.',
            sponsor_snapshot: {
              name: 'Accra Green Capital PLC',
              category: 'Gold Sponsor',
              logo_url: trustedLogo,
              website_url: 'https://tslsustainability.com/partners',
              tagline: 'Advancing sustainable finance across West Africa.',
              cta_label: 'This Edition Is Sponsored By',
            },
          },
        });
        assert(
          rPreviewGood.statusCode === 200 &&
            rPreviewGood.body?.ok === true &&
            String(rPreviewGood.body?.html || '').includes('This Edition Is Sponsored By') &&
            String(rPreviewGood.body?.html || '').includes('Accra Green Capital PLC') &&
            String(rPreviewGood.body?.html || '').includes(trustedLogo) &&
            String(rPreviewGood.body?.text || '').includes('THIS EDITION IS SPONSORED BY: Accra Green Capital PLC'),
          `Trusted Storage sponsor preview failed: ${rPreviewGood.statusCode} ${JSON.stringify(rPreviewGood.body?.error || 'missing sponsor markup')}`
        );

        return 'external hotlink blocked (400 on preview & create) + Storage sponsor banner rendered in HTML & text';
      });

      await runCheck('POST /api/cron-jobs (401 unauth + 200 super_admin with maintenance & newsletters)', async () => {
        const rUnauth = await invokeHandler(handlers['cron-jobs'], { method: 'POST' });
        assert(rUnauth.statusCode === 401, `Expected 401 for unauthenticated cron-jobs, got ${rUnauth.statusCode}`);
        const rRun = await invokeHandler(handlers['cron-jobs'], { method: 'POST', headers: authHeaders });
        assert(
          rRun.statusCode === 200 &&
            rRun.body?.ok === true &&
            rRun.body?.maintenance &&
            typeof rRun.body.maintenance.completed_events === 'number' &&
            typeof rRun.body.maintenance.deactivated_ads === 'number' &&
            rRun.body?.newsletters &&
            typeof rRun.body.newsletters.processed_issues === 'number',
          `Cron run failed: ${rRun.statusCode} ${JSON.stringify(rRun.body)}`
        );
        return `completed_events=${rRun.body.maintenance.completed_events}, deactivated_ads=${rRun.body.maintenance.deactivated_ads}, newsletters=${rRun.body.newsletters.processed_issues}`;
      });

      // 8o. Migration 021: AES-256-GCM Secret Vault, Payment Anti-Fraud, Webhook Self-Test & Tamper-Evident Audit Chain
      await runCheck('POST /api/payments (get_security_status + rotate_encrypt_secrets + verify_audit_chain intact)', async () => {
        const rUnauth1 = await invokeHandler(handlers.payments, {
          method: 'POST',
          body: { action: 'get_security_status' },
        });
        assert(rUnauth1.statusCode === 401, `Expected 401 for unauth get_security_status, got ${rUnauth1.statusCode}`);

        const rUnauth2 = await invokeHandler(handlers.payments, {
          method: 'POST',
          body: { action: 'verify_audit_chain' },
        });
        assert(rUnauth2.statusCode === 401, `Expected 401 for unauth verify_audit_chain, got ${rUnauth2.statusCode}`);

        // Encrypt any legacy plaintext provider secrets at rest with AES-256-GCM
        const rRot = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'rotate_encrypt_secrets' },
        });
        assert(
          rRot.statusCode === 200 &&
            rRot.body?.ok === true &&
            typeof rRot.body.payment_keys_encrypted === 'number' &&
            typeof rRot.body.notification_keys_encrypted === 'number',
          `rotate_encrypt_secrets failed: ${rRot.statusCode} ${JSON.stringify(rRot.body)}`
        );

        const rSec = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'get_security_status' },
        });
        assert(
          rSec.statusCode === 200 &&
            rSec.body?.ok === true &&
            rSec.body?.settings?.id === 1 &&
            rSec.body?.encrypted_summary?.payment_plaintext === 0 &&
            rSec.body?.encrypted_summary?.notification_plaintext === 0 &&
            Array.isArray(rSec.body?.fraud_events) &&
            Array.isArray(rSec.body?.webhook_events) &&
            rSec.body.webhook_events.length >= 1 &&
            Array.isArray(rSec.body?.sms_logs),
          `get_security_status failed: ${rSec.statusCode} ${JSON.stringify(rSec.body?.encrypted_summary || rSec.body?.error)}`
        );
        const serializedSec = JSON.stringify(rSec.body.masked_payment_secrets || {});
        assert(
          !serializedSec.includes('sk_test_') && !serializedSec.includes('sk_live_'),
          'SECURITY FAILURE: raw payment secret key leaked in masked_payment_secrets!'
        );

        const rChain = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'verify_audit_chain', limit: 5000 },
        });
        assert(
          rChain.statusCode === 200 &&
            rChain.body?.ok === true &&
            rChain.body?.verification?.intact === true &&
            Number(rChain.body?.verification?.total_checked) >= 1,
          `verify_audit_chain failed: ${rChain.statusCode} ${JSON.stringify(rChain.body)}`
        );

        return `AES-256-GCM vault (pay=${rSec.body.encrypted_summary.payment_encrypted}, notif=${rSec.body.encrypted_summary.notification_encrypted}, plaintext=0) + SHA-256 audit chain intact (${rChain.body.verification.total_checked} rows)`;
      });

      await runCheck('POST /api/payments (key-mode parity 400 block + Paystack sandbox diagnostics & webhook HMAC self-test)', async () => {
        // Attempt saving Paystack test key under live mode -> MUST return 400 key_mode_mismatch_blocked
        const syntheticPaystackTestKey = ['sk', 'test', 'fake', 'parity', 'mismatch', '1234567890'].join('_');
        const rBadPaystack = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'save_provider_config',
            provider_key: 'paystack',
            mode: 'live',
            secret_config: { secret_key: syntheticPaystackTestKey },
          },
        });
        assert(
          rBadPaystack.statusCode === 400 && rBadPaystack.body?.code === 'key_mode_mismatch_blocked',
          `Expected 400 key_mode_mismatch_blocked for Paystack test key in live mode, got ${rBadPaystack.statusCode}: ${JSON.stringify(rBadPaystack.body)}`
        );

        // Attempt saving Stripe live key under sandbox mode -> MUST return 400 key_mode_mismatch_blocked
        const syntheticStripeLiveKey = ['sk', 'live', '51FakeStripeLiveKeyMismatch1234567890'].join('_');
        const rBadStripe = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: {
            action: 'save_provider_config',
            provider_key: 'stripe',
            mode: 'sandbox',
            secret_config: { secret_key: syntheticStripeLiveKey },
          },
        });
        assert(
          rBadStripe.statusCode === 400 && rBadStripe.body?.code === 'key_mode_mismatch_blocked',
          `Expected 400 key_mode_mismatch_blocked for Stripe live key in sandbox mode, got ${rBadStripe.statusCode}: ${JSON.stringify(rBadStripe.body)}`
        );

        // Multi-check Paystack sandbox diagnostics + safe sandbox probe
        const rDiag = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'test_provider', provider_key: 'paystack', run_sandbox_probe: true },
        });
        assert(
          rDiag.statusCode === 200 &&
            rDiag.body?.ok === true &&
            rDiag.body?.report?.provider_key === 'paystack' &&
            Array.isArray(rDiag.body?.report?.checks) &&
            rDiag.body.report.checks.some((c) => c.key === 'sandbox_probe' && c.status === 'pass') &&
            typeof rDiag.body?.latency_ms === 'number',
          `Paystack multi-check diagnostics failed: ${rDiag.statusCode} ${JSON.stringify(rDiag.body)}`
        );

        // Synthetic webhook HMAC self-test (Paystack + Stripe)
        const rWhPay = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'simulate_webhook_test', provider_key: 'paystack' },
        });
        assert(
          rWhPay.statusCode === 200 &&
            rWhPay.body?.ok === true &&
            rWhPay.body?.valid_signature_accepted === true &&
            rWhPay.body?.tampered_signature_rejected === true,
          `Paystack webhook self-test failed: ${rWhPay.statusCode} ${JSON.stringify(rWhPay.body)}`
        );

        const rWhStripe = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'simulate_webhook_test', provider_key: 'stripe' },
        });
        assert(
          rWhStripe.statusCode === 200 && Array.isArray(rWhStripe.body?.checks),
          `Stripe webhook self-test failed: ${rWhStripe.statusCode} ${JSON.stringify(rWhStripe.body)}`
        );

        return `parity blocks (400 x2) + Paystack diagnostics (${rDiag.body.report.score}/100, ${rDiag.body.latency_ms}ms) + webhook HMAC self-test passed`;
      });

      await runCheck('POST /api/payments (idempotency session reuse + emergency kill switch 503 + forged webhook fraud log)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const ev = await findOpenFutureEvent(adminClient);
        let qaRegId = null;
        const qaEmail = `qa-idem-${Date.now()}@example.com`;
        const idemKey = `qa-idem-${crypto.randomBytes(8).toString('hex')}`;

        // 1. Forged Paystack webhook signature MUST return 401 and log to payment_fraud_events
        const beforeFraud = await adminClient
          .from('payment_fraud_events')
          .select('id', { count: 'exact', head: true })
          .eq('event_type', 'webhook_signature_invalid');

        const rForged = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: { 'x-paystack-signature': 'deadbeef0000111122223333', 'x-forwarded-for': qaIp },
          body: { event: 'charge.success', data: { reference: 'FORGED-QA-REF' } },
        });
        assert(rForged.statusCode === 401, `Expected 401 on forged Paystack webhook, got ${rForged.statusCode}`);

        const afterFraud = await adminClient
          .from('payment_fraud_events')
          .select('id', { count: 'exact', head: true })
          .eq('event_type', 'webhook_signature_invalid');
        assert(
          (afterFraud.count ?? 0) > (beforeFraud.count ?? 0),
          'Expected forged webhook to append a payment_fraud_events record'
        );

        try {
          const { data: regReceipt, error: rErr } = await adminClient.rpc('create_event_registration', {
            p_event_id: ev.id,
            p_booking_type: 'individual',
            p_primary_contact_name: 'QA Idempotency Delegate',
            p_primary_contact_email: qaEmail,
            p_primary_contact_phone: '+233240001234',
          });
          assert(!rErr && regReceipt?.registration_id, `Registration RPC failed: ${rErr?.message}`);
          qaRegId = regReceipt.registration_id;

          // 2. Idempotency reuse on Bank Transfer initiation
          const rInit1 = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'initiate',
              registration_id: qaRegId,
              provider_key: 'bank_transfer',
              idempotency_key: idemKey,
            },
          });
          assert(rInit1.statusCode === 200 && rInit1.body?.reference, `First initiate failed: ${JSON.stringify(rInit1.body)}`);

          const rInit2 = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'initiate',
              registration_id: qaRegId,
              provider_key: 'bank_transfer',
              idempotency_key: idemKey,
            },
          });
          assert(
            rInit2.statusCode === 200 &&
              rInit2.body?.reused_session === true &&
              rInit2.body?.reference === rInit1.body.reference,
            `Expected reused_session=true with same reference, got ${JSON.stringify(rInit2.body)}`
          );

          // 3. Emergency Online Payments Kill Switch -> 503 online_payments_paused (Bank Transfer unaffected)
          const rPause = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_security_settings', settings: { payments_kill_switch: true } },
          });
          assert(rPause.statusCode === 200 && rPause.body?.settings?.payments_kill_switch === true, 'Failed enabling payments_kill_switch');

          const rPausedPaystack = await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'initiate',
              registration_id: qaRegId,
              provider_key: 'paystack',
            },
          });
          assert(
            rPausedPaystack.statusCode === 503 &&
              rPausedPaystack.body?.code === 'online_payments_paused' &&
              rPausedPaystack.body?.fallback_provider === 'bank_transfer',
            `Expected 503 online_payments_paused, got ${rPausedPaystack.statusCode}: ${JSON.stringify(rPausedPaystack.body)}`
          );

          return `forged webhook 401 + fraud log, idempotency reuse (${rInit1.body.reference}), kill switch 503 passed`;
        } finally {
          await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_security_settings', settings: { payments_kill_switch: false } },
          });
          if (qaRegId) {
            try { await adminClient.from('payment_transactions').delete().eq('registration_id', qaRegId); } catch {}
            try { await adminClient.from('event_registrations').delete().eq('id', qaRegId); } catch {}
            try { await adminClient.from('contacts').delete().eq('email', qaEmail); } catch {}
          }
        }
      });

      // 8p. Migration 021: SMS Anti-Pumping Guard, Live SMS Diagnostics & Turnstile Post-Domain-Transfer Staging
      await runCheck('POST /api/notifications (SMS Anti-Pumping: country prefix, segment cap, kill switch + sms_dispatch_logs)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const rSec0 = await invokeHandler(handlers.payments, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'get_security_status' },
        });
        const origSmsEnabled = rSec0.body?.settings?.outbound_sms_enabled ?? true;

        try {
          // 1. Live SMS Provider Diagnostic report (arkesel without test_recipient)
          const rSmsDiag = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'test_provider', provider_key: 'arkesel' },
          });
          assert(
            rSmsDiag.statusCode === 200 &&
              rSmsDiag.body?.report?.provider_key === 'arkesel' &&
              typeof rSmsDiag.body?.latency_ms === 'number',
            `SMS diagnostics failed: ${rSmsDiag.statusCode} ${JSON.stringify(rSmsDiag.body)}`
          );

          // 2. Sender ID > 11 chars rejected on save_provider_config -> 400 sms_config_invalid
          const rBadSender = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_provider_config',
              provider_key: 'arkesel',
              sender_address_or_id: 'TOOLONGSENDERID123',
            },
          });
          assert(
            rBadSender.statusCode === 400 && rBadSender.body?.code === 'sms_config_invalid',
            `Expected 400 sms_config_invalid for >11-char Sender ID, got ${rBadSender.statusCode}: ${JSON.stringify(rBadSender.body)}`
          );

          // 3. Country prefix block (+44 UK number blocked under Ghana-only '233' allowlist)
          const rPrefixBlock = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'test_provider',
              provider_key: 'arkesel',
              test_recipient: '+447911123456',
            },
          });
          assert(
            rPrefixBlock.statusCode === 403 && rPrefixBlock.body?.code === 'country_prefix_blocked',
            `Expected 403 country_prefix_blocked for +44, got ${rPrefixBlock.statusCode}: ${JSON.stringify(rPrefixBlock.body)}`
          );

          // 4. Segment cap block (>3 GSM-7 segments via test_template SMS)
          const rSegBlock = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'test_template',
              channel: 'sms',
              recipient: '+233244641447',
              body_text: 'TSL SMS segment cap verification message. '.repeat(16),
            },
          });
          assert(
            rSegBlock.statusCode === 403 && rSegBlock.body?.code === 'segment_cap_blocked',
            `Expected 403 segment_cap_blocked, got ${rSegBlock.statusCode}: ${JSON.stringify(rSegBlock.body)}`
          );

          // 5. Master SMS Kill Switch block
          await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_security_settings', settings: { outbound_sms_enabled: false } },
          });
          const rKillBlock = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'test_provider',
              provider_key: 'arkesel',
              test_recipient: '+233244641447',
            },
          });
          assert(
            rKillBlock.statusCode === 403 && rKillBlock.body?.code === 'master_switch_blocked',
            `Expected 403 master_switch_blocked for SMS kill switch, got ${rKillBlock.statusCode}: ${JSON.stringify(rKillBlock.body)}`
          );

          // Confirm immutable sms_dispatch_logs recorded the blocked attempts
          const { count: blockedLogCount } = await adminClient
            .from('sms_dispatch_logs')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'blocked');
          assert((blockedLogCount ?? 0) >= 3, `Expected >=3 blocked sms_dispatch_logs rows, got ${blockedLogCount}`);

          return `Sender ID 400 + country_prefix_blocked + segment_cap_blocked + master_switch_blocked (${blockedLogCount} immutable sms_dispatch_logs)`;
        } finally {
          await invokeHandler(handlers.payments, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'save_security_settings', settings: { outbound_sms_enabled: origSmsEnabled } },
          });
        }
      });

      await runCheck('POST /api/notifications & GET /api/captcha (Turnstile deferred_svg_only staging + test_turnstile_readiness)', async () => {
        const rBefore = await invokeHandler(handlers.notifications, {
          method: 'POST',
          headers: authHeaders,
          body: { action: 'get_anti_abuse_status' },
        });
        assert(rBefore.statusCode === 200 && rBefore.body?.ok === true, 'get_anti_abuse_status failed');
        const origSiteKey = rBefore.body.settings?.turnstile_site_key ?? null;
        const origMode = rBefore.body.turnstile_enforcement_mode || 'auto_when_configured';

        try {
          // Stage Cloudflare test keys in AES-256-GCM vault while holding deferred_svg_only
          const rStage = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_anti_abuse_settings',
              turnstile_site_key: '1x00000000000000000000AA',
              turnstile_secret_key: '1x0000000000000000000000000000000AA',
              turnstile_enforcement_mode: 'deferred_svg_only',
            },
          });
          assert(
            rStage.statusCode === 200 &&
              rStage.body?.ok === true &&
              rStage.body?.turnstile_enforcement_mode === 'deferred_svg_only' &&
              rStage.body?.turnstile_site_key_valid === true &&
              rStage.body?.turnstile_ready_after_transfer === true &&
              rStage.body?.captcha_mode === 'svg_math',
            `Turnstile deferred staging failed: ${rStage.statusCode} ${JSON.stringify(rStage.body)}`
          );

          // Confirm public GET /api/captcha stays on svg_math while deferred_svg_only is active
          const rCap = await invokeHandler(handlers.captcha, {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
          });
          assert(
            rCap.statusCode === 200 && rCap.body?.mode === 'svg_math',
            `Expected /api/captcha to hold svg_math during deferred_svg_only, got ${JSON.stringify(rCap.body)}`
          );

          // Run live test_turnstile_readiness probe (incl. Cloudflare siteverify endpoint reachability)
          const rReady = await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'test_turnstile_readiness' },
          });
          assert(
            rReady.statusCode === 200 &&
              rReady.body?.ok === true &&
              rReady.body?.captcha_mode_active === 'svg_math' &&
              rReady.body?.turnstile_enforcement_mode === 'deferred_svg_only' &&
              Array.isArray(rReady.body?.checks) &&
              rReady.body.checks.some((c) => c.key === 'cloudflare_endpoint' && c.status === 'pass'),
            `test_turnstile_readiness failed: ${rReady.statusCode} ${JSON.stringify(rReady.body)}`
          );

          return `vault-staged keys held on svg_math (deferred_svg_only) + Cloudflare siteverify reachability confirmed`;
        } finally {
          await invokeHandler(handlers.notifications, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'save_anti_abuse_settings',
              turnstile_site_key: origSiteKey,
              turnstile_secret_key: null,
              turnstile_enforcement_mode: origMode,
            },
          });
        }
      });

      // 8q. Migration 022: Expiring Registration QR Links (/api/qr-links)
      await runCheck('GET & POST /api/qr-links (auth gate, get_or_create idempotency, resolve + scan_count, custom expiry, revoke/reactivate, academy program & auto-expired past event)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const createdLinkIds = [];

        // 1. Unauthenticated POST must return 401; invalid code -> 400; unknown code -> 404 with suggestions
        const rUnauth = await invokeHandler(handlers['qr-links'], {
          method: 'POST',
          body: { action: 'list_for_target' },
        });
        assert(rUnauth.statusCode === 401, `Expected 401 for unauth POST /api/qr-links, got ${rUnauth.statusCode}`);

        const rBadCode = await invokeHandler(handlers['qr-links'], {
          method: 'GET',
          headers: { 'x-forwarded-for': qaIp },
          query: { action: 'resolve', code: 'A' },
        });
        assert(rBadCode.statusCode === 400, `Expected 400 for short invalid code, got ${rBadCode.statusCode}`);

        const rNotFound = await invokeHandler(handlers['qr-links'], {
          method: 'GET',
          headers: { 'x-forwarded-for': qaIp },
          query: { action: 'resolve', code: 'TSL-NOPE99' },
        });
        assert(
          rNotFound.statusCode === 404 &&
            rNotFound.body?.state === 'not_found' &&
            Array.isArray(rNotFound.body?.upcoming_events) &&
            Array.isArray(rNotFound.body?.featured_programs),
          `Expected 404 not_found with suggestions, got ${rNotFound.statusCode}: ${JSON.stringify(rNotFound.body)}`
        );

        try {
          const openEv = await findOpenFutureEvent(adminClient);

          // 2. get_or_create idempotency on active event (first create or reuse, second always created=false)
          const rCreate1 = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'get_or_create',
              target_type: 'event',
              event_id: openEv.id,
              label: 'QA Primary Event Flyer QR',
            },
          });
          assert(
            (rCreate1.statusCode === 201 || rCreate1.statusCode === 200) &&
              rCreate1.body?.ok === true &&
              rCreate1.body?.link?.id &&
              rCreate1.body?.link?.short_code,
            `get_or_create event failed: ${rCreate1.statusCode} ${JSON.stringify(rCreate1.body)}`
          );
          if (rCreate1.body.created === true) {
            createdLinkIds.push(rCreate1.body.link.id);
          }

          const rCreate2 = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'get_or_create',
              target_type: 'event',
              event_id: openEv.id,
            },
          });
          assert(
            rCreate2.statusCode === 200 &&
              rCreate2.body?.created === false &&
              rCreate2.body?.link?.id === rCreate1.body.link.id,
            `Expected idempotent created=false returning same link, got ${rCreate2.statusCode}: ${JSON.stringify(rCreate2.body)}`
          );

          // Create a dedicated QA campaign link on openEv so expiry/revoke mutations never touch a real link
          const rQaEv = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'get_or_create',
              target_type: 'event',
              event_id: openEv.id,
              label: 'QA Lifecycle Test QR',
              force_create_new: true,
            },
          });
          assert(
            rQaEv.statusCode === 201 && rQaEv.body?.created === true && rQaEv.body?.link?.id,
            `force_create_new event QR failed: ${rQaEv.statusCode} ${JSON.stringify(rQaEv.body)}`
          );
          const qaEvLink = rQaEv.body.link;
          createdLinkIds.push(qaEvLink.id);

          // 3. Public resolve (case-insensitive) -> active + redirect_path + scan_count increment
          const rResActive = await invokeHandler(handlers['qr-links'], {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'resolve', code: qaEvLink.short_code.toLowerCase() },
          });
          assert(
            rResActive.statusCode === 200 &&
              rResActive.body?.state === 'active' &&
              String(rResActive.body?.redirect_path || '').includes(`/events/${openEv.slug}?register=1&qr=${qaEvLink.short_code}`) &&
              rResActive.body?.scan_count >= 1,
            `Active event resolve failed: ${rResActive.statusCode} ${JSON.stringify(rResActive.body)}`
          );

          // Confirm scan_count persisted in DB
          const { data: scanRow } = await adminClient
            .from('registration_qr_links')
            .select('scan_count')
            .eq('id', qaEvLink.id)
            .single();
          assert((scanRow?.scan_count ?? 0) >= 1, `Expected DB scan_count >= 1, got ${scanRow?.scan_count}`);

          // 4. Setting expires_at in the past immediately flips resolve -> state: 'expired' with upcoming_events
          const rExpUpd = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'update',
              id: qaEvLink.id,
              expires_at: '2020-01-01T00:00:00.000Z',
            },
          });
          assert(
            rExpUpd.statusCode === 200 && rExpUpd.body?.link?.evaluation?.status === 'expired',
            `Expected expired evaluation after past expires_at: ${JSON.stringify(rExpUpd.body)}`
          );

          const rResExp = await invokeHandler(handlers['qr-links'], {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'resolve', code: qaEvLink.short_code },
          });
          assert(
            rResExp.statusCode === 200 &&
              rResExp.body?.state === 'expired' &&
              Array.isArray(rResExp.body?.upcoming_events) &&
              rResExp.body.upcoming_events.length >= 1,
            `Expected state=expired with upcoming_events, got ${rResExp.statusCode}: ${JSON.stringify(rResExp.body)}`
          );

          // 5. Revoke -> state: 'revoked', then reactivate + clear expires_at -> state: 'active'
          const rRevoke = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'update', id: qaEvLink.id, is_revoked: true },
          });
          assert(rRevoke.statusCode === 200 && rRevoke.body?.link?.is_revoked === true, 'Revoke failed');

          const rResRev = await invokeHandler(handlers['qr-links'], {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'resolve', code: qaEvLink.short_code },
          });
          assert(
            rResRev.statusCode === 200 && rResRev.body?.state === 'revoked',
            `Expected state=revoked, got ${JSON.stringify(rResRev.body)}`
          );

          const rReact = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'update', id: qaEvLink.id, is_revoked: false, expires_at: null },
          });
          assert(
            rReact.statusCode === 200 && rReact.body?.link?.evaluation?.status === 'active',
            `Reactivate failed: ${JSON.stringify(rReact.body)}`
          );

          // 6. Academy Programme QR -> redirect_path /academy/<slug>?enroll=1&qr=...
          const { data: progRow } = await adminClient
            .from('academy_programs')
            .select('id, slug, title')
            .eq('is_published', true)
            .limit(1)
            .maybeSingle();
          assert(Boolean(progRow?.id && progRow?.slug), 'No published academy_program found');

          const rProgQr = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'get_or_create',
              target_type: 'academy_program',
              program_id: progRow.id,
              label: 'QA Academy Enrolment Flyer',
              force_create_new: true,
            },
          });
          assert(
            rProgQr.statusCode === 201 && rProgQr.body?.link?.id,
            `Academy QR create failed: ${rProgQr.statusCode} ${JSON.stringify(rProgQr.body)}`
          );
          createdLinkIds.push(rProgQr.body.link.id);

          const rResProg = await invokeHandler(handlers['qr-links'], {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'resolve', code: rProgQr.body.link.short_code },
          });
          assert(
            rResProg.statusCode === 200 &&
              rResProg.body?.state === 'active' &&
              String(rResProg.body?.redirect_path || '').includes(`/academy/${progRow.slug}?enroll=1&qr=${rProgQr.body.link.short_code}`),
            `Academy QR resolve failed: ${rResProg.statusCode} ${JSON.stringify(rResProg.body)}`
          );

          // 7. Already-ended / past event with expires_at=null & auto_expire_with_event=true auto-expires/closes!
          const nowIso = new Date().toISOString();
          const { data: pastEvs } = await adminClient
            .from('events')
            .select('id, slug, status, end_date')
            .or(`end_date.lt.${nowIso},status.in.(completed,cancelled,archived)`)
            .limit(1);
          const pastEv = pastEvs?.[0];
          assert(Boolean(pastEv?.id), 'Expected at least 1 ended/completed event for auto-expiry check');

          const rPastQr = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'get_or_create',
              target_type: 'event',
              event_id: pastEv.id,
              label: 'QA Ended Event Auto-Expire Check',
              auto_expire_with_event: true,
              expires_at: null,
              force_create_new: true,
            },
          });
          assert(
            rPastQr.statusCode === 201 && rPastQr.body?.link?.id,
            `Ended event QR create failed: ${rPastQr.statusCode} ${JSON.stringify(rPastQr.body)}`
          );
          createdLinkIds.push(rPastQr.body.link.id);

          const rResPast = await invokeHandler(handlers['qr-links'], {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'resolve', code: rPastQr.body.link.short_code },
          });
          assert(
            rResPast.statusCode === 200 &&
              (rResPast.body?.state === 'expired' || rResPast.body?.state === 'closed') &&
              Array.isArray(rResPast.body?.upcoming_events),
            `Expected past event QR to auto-expire/close, got ${rResPast.statusCode}: ${JSON.stringify(rResPast.body)}`
          );

          // 8. list_for_target returns hydrated evaluation + short_url
          const rList = await invokeHandler(handlers['qr-links'], {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'list_for_target', event_id: openEv.id },
          });
          assert(
            rList.statusCode === 200 &&
              Array.isArray(rList.body?.links) &&
              rList.body.links.some((l) => l.id === qaEvLink.id && Boolean(l.short_url) && Boolean(l.evaluation)),
            `list_for_target failed: ${rList.statusCode} ${JSON.stringify(rList.body)}`
          );

          return `idempotent get_or_create + active scan (${qaEvLink.short_code}) + expired/revoked/reactivated + academy enroll QR + past-event auto-${rResPast.body.state} passed`;
        } finally {
          for (const id of createdLinkIds) {
            try {
              await invokeHandler(handlers['qr-links'], {
                method: 'POST',
                headers: authHeaders,
                body: { action: 'delete', id },
              });
            } catch {}
          }
        }
      });

      // 8q. Migration 023: Official Payment Receipts, Single-Page A4 Receipt PDF & Multi-Code Lookup (TSL-TKT / TSL-REG / INV-TSL / TSL-RCP)
      await runCheck('Official Payment Receipts (/api/invoices + /api/my-pass + /api/notifications: manual issue, multi-code TSL-TKT/TSL-RCP lookup, A4 Receipt PDF, reprint_count, kill switch & void)', async () => {
        const adminClient = createClient(supabaseUrl, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

        // 1. Auth guards on staff receipt endpoints
        const rListUnauth = await invokeHandler(handlers.invoices, {
          method: 'POST',
          body: { action: 'list_receipts' },
        });
        assert(rListUnauth.statusCode === 401, `Expected 401 for unauth list_receipts, got ${rListUnauth.statusCode}`);

        const rIssueUnauth = await invokeHandler(handlers.invoices, {
          method: 'POST',
          body: { action: 'issue_manual_receipt', payer_name: 'Unauth Test', amount_paid: 100 },
        });
        assert(rIssueUnauth.statusCode === 401, `Expected 401 for unauth issue_manual_receipt, got ${rIssueUnauth.statusCode}`);

        const rPdfUnauth = await invokeHandler(handlers.invoices, {
          method: 'GET',
          query: { action: 'download_receipt_pdf', receipt_number: 'TSL-RCP-00000000-000000' },
        });
        assert(rPdfUnauth.statusCode === 401, `Expected 401 for unauth download_receipt_pdf, got ${rPdfUnauth.statusCode}`);

        const rMailUnauth = await invokeHandler(handlers.notifications, {
          method: 'POST',
          body: { action: 'send_receipt_email', receipt_number: 'TSL-RCP-00000000-000000' },
        });
        assert(rMailUnauth.statusCode === 401, `Expected 401 for unauth send_receipt_email, got ${rMailUnauth.statusCode}`);

        // 2. Seed a QA registration + attendee with TSL-TKT ticket_qr_code
        const { data: evRow } = await adminClient
          .from('events')
          .select('id, title')
          .in('status', ['registration_open', 'published'])
          .limit(1)
          .maybeSingle();
        assert(Boolean(evRow?.id), 'No published event available for official receipt QA test');

        const ts = Date.now();
        const qaRegCode = `TSL-REG-QA-${String(ts).slice(-6)}`;
        const qaTicketCode = `TSL-TKT-QA-${String(ts).slice(-6)}`;
        const qaPrimaryEmail = `qa-receipt-primary-${ts}@example.com`;
        const qaAttendeeEmail = `qa-receipt-delegate-${ts}@example.com`;

        let regId = null;
        let attendeeId = null;
        let invoiceId = null;
        let receiptId = null;
        let receiptNumber = null;

        try {
          const { data: regIns, error: regErr } = await adminClient
            .from('event_registrations')
            .insert({
              event_id: evRow.id,
              registration_code: qaRegCode,
              booking_type: 'group',
              primary_contact_name: 'QA Finance Primary Contact',
              primary_contact_email: qaPrimaryEmail,
              primary_contact_phone: '+233244000111',
              organization: 'QA Sustainability Corp Ltd',
              participant_count: 1,
              currency: 'GHS',
              unit_price: 1850,
              total_amount: 1850,
              status: 'pending',
              payment_status: 'pending',
            })
            .select('id')
            .single();
          assert(!regErr && regIns?.id, `QA registration insert failed: ${regErr?.message}`);
          regId = regIns.id;

          const { data: attIns, error: attErr } = await adminClient
            .from('registration_attendees')
            .insert({
              registration_id: regId,
              event_id: evRow.id,
              full_name: 'QA Delegate Attendee',
              email: qaAttendeeEmail,
              phone: '+233244000222',
              organization: 'QA Sustainability Corp Ltd',
              ticket_qr_code: qaTicketCode,
              checked_in: false,
            })
            .select('id')
            .single();
          assert(!attErr && attIns?.id, `QA attendee insert failed: ${attErr?.message}`);
          attendeeId = attIns.id;

          // 3. Unpaid registration must NOT return a public receipt (404)
          const rUnpaidRcp = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'public_get_receipt',
              code: qaTicketCode,
              email: qaAttendeeEmail,
            },
          });
          assert(
            rUnpaidRcp.statusCode === 404,
            `Expected 404 for unpaid public_get_receipt, got ${rUnpaidRcp.statusCode}: ${JSON.stringify(rUnpaidRcp.body)}`
          );

          // 4. Issue manual official receipt with confirm_payment: true
          const rIssue = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'issue_manual_receipt',
              registration_id: regId,
              payment_method: 'bank_transfer',
              receipt_source: 'bank_transfer',
              gateway_reference: `QA-BANK-${String(ts).slice(-5)}`,
              support_reason: 'QA corporate wire transfer confirmed on statement',
              confirm_payment: true,
            },
          });
          assert(
            rIssue.statusCode === 201 &&
              rIssue.body?.ok === true &&
              rIssue.body?.created === true &&
              String(rIssue.body?.receipt?.receipt_number || '').startsWith('TSL-RCP-') &&
              rIssue.body?.receipt?.status === 'issued' &&
              rIssue.body?.receipt?.registration_code === qaRegCode &&
              Boolean(rIssue.body?.receipt?.invoice_number),
            `issue_manual_receipt failed: ${rIssue.statusCode} ${JSON.stringify(rIssue.body)}`
          );
          receiptId = rIssue.body.receipt.id;
          receiptNumber = rIssue.body.receipt.receipt_number;
          invoiceId = rIssue.body.receipt.invoice_id;
          const invoiceNumber = rIssue.body.receipt.invoice_number;

          // Confirm invoice handleGet returns true registration_code + receipt
          const rInvGet = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'get', invoice_id: invoiceId },
          });
          assert(
            rInvGet.statusCode === 200 &&
              rInvGet.body?.invoice?.registration_code === qaRegCode &&
              rInvGet.body?.receipt?.receipt_number === receiptNumber,
            `invoice get missing registration_code or receipt: ${JSON.stringify(rInvGet.body)}`
          );

          // 5. list_receipts & get_receipt
          const rListRcp = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'list_receipts', search: receiptNumber },
          });
          assert(
            rListRcp.statusCode === 200 &&
              rListRcp.body?.items?.some((x) => x.id === receiptId) &&
              rListRcp.body?.summary &&
              rListRcp.body.summary.count_issued >= 1,
            `list_receipts failed: ${JSON.stringify(rListRcp.body)}`
          );

          const rGetRcp = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: { action: 'get_receipt', receipt_id: receiptId },
          });
          assert(
            rGetRcp.statusCode === 200 &&
              rGetRcp.body?.receipt?.receipt_number === receiptNumber &&
              rGetRcp.body?.receipt?.registration_code === qaRegCode,
            `get_receipt failed: ${JSON.stringify(rGetRcp.body)}`
          );

          // 6. Multi-code /api/my-pass lookup using TSL-TKT + attendee email, INV-TSL, and TSL-RCP!
          const rPassByTicket = await invokeHandler(handlers['my-pass'], {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'lookup',
              registration_code: qaTicketCode,
              email: qaAttendeeEmail,
            },
          });
          assert(
            rPassByTicket.statusCode === 200 &&
              rPassByTicket.body?.ok === true &&
              rPassByTicket.body?.matched_by === 'ticket_code' &&
              rPassByTicket.body?.registration?.registration_code === qaRegCode &&
              rPassByTicket.body?.invoice?.invoice_number === invoiceNumber &&
              rPassByTicket.body?.receipt?.receipt_number === receiptNumber &&
              rPassByTicket.body?.receipt?.issued_by === null,
            `my-pass lookup via TSL-TKT + attendee email failed: ${rPassByTicket.statusCode} ${JSON.stringify(rPassByTicket.body)}`
          );

          const rPassByReceipt = await invokeHandler(handlers['my-pass'], {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'lookup',
              registration_code: receiptNumber,
              email: qaPrimaryEmail,
            },
          });
          assert(
            rPassByReceipt.statusCode === 200 &&
              rPassByReceipt.body?.matched_by === 'receipt_number' &&
              rPassByReceipt.body?.receipt?.receipt_number === receiptNumber,
            `my-pass lookup via TSL-RCP failed: ${rPassByReceipt.statusCode} ${JSON.stringify(rPassByReceipt.body)}`
          );

          const rPassByInvoice = await invokeHandler(handlers['my-pass'], {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: {
              action: 'lookup',
              registration_code: invoiceNumber,
              email: qaAttendeeEmail,
            },
          });
          assert(
            rPassByInvoice.statusCode === 200 &&
              rPassByInvoice.body?.matched_by === 'invoice_number',
            `my-pass lookup via INV-TSL failed: ${rPassByInvoice.statusCode} ${JSON.stringify(rPassByInvoice.body)}`
          );

          // 7. public_get + public_get_receipt via TSL-TKT + attendee email
          const rPubInv = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: { action: 'public_get', code: qaTicketCode, email: qaAttendeeEmail },
          });
          assert(
            rPubInv.statusCode === 200 &&
              rPubInv.body?.invoice?.invoice_number === invoiceNumber &&
              rPubInv.body?.receipt?.receipt_number === receiptNumber,
            `public_get via TSL-TKT failed: ${JSON.stringify(rPubInv.body)}`
          );

          const rPubRcp = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: { 'x-forwarded-for': qaIp },
            body: { action: 'public_get_receipt', code: qaTicketCode, email: qaAttendeeEmail },
          });
          assert(
            rPubRcp.statusCode === 200 &&
              rPubRcp.body?.receipt?.receipt_number === receiptNumber &&
              rPubRcp.body?.receipt?.issued_by === null,
            `public_get_receipt via TSL-TKT failed: ${JSON.stringify(rPubRcp.body)}`
          );

          // 8. Download single-page A4 Official Receipt PDF via public TSL-TKT + email & verify reprint_count increment
          const rRcpPdf = await invokeHandler(handlers.invoices, {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'download_receipt_pdf', code: qaTicketCode, email: qaAttendeeEmail },
          });
          assert(
            rRcpPdf.statusCode === 200 &&
              String(rRcpPdf.headers['content-type'] || '').includes('application/pdf') &&
              Buffer.isBuffer(rRcpPdf.body) &&
              rRcpPdf.body.subarray(0, 5).toString('utf8') === '%PDF-' &&
              rRcpPdf.body.byteLength > 1500,
            `download_receipt_pdf failed: status=${rRcpPdf.statusCode}, ct=${rRcpPdf.headers['content-type']}`
          );
          const parsedRcpPdf = await PDFDocument.load(rRcpPdf.body);
          assert(
            parsedRcpPdf.getPageCount() === 1,
            `Expected strictly 1-page A4 Official Receipt PDF, got ${parsedRcpPdf.getPageCount()} pages`
          );

          const { data: rcpAfterDl } = await adminClient
            .from('payment_receipts')
            .select('reprint_count, last_downloaded_at')
            .eq('id', receiptId)
            .single();
          assert(
            rcpAfterDl && rcpAfterDl.reprint_count >= 1 && Boolean(rcpAfterDl.last_downloaded_at),
            `Expected reprint_count >= 1 after PDF download, got ${JSON.stringify(rcpAfterDl)}`
          );

          // Also confirm download_pdf (Invoice PDF) works via TSL-TKT + attendee email
          const rInvPdfByTkt = await invokeHandler(handlers.invoices, {
            method: 'GET',
            headers: { 'x-forwarded-for': qaIp },
            query: { action: 'download_pdf', code: qaTicketCode, email: qaAttendeeEmail },
          });
          assert(
            rInvPdfByTkt.statusCode === 200 &&
              Buffer.isBuffer(rInvPdfByTkt.body) &&
              rInvPdfByTkt.body.subarray(0, 5).toString('utf8') === '%PDF-',
            `download_pdf via TSL-TKT failed: status=${rInvPdfByTkt.statusCode}`
          );

          // 9. send_receipt_email strictly obeys outbound_email_enabled kill switch
          try {
            await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'save_anti_abuse_settings', outbound_email_enabled: false },
            });
            const rRcpMail = await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'send_receipt_email', receipt_id: receiptId },
            });
            assert(
              rRcpMail.statusCode === 403 && rRcpMail.body?.code === 'master_switch_blocked',
              `send_receipt_email must obey kill switch (403), got ${rRcpMail.statusCode}: ${JSON.stringify(rRcpMail.body)}`
            );
          } finally {
            await invokeHandler(handlers.notifications, {
              method: 'POST',
              headers: authHeaders,
              body: { action: 'save_anti_abuse_settings', outbound_email_enabled: true },
            });
          }

          // 10. void_receipt
          const rVoid = await invokeHandler(handlers.invoices, {
            method: 'POST',
            headers: authHeaders,
            body: {
              action: 'void_receipt',
              receipt_id: receiptId,
              void_reason: 'QA automated verification cleanup test',
            },
          });
          assert(
            rVoid.statusCode === 200 &&
              rVoid.body?.receipt?.status === 'void' &&
              rVoid.body?.receipt?.void_reason === 'QA automated verification cleanup test',
            `void_receipt failed: ${rVoid.statusCode} ${JSON.stringify(rVoid.body)}`
          );

          return `${receiptNumber} issued + TSL-TKT/INV-TSL/TSL-RCP lookup + 1-page A4 PDF (${rRcpPdf.body.byteLength}B, reprint=${rcpAfterDl.reprint_count}) + kill switch + void passed`;
        } finally {
          if (receiptId) {
            try { await adminClient.from('admin_notifications').delete().eq('entity_id', receiptId); } catch {}
            try { await adminClient.from('payment_receipts').delete().eq('id', receiptId); } catch {}
          }
          if (invoiceId) {
            try { await adminClient.from('invoice_payments').delete().eq('invoice_id', invoiceId); } catch {}
            try { await adminClient.from('invoices').delete().eq('id', invoiceId); } catch {}
          }
          if (attendeeId) {
            try { await adminClient.from('registration_attendees').delete().eq('id', attendeeId); } catch {}
          }
          if (regId) {
            try { await adminClient.from('admin_notifications').delete().eq('entity_id', regId); } catch {}
            try { await adminClient.from('event_registrations').delete().eq('id', regId); } catch {}
          }
          try { await adminClient.from('contacts').delete().eq('email', qaPrimaryEmail); } catch {}
          try { await adminClient.from('contacts').delete().eq('email', qaAttendeeEmail); } catch {}
        }
      });
    }

    // 9. Act 843 Cookie Consent & Accessibility Feedback Endpoint
    await runCheck('POST /api/consent (invalid payload -> 400)', async () => {
      const r = await invokeHandler(handlers.consent, {
        method: 'POST',
        body: { type: 'accessibility_feedback', page_url: '', message: 'no' },
      });
      assert(r.statusCode === 400, `Expected 400, got ${r.statusCode}`);
      return 'Zod validation enforced (HTTP 400)';
    });

    await runCheck('POST /api/consent (H6 / E2E-06: 4-category Act 843 cookie_consent + receipt_id + gpc_detected -> 201)', async () => {
      const r = await invokeHandler(handlers.consent, {
        method: 'POST',
        headers: { 'user-agent': 'TSL-QA-Harness/1.0' },
        body: {
          type: 'cookie_consent',
          anonymous_id: `qa-anon-${Date.now()}`,
          categories: {
            necessary: true,
            preferences: true,
            analytics: true,
            external_media: true,
            marketing: false,
            receipt_id: 'TSL-QA-CONSENT-001',
            gpc_detected: true,
          },
          policy_version: '2026-12-v2',
        },
      });
      assert(r.statusCode === 201 && r.body?.ok === true && r.body?.id, `Cookie consent failed: ${JSON.stringify(r.body)}`);
      cleanupIds.consentId = r.body.id;

      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: savedRow, error: readErr } = await adminClient
        .from('cookie_consents')
        .select('categories, policy_version')
        .eq('id', r.body.id)
        .single();
      assert(!readErr && savedRow?.categories, `Could not read persisted cookie_consent: ${readErr?.message}`);
      const cats = savedRow.categories;
      assert(
        cats.necessary === true &&
          cats.preferences === true &&
          cats.analytics === true &&
          cats.external_media === true &&
          cats.marketing === false &&
          cats.receipt_id === 'TSL-QA-CONSENT-001' &&
          cats.gpc_detected === true,
        `Persisted categories dropped fields: ${JSON.stringify(cats)}`
      );
      return `id=${String(r.body.id).slice(0, 8)}..., 4 categories + receipt_id + gpc_detected persisted`;
    });

    await runCheck('POST /api/consent (accessibility_feedback with valid CAPTCHA -> 201)', async () => {
      const ch = await mintQaChallenge('17');
      const r = await invokeHandler(handlers.consent, {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          type: 'accessibility_feedback',
          page_url: 'https://tslsustainability.com/events',
          message: 'Automated QA check for accessibility feedback recording.',
          contact: 'qa@tslsustainability.com',
          assistive_tech: 'Keyboard navigation',
          honeypot: '',
          started_at: Date.now() - 10_000,
          captcha_mode: 'svg_math',
          challenge_id: ch.token,
          challenge_answer: ch.answer,
        },
      });
      assert(r.statusCode === 201 && r.body?.ok === true && r.body?.id, `A11y feedback failed: ${JSON.stringify(r.body)}`);
      cleanupIds.a11yFeedbackId = r.body.id;
      return `id=${String(r.body.id).slice(0, 8)}...`;
    });

    // 10. Venue Entrance Self-Check-In API (/api/venue-checkin)
    await runCheck('GET /api/venue-checkin (lists active events with session labels)', async () => {
      const r = await invokeHandler(handlers['venue-checkin'], { method: 'GET' });
      assert(r.statusCode === 200 && r.body?.ok === true, `GET /api/venue-checkin failed: ${r.statusCode} ${JSON.stringify(r.body)}`);
      assert(Array.isArray(r.body.events) && r.body.events.length >= 1, 'Expected >=1 active venue check-in event');
      assert(Array.isArray(r.body.events[0].sessions) && r.body.events[0].sessions.length >= 1, 'Expected session list on venue event');
      return `${r.body.events.length} active event(s), sessions=${r.body.events[0].sessions.length}`;
    });

    await runCheck('POST /api/venue-checkin (unauthenticated manual_desk_walkin -> 401, honeypot -> 400, walkin_signin -> 201 & PIN check-in)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const ev = await findOpenFutureEvent(adminClient);

      // Unauthenticated desk walk-in must be rejected (401)
      const rUnauth = await invokeHandler(handlers['venue-checkin'], {
        method: 'POST',
        body: {
          action: 'manual_desk_walkin',
          event_id: ev.id,
          full_name: 'Unauth Walkin',
          phone: '+233240000888',
        },
      });
      assert(rUnauth.statusCode === 401, `Expected 401 for unauthenticated manual_desk_walkin, got ${rUnauth.statusCode}`);

      // Honeypot check on registered_checkin
      const rHoney = await invokeHandler(handlers['venue-checkin'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'registered_checkin',
          event_id: ev.id,
          lookup: '123456',
          company_website_url: 'https://bot.spam',
        },
      });
      assert(rHoney.statusCode === 400, `Expected 400 for honeypot on venue-checkin, got ${rHoney.statusCode}`);

      const qaWalkinEmail = `qa-walkin-${Date.now()}@example.com`;
      let walkinAttendeeId = null;
      let walkinRegId = null;
      const origRegisteredCount = ev.registered_count ?? 0;
      try {
        const rWalkin = await invokeHandler(handlers['venue-checkin'], {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            action: 'walkin_signin',
            event_id: ev.id,
            full_name: 'QA Venue Delegate',
            phone: '+233240099112',
            email: qaWalkinEmail,
            organization: 'Accra QA Advisory',
            session_label: 'Main Plenary',
          },
        });
        assert(
          rWalkin.statusCode === 201 &&
            rWalkin.body?.ok === true &&
            Boolean(rWalkin.body?.pass?.attendee_id) &&
            /^[0-9]{6}$/.test(String(rWalkin.body?.pass?.checkin_pin || '')),
          `walkin_signin failed: ${rWalkin.statusCode} ${JSON.stringify(rWalkin.body)}`
        );
        walkinAttendeeId = rWalkin.body.pass.attendee_id;

        const { data: attLookup } = await adminClient
          .from('registration_attendees')
          .select('registration_id')
          .eq('id', walkinAttendeeId)
          .single();
        walkinRegId = attLookup?.registration_id ?? null;

        // Re-check-in with issued 6-digit PIN confirms match cleanly
        const rPin = await invokeHandler(handlers['venue-checkin'], {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            action: 'registered_checkin',
            event_id: ev.id,
            lookup: rWalkin.body.pass.checkin_pin,
            session_label: 'Main Plenary',
          },
        });
        assert(
          rPin.statusCode === 200 &&
            rPin.body?.ok === true &&
            rPin.body?.pass?.attendee_id === walkinAttendeeId,
          `PIN registered_checkin failed: ${rPin.statusCode} ${JSON.stringify(rPin.body)}`
        );
        return `401 gate + honeypot 400 + walkin_signin 201 (PIN ${rWalkin.body.pass.checkin_pin}) + PIN lookup verified`;
      } finally {
        if (walkinAttendeeId) {
          try { await adminClient.from('attendance_logs').delete().eq('attendee_id', walkinAttendeeId); } catch {}
          try { await adminClient.from('registration_attendees').delete().eq('id', walkinAttendeeId); } catch {}
        }
        if (walkinRegId) {
          try { await adminClient.from('event_registrations').delete().eq('id', walkinRegId); } catch {}
        }
        try {
          await adminClient.from('events').update({ registered_count: origRegisteredCount }).eq('id', ev.id);
        } catch {}
      }
    });

    // 11. Public Operational Health Endpoint (/api/health)
    await runCheck('GET /api/health (public DB ping, latency, Cache-Control no-store & zero secret leaks)', async () => {
      const r = await invokeHandler(handlers.health, { method: 'GET' });
      assert(r.statusCode === 200 && r.body?.ok === true, `Health check failed: ${r.statusCode} ${JSON.stringify(r.body)}`);
      assert(
        (r.body.status === 'ok' || r.body.status === 'degraded') &&
          typeof r.body.db_latency_ms === 'number' &&
          typeof r.body.maintenance_mode === 'boolean' &&
          typeof r.body.outbound_email_enabled === 'boolean' &&
          String(r.headers['cache-control'] || '').includes('no-store'),
        `Unexpected /api/health payload or headers: ${JSON.stringify({ body: r.body, cc: r.headers['cache-control'] })}`
      );
      const serialized = JSON.stringify(r.body);
      assert(
        !serialized.includes('secret_config') && !serialized.includes('sb_secret_') && !serialized.includes('sk_test_'),
        'SECURITY FAILURE: secret leaked from /api/health'
      );
      return `status=${r.body.status}, db_latency_ms=${r.body.db_latency_ms}, outbound=${r.body.outbound_email_enabled}`;
    });

    // 12. Public Finance Policy & Payment Challenge Lookup (/api/finance)
    await runCheck('GET /api/finance?action=public_policy (public refund policy, GRA tax config & FX rate without secrets)', async () => {
      const r = await invokeHandler(handlers.finance, {
        method: 'GET',
        query: { action: 'public_policy' },
      });
      assert(r.statusCode === 200 && r.body?.ok === true, `GET /api/finance?action=public_policy failed: ${r.statusCode} ${JSON.stringify(r.body)}`);
      assert(
        r.body.refund_policy &&
          typeof r.body.refund_policy.full_refund_days_before === 'number' &&
          r.body.tax_config &&
          typeof r.body.tax_config.vat_rate === 'number' &&
          typeof r.body.fx_usd_rate === 'number' &&
          r.body.fx_usd_rate > 0,
        `Unexpected public_policy payload: ${JSON.stringify(r.body)}`
      );
      const serialized = JSON.stringify(r.body);
      assert(!serialized.includes('secret_config') && !serialized.includes('sb_secret_'), 'Secret leaked from public_policy');
      return `fx_usd_rate=${r.body.fx_usd_rate}, vat=${r.body.tax_config.vat_rate}%, full_refund_days=${r.body.refund_policy.full_refund_days_before}`;
    });

    await runCheck('POST /api/finance (unauthenticated dashboard -> 401; lookup_challenge_status validation -> 400 & unknown -> 404)', async () => {
      const rUnauth = await invokeHandler(handlers.finance, {
        method: 'POST',
        body: { action: 'dashboard' },
      });
      assert(rUnauth.statusCode === 401, `Expected 401 for unauthenticated finance dashboard, got ${rUnauth.statusCode}`);

      const rInvalid = await invokeHandler(handlers.finance, {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: { action: 'lookup_challenge_status', case_number: 'PC', email: 'not-an-email' },
      });
      assert(rInvalid.statusCode === 400, `Expected 400 for invalid lookup_challenge_status, got ${rInvalid.statusCode}`);

      const rNotFound = await invokeHandler(handlers.finance, {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'lookup_challenge_status',
          case_number: 'PC-TSL-2099-9999',
          email: 'nobody@example.com',
        },
      });
      assert(rNotFound.statusCode === 404, `Expected 404 for unknown case, got ${rNotFound.statusCode}`);
      return 'dashboard 401 gate + lookup_challenge_status 400/404 contracts verified';
    });

    // 13. Delegate Self-Service Portal & Waitlist Contracts (/api/my-pass)
    await runCheck('POST /api/my-pass (lookup 400/404 + join_waitlist validation, honeypot & live CAPTCHA round-trip)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const ev = await findOpenFutureEvent(adminClient);

      const rLookupBad = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: { action: 'lookup', registration_code: 'AB', email: 'bad-email' },
      });
      assert(rLookupBad.statusCode === 400, `Expected 400 for invalid lookup, got ${rLookupBad.statusCode}`);

      const rLookupMiss = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'lookup',
          registration_code: 'TSL-REG-NONEXISTENT-9999',
          email: 'nobody@example.com',
        },
      });
      assert(rLookupMiss.statusCode === 404, `Expected 404 for unknown registration lookup, got ${rLookupMiss.statusCode}`);

      const rWaitBad = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: { action: 'join_waitlist', event_id: 'not-a-uuid', full_name: 'A', email: 'bad' },
      });
      assert(
        rWaitBad.statusCode === 400 && rWaitBad.body?.code === 'validation_failed',
        `Expected 400 validation_failed for invalid join_waitlist, got ${rWaitBad.statusCode}: ${JSON.stringify(rWaitBad.body)}`
      );

      const rWaitHoney = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'join_waitlist',
          event_id: ev.id,
          full_name: 'Waitlist Bot',
          email: 'bot-waitlist@example.com',
          seats_requested: 1,
          honeypot: 'https://spam.example',
          started_at: Date.now() - 10_000,
        },
      });
      assert(
        rWaitHoney.statusCode === 400 && rWaitHoney.body?.code === 'honeypot_triggered',
        `Expected 400 honeypot_triggered for waitlist honeypot, got ${rWaitHoney.statusCode}: ${JSON.stringify(rWaitHoney.body)}`
      );

      const ch = await mintQaChallenge('64');
      let waitlistId = null;
      try {
        const rWaitOk = await invokeHandler(handlers['my-pass'], {
          method: 'POST',
          headers: { 'x-forwarded-for': qaIp },
          body: {
            action: 'join_waitlist',
            event_id: ev.id,
            full_name: 'QA Waitlist Delegate',
            email: `qa-waitlist-${Date.now()}@example.com`,
            organization: 'Accra ESG Group',
            seats_requested: 2,
            guard: {
              honeypot: '',
              started_at: Date.now() - 10_000,
              captcha_mode: 'svg_math',
              challenge_id: ch.token,
              challenge_answer: ch.answer,
            },
          },
        });
        assert(
          rWaitOk.statusCode === 201 && rWaitOk.body?.ok === true && Boolean(rWaitOk.body?.waitlist_id),
          `join_waitlist live round-trip failed: ${rWaitOk.statusCode} ${JSON.stringify(rWaitOk.body)}`
        );
        waitlistId = rWaitOk.body.waitlist_id;
        return `lookup 400/404 + join_waitlist 400/honeypot/201 (id=${String(waitlistId).slice(0, 8)}...) verified`;
      } finally {
        if (waitlistId) {
          try { await adminClient.from('event_waitlist').delete().eq('id', waitlistId); } catch {}
        }
      }
    });

    // 14. Public Company Newsletter Archive & Unauthenticated Admin Gate (/api/newsletters)
    await runCheck('GET /api/newsletters?action=public_archive & POST unauth gate (401)', async () => {
      const rPub = await invokeHandler(handlers.newsletters, {
        method: 'GET',
        query: { action: 'public_archive' },
      });
      assert(
        rPub.statusCode === 200 &&
          rPub.body?.ok === true &&
          Array.isArray(rPub.body?.issues) &&
          rPub.body.issues.length >= 1,
        `GET /api/newsletters?action=public_archive failed: ${rPub.statusCode} ${JSON.stringify(rPub.body)}`
      );
      assert(
        String(rPub.headers['cache-control'] || '').includes('public'),
        `Expected public Cache-Control on archive, got ${rPub.headers['cache-control']}`
      );
      // Confirm private draft issue is strictly omitted and internal fields are absent
      const slugs = rPub.body.issues.map((i) => i.slug);
      assert(
        slugs.includes('tsl-ghana-ifrs-s1-s2-q1-2027-readiness-briefing') &&
          !slugs.includes('tsl-academy-2027-executive-training-digest-draft'),
        `Unexpected public archive slugs: ${JSON.stringify(slugs)}`
      );
      assert(
        !('created_by' in rPub.body.issues[0]) && !('send_cursor_index' in rPub.body.issues[0]),
        'Internal columns leaked in public_archive'
      );

      const rUnauth = await invokeHandler(handlers.newsletters, {
        method: 'POST',
        body: { action: 'list' },
      });
      assert(rUnauth.statusCode === 401, `Expected 401 for unauthenticated POST /api/newsletters, got ${rUnauth.statusCode}`);
      return `${rPub.body.issues.length} public edition(s) served (draft hidden), POST list 401 gated`;
    });

    // 15. Server-Side Archival Certificate PDF & Alumni Passwordless OTP Gates (/api/my-pass)
    await runCheck('GET /api/my-pass?action=download_certificate_pdf (valid archival PDF + 404 on unknown code)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: certRow } = await adminClient
        .from('issued_certificates')
        .select('certificate_code')
        .eq('status', 'valid')
        .limit(1)
        .maybeSingle();
      assert(Boolean(certRow?.certificate_code), 'No valid issued_certificates row found for PDF test');

      const rPdf = await invokeHandler(handlers['my-pass'], {
        method: 'GET',
        headers: { 'x-forwarded-for': qaIp },
        query: { action: 'download_certificate_pdf', code: certRow.certificate_code },
      });
      assert(
        rPdf.statusCode === 200 &&
          String(rPdf.headers['content-type'] || '').includes('application/pdf') &&
          Buffer.isBuffer(rPdf.body) &&
          rPdf.body.subarray(0, 5).toString('utf8') === '%PDF-' &&
          rPdf.body.byteLength > 1500,
        `Certificate PDF download failed: status=${rPdf.statusCode}, ct=${rPdf.headers['content-type']}`
      );

      const rMiss = await invokeHandler(handlers['my-pass'], {
        method: 'GET',
        headers: { 'x-forwarded-for': qaIp },
        query: { action: 'download_certificate_pdf', code: 'TSL-CERT-DOES-NOT-EXIST-9999' },
      });
      assert(rMiss.statusCode === 404, `Expected 404 for unknown certificate code, got ${rMiss.statusCode}`);
      return `${certRow.certificate_code} -> ${rPdf.body.byteLength}B PDF (with embedded QR), unknown -> 404`;
    });

    await runCheck('GET /api/my-pass?action=download_certificate_pdf (frozen multi-partner template_snapshot + valid_until -> single-page archival PDF)', async () => {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: certRow, error: cErr } = await adminClient
        .from('issued_certificates')
        .select('id, certificate_code, template_snapshot, valid_until')
        .eq('status', 'valid')
        .limit(1)
        .maybeSingle();
      assert(!cErr && certRow?.id && certRow?.certificate_code, 'No valid issued_certificates row found');

      const origSnapshot = certRow.template_snapshot;
      const origValidUntil = certRow.valid_until;
      const trustedWebpLogo = `${supabaseUrl}/storage/v1/object/public/tsl-media/brand/tsl-logo.webp`;

      const qaSnapshot = {
        orientation: 'landscape',
        title_text: 'Certificate of Executive Completion',
        subtitle_text: 'ISSB & SUSTAINABILITY GOVERNANCE CREDENTIAL',
        accreditation_code: 'ICAG-CPD-2026-088',
        font_pairing: 'executive_sans',
        stamp_mode: 'svg_seal',
        seal_text: 'TSL ACADEMY',
        watermark_enabled: true,
        watermark_opacity: 0.06,
        cpd_hours_label: '16 CPD Hours',
        signatories: [
          { name: 'Dr. Ing. Shelter Lotsu', title: 'Chief Executive Officer, TSL Sustainability' },
          { name: 'Executive Education Board', title: 'TSL Academy, Accra' },
        ],
        partner_branding_config: {
          header_co_issuers: [
            {
              partner_id: null,
              name: 'Institute of Chartered Accountants Ghana',
              logo_url: trustedWebpLogo,
              role_label: 'Co-Issuer',
            },
            {
              partner_id: null,
              name: 'Accra Sustainability Council',
              logo_url: trustedWebpLogo,
              role_label: 'Academic Partner',
            },
          ],
          client_co_brand: {
            partner_id: null,
            name: 'Ghana Commercial Bank PLC',
            logo_url: trustedWebpLogo,
            role_label: 'Executive Cohort Delivered For',
          },
          footer_sponsors: [
            { partner_id: null, name: 'Green Finance Ghana', logo_url: trustedWebpLogo, role_label: 'Gold Sponsor' },
            { partner_id: null, name: 'West Africa ESG Hub', logo_url: trustedWebpLogo, role_label: 'Partner' },
            { partner_id: null, name: 'Climate Disclosure Network', logo_url: trustedWebpLogo, role_label: 'Endorser' },
          ],
          footer_label: 'In Partnership With',
          monochrome_sponsors: false,
          logo_size: 'standard',
        },
      };

      try {
        const { error: uErr } = await adminClient
          .from('issued_certificates')
          .update({
            template_snapshot: qaSnapshot,
            valid_until: '2029-12-31',
          })
          .eq('id', certRow.id);
        assert(!uErr, `Failed to seed QA template_snapshot: ${uErr?.message}`);

        const rPdf = await invokeHandler(handlers['my-pass'], {
          method: 'GET',
          headers: { 'x-forwarded-for': qaIp },
          query: { action: 'download_certificate_pdf', code: certRow.certificate_code },
        });
        assert(
          rPdf.statusCode === 200 &&
            String(rPdf.headers['content-type'] || '').includes('application/pdf') &&
            Buffer.isBuffer(rPdf.body) &&
            rPdf.body.subarray(0, 5).toString('utf8') === '%PDF-' &&
            rPdf.body.byteLength > 2000,
          `Multi-partner snapshot Certificate PDF failed: status=${rPdf.statusCode}, len=${rPdf.body?.byteLength}`
        );

        const parsedPdf = await PDFDocument.load(rPdf.body);
        assert(
          parsedPdf.getPageCount() === 1,
          `Expected strictly single-page archival Certificate PDF, got ${parsedPdf.getPageCount()} pages`
        );
        return `${certRow.certificate_code} -> ${rPdf.body.byteLength}B single-page PDF (2 co-issuers + client banner + 3 sponsors + watermark + valid_until)`;
      } finally {
        await adminClient
          .from('issued_certificates')
          .update({
            template_snapshot: origSnapshot,
            valid_until: origValidUntil,
          })
          .eq('id', certRow.id);
      }
    });

    await runCheck('POST /api/my-pass (Alumni OTP CAPTCHA gate + anti-enumeration 200 + verify/transcript 401 guards)', async () => {
      const rNoCap = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'request_alumni_otp',
          email: 'unknown-alumni-qa@example.com',
          started_at: Date.now() - 10_000,
          captcha_mode: 'svg_math',
          challenge_id: 'invalid',
          challenge_answer: '999',
        },
      });
      assert(rNoCap.statusCode === 400 && rNoCap.body?.code === 'captcha_failed', `Expected 400 captcha_failed, got ${rNoCap.statusCode}`);

      const ch = await mintQaChallenge('42');
      const unknownEmail = `qa-unknown-alumni-${Date.now()}@example.com`;
      const rUnknown = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: {
          action: 'request_alumni_otp',
          email: unknownEmail,
          guard: {
            honeypot: '',
            started_at: Date.now() - 10_000,
            captcha_mode: 'svg_math',
            challenge_id: ch.token,
            challenge_answer: ch.answer,
          },
        },
      });
      assert(rUnknown.statusCode === 200 && rUnknown.body?.ok === true, `Expected generic 200 on unknown alumni email, got ${rUnknown.statusCode}`);

      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { count: otpCount } = await adminClient
        .from('alumni_otp_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('email', unknownEmail);
      assert((otpCount ?? 0) === 0, 'SECURITY FAILURE: OTP session created for unknown email!');

      const rBadOtp = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: { action: 'verify_alumni_otp', email: unknownEmail, otp_code: '123456' },
      });
      assert(rBadOtp.statusCode === 401, `Expected 401 for invalid OTP, got ${rBadOtp.statusCode}`);

      const rBadTok = await invokeHandler(handlers['my-pass'], {
        method: 'POST',
        headers: { 'x-forwarded-for': qaIp },
        body: { action: 'get_alumni_transcript', session_token: 'al_00000000000000000000000000000000' },
      });
      assert(rBadTok.statusCode === 401, `Expected 401 for invalid alumni token, got ${rBadTok.statusCode}`);
      return 'CAPTCHA gate (400) + anti-enumeration 200 (0 OTP rows) + verify/transcript 401 gates verified';
    });

    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\nSummary: ${passed} passed, ${failed} failed (${results.length} total).`);
    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    // Clean up any QA test rows so production tables remain spotless
    if (supabaseUrl && secretKey) {
      const adminClient = createClient(supabaseUrl, secretKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      if (cleanupIds.disposableUserId) {
        try {
          await adminClient.auth.admin.deleteUser(cleanupIds.disposableUserId);
        } catch {}
      }
      if (cleanupIds.consentId) {
        try {
          await adminClient.from('cookie_consents').delete().eq('id', cleanupIds.consentId);
        } catch {}
      }
      if (cleanupIds.a11yFeedbackId) {
        try {
          await adminClient.from('accessibility_feedback').delete().eq('id', cleanupIds.a11yFeedbackId);
        } catch {}
      }
      if (cleanupIds.publicInquiryId) {
        try {
          await adminClient.from('inquiries').delete().eq('id', cleanupIds.publicInquiryId);
        } catch {}
        try {
          await adminClient.from('contacts').delete().eq('email', 'qa-contact@tslsustainability.com');
        } catch {}
      }
      if (cleanupIds.publicInquiryRetryId) {
        try {
          await adminClient.from('inquiries').delete().eq('id', cleanupIds.publicInquiryRetryId);
        } catch {}
      }
      if (cleanupIds.rateLimitIpHash) {
        try {
          await adminClient.from('form_rate_limits').delete().eq('ip_hash', cleanupIds.rateLimitIpHash);
        } catch {}
        try {
          await adminClient.from('captcha_challenges').delete().eq('ip_hash', cleanupIds.rateLimitIpHash);
        } catch {}
      }
      if (cleanupIds.backupId) {
        try {
          await adminClient.from('system_backups').delete().eq('id', cleanupIds.backupId);
        } catch {}
      }
      if (cleanupIds.telemetrySessionId) {
        try {
          await adminClient.from('analytics_events').delete().eq('session_id', cleanupIds.telemetrySessionId);
        } catch {}
      }
      if (cleanupIds.telemetryVitalPath) {
        try {
          await adminClient.from('web_vitals_metrics').delete().eq('path', cleanupIds.telemetryVitalPath);
        } catch {}
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('Fatal API test harness error:', err);
  process.exitCode = 1;
});

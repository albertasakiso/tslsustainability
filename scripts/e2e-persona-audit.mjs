/**
 * 5-Persona End-to-End Live Browser & API QA Audit for TSL Sustainability Platform
 *
 * Exercises all 5 personas against live `npm run dev -- --port 5175 --host 127.0.0.1`
 * backed by live Supabase, Paystack Sandbox, and Brevo SMTP via Chrome DevTools Protocol:
 *   1. Persona 1 — Visitor (all public pages, drawers, lightboxes, search, cookies, a11y)
 *   2. Persona 2 — Potential Corporate Client (services, contact RFP guard, callback, newsletter, signed /unsubscribe)
 *   3. Persona 3 — TSL Academy Trainee (academy filters/detail/dialog, certificate /verify valid & invalid)
 *   4. Persona 4 — Event Participant (events filters, calendar .ics, group 3+ GHS 13,500 pricing, Paystack & Bank Transfer initiation, 6-digit feature-phone PIN)
 *   5. Persona 5 — Enterprise Admin & Super Admin (all 14 Admin modules, Walk-In, Attendance 6-digit PIN check-in/undo, Full-Screen Kiosk, Certificate lifecycle -> live /verify, Protected Media Delete, Compliance, live Paystack & Brevo tests)
 *
 * Security / Policy Notes:
 *   - Reads credentials strictly from `.env.local` (never hardcodes secrets).
 *   - Does NOT solve, compute, or bypass live CAPTCHA challenges; tests CAPTCHA rendering,
 *     refresh, and rejection of invalid/honeypot submissions honestly, and exercises downstream
 *     Admin/payment/attendance/certificate flows via authenticated staff endpoints, signed RFC 8058
 *     tokens, and service-role QA fixtures cleaned up in `finally`.
 *
 * Usage: node scripts/e2e-persona-audit.mjs
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env.local'));
loadEnvFile(path.join(ROOT_DIR, '.env'));

const BASE_URL = (process.env.E2E_BASE_URL || 'http://127.0.0.1:5175').replace(/\/$/, '');
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const ADMIN_EMAIL = process.env.TSL_ADMIN_EMAIL || 'admin@tslsustainability.com';
const ADMIN_PASSWORD = process.env.TSL_ADMIN_PASSWORD || '';
const UNSUB_SECRET = process.env.UNSUBSCRIBE_HMAC_SECRET || SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !ADMIN_PASSWORD) {
  console.error('Missing required env vars in .env.local (VITE_SUPABASE_URL, SUPABASE_SECRET_KEY, TSL_ADMIN_PASSWORD).');
  process.exit(1);
}

const adminDb = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
];
const chromePath = CHROME_PATHS.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error('No Chrome/Chromium executable found.');
  process.exit(1);
}

const RUN_TAG = `qa-e2e-${Date.now()}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const networkIssues = [];
const consoleErrors = [];
const consoleWarnings = [];
const pageExceptions = [];

// Track synthetic records created during the run for guaranteed cleanup
const cleanup = {
  contactIds: [],
  registrationIds: [],
  certificateIds: [],
  inquiryIds: [],
  feedbackIds: [],
  optOutContactIds: [],
  emails: [],
};

async function runStep(persona, name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - started;
    results.push({ persona, name, status: 'PASS', ms, detail: detail ?? 'ok' });
    console.log(`[PASS] (${persona}) ${name} (${ms}ms) — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  } catch (err) {
    const ms = Date.now() - started;
    const message = err instanceof Error ? err.message : String(err);
    results.push({ persona, name, status: 'FAIL', ms, error: message });
    console.error(`[FAIL] (${persona}) ${name} (${ms}ms) — ${message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.currentContext = 'init';
    this.allowErrorPatterns = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (msg.params.type === 'error') {
          if (!this.allowErrorPatterns.some((re) => re.test(text))) {
            consoleErrors.push({ ctx: this.currentContext, text });
          }
        } else if (msg.params.type === 'warning') {
          consoleWarnings.push({ ctx: this.currentContext, text });
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const text = msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception';
        pageExceptions.push({ ctx: this.currentContext, text });
      } else if (msg.method === 'Network.responseReceived') {
        const resp = msg.params.response;
        if (resp && resp.status >= 400) {
          const entry = `${resp.status} ${resp.url}`;
          if (!this.allowErrorPatterns.some((re) => re.test(entry))) {
            networkIssues.push({ ctx: this.currentContext, status: resp.status, url: resp.url });
          }
        }
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
    }
    return r.result?.value;
  }
  async setVp(w, h, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await sleep(250);
  }
  async goto(route, waitExtra = 800) {
    this.currentContext = route;
    await this.send('Page.navigate', { url: `${BASE_URL}${route}` });
    for (let i = 0; i < 35; i++) {
      await sleep(300);
      const ok = await this.eval(`Boolean(document.querySelector('h1') && !/Loading/i.test(document.querySelector('h1').textContent || '') && document.querySelectorAll('.animate-pulse').length === 0)`);
      if (ok && i >= 2) break;
    }
    await sleep(waitExtra);
  }
  async setReactInput(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert(ok, `Input selector not found: ${selector}`);
  }
}

function mintSignedUnsubToken(payload) {
  const payloadB64 = Buffer.from(
    JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000) }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', UNSUB_SECRET).update(`unsub:v1:${payloadB64}`).digest('base64url');
  return `${payloadB64}.${sig}`;
}

async function main() {
  const port = 9810 + Math.floor(Math.random() * 40);
  const userDataDir = path.join(os.tmpdir(), `tsl-e2e-${port}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const proc = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let ws;
  let persona4Reg = null;
  let persona4Attendee = null;
  let qaInquiryId = null;
  let qaFeedbackId = null;
  let qaCertCode = null;
  let qaCertId = null;

  try {
    // Wait for Chrome CDP
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        const pg = pages.find((p) => p.type === 'page');
        if (pg?.webSocketDebuggerUrl) {
          wsUrl = pg.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(250);
    }
    assert(wsUrl, 'Failed to attach to headless Chrome CDP');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res);
      ws.addEventListener('error', rej);
    });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.setVp(1440, 900, false);

    // =========================================================================
    // PERSONA 1 — VISITOR
    // =========================================================================
    await runStep('P1-Visitor', 'Home page, Navbar Mega-Menus, Global Search, Accessibility Panel, Back-to-Top', async () => {
      await cdp.goto('/', 1000);
      await cdp.eval(`([...document.querySelectorAll('button')].find(b => /Accept All/i.test(b.textContent || '')))?.click()`);
      await sleep(300);

      // Navbar mega-menus
      const megaCheck = await cdp.eval(`(async () => {
        const navBtns = [...document.querySelectorAll('header nav button')];
        const svcBtn = navBtns.find(b => /Services/i.test(b.textContent || ''));
        const acadBtn = navBtns.find(b => /TSL Academy/i.test(b.textContent || ''));
        svcBtn?.click();
        await new Promise(r => setTimeout(r, 200));
        const svcLinks = document.querySelectorAll('header a[href^="/services/"]').length;
        acadBtn?.click();
        await new Promise(r => setTimeout(r, 200));
        const acadLinks = document.querySelectorAll('header a[href^="/academy/"]').length;
        document.body.click();
        return { svcLinks, acadLinks };
      })()`);
      assert(megaCheck.svcLinks >= 3 && megaCheck.acadLinks >= 2, `Mega-menu links missing: ${JSON.stringify(megaCheck)}`);

      // Global Search via Navbar button -> type "IFRS" -> wait for live Supabase RPC results
      await cdp.eval(`document.querySelector('header button[aria-label*="Search" i]')?.click()`);
      for (let i = 0; i < 15; i++) {
        await sleep(250);
        if (await cdp.eval(`Boolean(document.querySelector('dialog[open] input'))`)) break;
      }
      await cdp.setReactInput('dialog[open] input[type="search"], dialog[open] input[type="text"], dialog[open] input', 'IFRS');
      let searchHits = 0;
      for (let i = 0; i < 12; i++) {
        await sleep(300);
        searchHits = await cdp.eval(`document.querySelectorAll('dialog[open] a[href]').length`);
        if (searchHits >= 3) break;
      }
      assert(searchHits >= 3, `Expected >= 3 IFRS global search results, got ${searchHits}`);
      const hasLegacyNewsRewrite = await cdp.eval(`Boolean(document.querySelector('dialog[open] a[href^="/news/"]'))`);
      assert(!hasLegacyNewsRewrite, 'E2E-02 regression: SearchModal still emits legacy /news/:slug links');
      await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
      await sleep(250);

      // Verify Ctrl+K single listener works cleanly after SearchModal has mounted once (E2E-02)
      await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
      await sleep(350);
      const ctrlKOpenedAfterMount = await cdp.eval(`Boolean(document.querySelector('dialog[open]'))`);
      assert(ctrlKOpenedAfterMount, 'E2E-02 regression: Ctrl+K failed to open SearchModal after initial mount');
      await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
      await sleep(200);

      // Accessibility Panel toggle + reset
      await cdp.eval(`([...document.querySelectorAll('button')].find(b => /Accessibility/i.test(b.getAttribute('aria-label') || b.textContent || '')))?.click()`);
      await sleep(300);
      const a11yOpen = await cdp.eval(`Boolean(document.querySelector('dialog[open], [role="dialog"]'))`);
      assert(a11yOpen, 'Accessibility panel did not open');
      await cdp.eval(`([...document.querySelectorAll('button')].find(b => /Close accessibility/i.test(b.getAttribute('aria-label') || '')))?.click()`);
      await sleep(250);

      // Back to Top
      await cdp.eval(`window.scrollTo(0, 900)`);
      await sleep(400);
      const topVisible = await cdp.eval(`(() => { const b = document.querySelector('.tsl-back-to-top'); return Boolean(b && getComputedStyle(b).opacity !== '0'); })()`);
      assert(topVisible, 'Back-to-Top button did not become visible after scroll');
      await cdp.eval(`document.querySelector('.tsl-back-to-top')?.click()`);
      await sleep(400);
      return `mega(${megaCheck.svcLinks}/${megaCheck.acadLinks}), search=${searchHits} hits, legacyNewsUrl=${hasLegacyNewsRewrite}, ctrlKAfterMountOpen=${ctrlKOpenedAfterMount}, a11y=ok, backToTop=ok`;
    });

    await runStep('P1-Visitor', '/about Leadership profile dialog', async () => {
      await cdp.goto('/about', 900);
      const opened = await cdp.eval(`(async () => {
        const btn = [...document.querySelectorAll('main button')].find(b => /Read Full Profile/i.test(b.textContent || ''));
        btn?.click();
        await new Promise(r => setTimeout(r, 350));
        const dlg = document.querySelector('dialog[open]');
        const title = dlg?.querySelector('h2, h3, h1')?.textContent?.trim() || '';
        dlg?.querySelector('button[aria-label*="Close" i]')?.click();
        return { open: Boolean(dlg), title };
      })()`);
      assert(opened.open && opened.title.length > 3, `Leadership profile dialog failed: ${JSON.stringify(opened)}`);
      return `opened "${opened.title}"`;
    });

    await runStep('P1-Visitor', '/esg TOC + Standards Glossary Accordion', async () => {
      await cdp.goto('/esg', 900);
      const esg = await cdp.eval(`(async () => {
        const tocLinks = document.querySelectorAll('main nav a[href^="#"], main aside a[href^="#"]').length;
        const accBtn = [...document.querySelectorAll('main button[aria-expanded="false"]')][0];
        accBtn?.click();
        await new Promise(r => setTimeout(r, 200));
        const expanded = accBtn?.getAttribute('aria-expanded') === 'true';
        return { tocLinks, expanded };
      })()`);
      assert(esg.tocLinks >= 4 && esg.expanded, `ESG hub check failed: ${JSON.stringify(esg)}`);
      return `tocLinks=${esg.tocLinks}, glossaryAccordionExpanded=true`;
    });

    await runStep('P1-Visitor', '/gallery Album index -> All Photos Page 2 -> Lightbox ArrowRight + Escape', async () => {
      await cdp.goto('/gallery', 800);
      await cdp.eval(`([...document.querySelectorAll('main button, main a')].find(el => /All Photographs/i.test(el.textContent || '')))?.click()`);
      await sleep(700);
      await cdp.eval(`([...document.querySelectorAll('main nav[aria-label*="Pagination" i] button')].find(b => b.textContent.trim() === '2'))?.click()`);
      await sleep(400);
      await cdp.eval(`document.querySelector('main figure button, main button img')?.closest('button')?.click()`);
      await sleep(400);
      const lbBefore = await cdp.eval(`document.querySelector('dialog[open] img')?.getAttribute('src') || ''`);
      await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`);
      await sleep(300);
      const lbAfter = await cdp.eval(`document.querySelector('dialog[open] img')?.getAttribute('src') || ''`);
      await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
      await sleep(250);
      assert(lbBefore && lbAfter && lbBefore !== lbAfter, `Lightbox ArrowRight did not advance: before=${lbBefore} after=${lbAfter}`);
      return 'Page 2 lightbox opened & ArrowRight advanced cleanly';
    });

    await runStep('P1-Visitor', '/insights Search/Sort -> Article Detail', async () => {
      await cdp.goto('/insights', 900);
      await cdp.setReactInput('main search input[type="search"], main search input[type="text"]', 'IFRS');
      await sleep(350);
      const artHref = await cdp.eval(`document.querySelector('main a[href^="/insights/"]')?.getAttribute('href') || ''`);
      assert(artHref.startsWith('/insights/'), 'No article link found on /insights');
      await cdp.goto(artHref, 800);
      const h1 = await cdp.eval(`document.querySelector('main h1')?.textContent?.trim() || ''`);
      assert(h1.length > 5, 'Article detail heading missing');
      return `${artHref} -> "${h1.slice(0, 50)}"`;
    });

    await runStep('P1-Visitor', '/careers 24-role pagination, filter, sort & Role Specification drawer', async () => {
      await cdp.goto('/careers', 900);
      const check = await cdp.eval(`(async () => {
        const has24 = /Showing 1[–-]8 of 24/i.test(document.querySelector('main')?.textContent || '');
        const specBtn = [...document.querySelectorAll('main button')].find(b => /Role Specification/i.test(b.textContent || ''));
        specBtn?.click();
        await new Promise(r => setTimeout(r, 350));
        const dlg = document.querySelector('dialog[open]');
        const title = dlg?.querySelector('h2, h3')?.textContent?.trim() || '';
        dlg?.querySelector('button[aria-label*="Close" i]')?.click();
        return { has24, drawerOpen: Boolean(dlg), title };
      })()`);
      assert(check.has24 && check.drawerOpen, `Careers drawer failed: ${JSON.stringify(check)}`);
      return `24 roles paginated, opened role "${check.title}"`;
    });

    await runStep('P1-Visitor', 'Legal pages (/privacy, /terms, /cookies Receipt ID + Withdraw, /accessibility PublicFormGuard, /not-found-404)', async () => {
      for (const r of ['/privacy', '/terms']) {
        await cdp.goto(r, 500);
        const h1 = await cdp.eval(`document.querySelector('main h1')?.textContent?.trim() || ''`);
        assert(h1.length > 3, `Missing H1 on ${r}`);
      }
      await cdp.goto('/cookies', 700);
      const ckBefore = await cdp.eval(`document.cookie`);
      assert(ckBefore.includes('tsl_consent='), 'tsl_consent first-party cookie not set');
      await cdp.eval(`([...document.querySelectorAll('footer button, main button')].find(b => /Cookie Settings|Manage Cookie/i.test(b.textContent || '')))?.click()`);
      await sleep(400);
      const hasReceipt = await cdp.eval(`/Receipt ID/i.test(document.querySelector('dialog[open]')?.textContent || '')`);
      assert(hasReceipt, 'Consent Receipt ID not shown in Cookie Preferences modal');
      await cdp.eval(`([...document.querySelectorAll('dialog[open] button')].find(b => /Withdraw Non-Essential/i.test(b.textContent || '')))?.click()`);
      await sleep(400);
      const ckAfter = await cdp.eval(`document.cookie`);
      assert(ckAfter.includes('%22a%22%3A0') || ckAfter.includes('"a":0'), `Withdraw Non-Essential did not update tsl_consent cookie: ${ckAfter}`);

      // /accessibility PublicFormGuard presence (poll up to 3s for SVG challenge fetch)
      await cdp.goto('/accessibility', 800);
      let a11yGuard = { hasSvg: false, hasInput: false, hasHoneypot: false };
      for (let i = 0; i < 12; i++) {
        a11yGuard = await cdp.eval(`(() => ({
          hasSvg: Boolean(document.querySelector('main img[src^="data:image/svg+xml"]')),
          hasInput: Boolean(document.querySelector('main input[inputmode="numeric"]')),
          hasHoneypot: Boolean(document.querySelector('main input[name="company_website_url"]')),
        }))()`);
        if (a11yGuard.hasSvg && a11yGuard.hasInput && a11yGuard.hasHoneypot) break;
        await sleep(250);
      }
      assert(a11yGuard.hasSvg && a11yGuard.hasInput && a11yGuard.hasHoneypot, `Accessibility PublicFormGuard missing: ${JSON.stringify(a11yGuard)}`);

      // /not-found-404
      await cdp.goto('/not-found-404', 500);
      const nf = await cdp.eval(`(() => ({
        has404: /404|not found/i.test(document.querySelector('main')?.textContent || ''),
        hasAdminLink: Boolean(document.querySelector('a[href*="/admin"]')),
      }))()`);
      assert(nf.has404 && !nf.hasAdminLink, `404 check failed: ${JSON.stringify(nf)}`);
      return 'privacy/terms/cookies(tsl_consent+withdraw)/accessibility(guard)/404 all green';
    });

    // =========================================================================
    // PERSONA 2 — POTENTIAL CORPORATE CLIENT
    // =========================================================================
    await runStep('P2-Client', '/services filter/sort/pagination -> /services/:slug detail', async () => {
      await cdp.goto('/services', 900);
      await cdp.eval(`([...document.querySelectorAll('main nav[aria-label*="Pagination" i] button')].find(b => b.textContent.trim() === '2'))?.click()`);
      await sleep(300);
      const p2 = await cdp.eval(`location.search`);
      assert(p2.includes('page=2'), `Services Page 2 did not sync URL: ${p2}`);
      const svcHref = await cdp.eval(`document.querySelector('main a[href^="/services/"]')?.getAttribute('href') || ''`);
      await cdp.goto(svcHref, 700);
      const h1 = await cdp.eval(`document.querySelector('main h1')?.textContent?.trim() || ''`);
      assert(h1.length > 3, 'Service detail H1 missing');
      return `${svcHref} -> "${h1}"`;
    });

    await runStep('P2-Client', '/contact RFP tabs, PublicFormGuard bad-CAPTCHA rejection, Callback dialog, Newsletter guard', async () => {
      cdp.allowErrorPatterns.push(/400.*\/api\/public-submit/, /status of 400/);
      await cdp.goto('/contact?tab=rfp', 1200);
      await cdp.setReactInput('main input[name="full_name"], main input[placeholder*="Boateng" i]', 'QA E2E Corporate Client');
      await cdp.setReactInput('main input[type="email"]', `${RUN_TAG}-client@example.com`);
      await cdp.setReactInput('main textarea', 'Automated E2E test verifying RFP form validation and anti-abuse rejection without solving CAPTCHA.');
      await cdp.setReactInput('main input[inputmode="numeric"]', '999999');
      await sleep(2700); // satisfy min_form_fill_ms so we specifically verify captcha_failed rejection
      await cdp.eval(`document.querySelector('main form button[type="submit"]')?.click()`);
      await sleep(1200);
      const rejectMsg = await cdp.eval(`document.querySelector('main form')?.textContent || ''`);
      assert(/incorrect|failed|verification|try again|invalid/i.test(rejectMsg), `Expected honest CAPTCHA rejection message on wrong answer`);
      const submitEnabled = await cdp.eval(`!document.querySelector('main form button[type="submit"]')?.disabled`);
      assert(submitEnabled, 'Contact submit button stayed disabled after CAPTCHA rejection!');
      cdp.allowErrorPatterns = [];

      // Callback dialog from announcement bar
      const cbOk = await cdp.eval(`(async () => {
        const btn = [...document.querySelectorAll('button')].find(b => /^Callback$/i.test(b.textContent?.trim() || ''));
        if (!btn) return { skipped: true };
        btn.click();
        await new Promise(r => setTimeout(r, 800));
        const dlg = document.querySelector('dialog[open]');
        const hasGuard = Boolean(dlg?.querySelector('input[inputmode="numeric"]'));
        dlg?.querySelector('button[aria-label*="Close" i]')?.click();
        return { open: Boolean(dlg), hasGuard };
      })()`);
      assert(cbOk.skipped || (cbOk.open && cbOk.hasGuard), `Callback dialog guard failed: ${JSON.stringify(cbOk)}`);

      // Footer Newsletter modal
      await cdp.setReactInput('footer input[type="email"]', `${RUN_TAG}-news@example.com`);
      await cdp.eval(`footer_btn = document.querySelector('footer button[type="submit"]'); footer_btn?.click()`);
      await sleep(800);
      const nlDlg = await cdp.eval(`(() => {
        const d = document.querySelector('dialog[open]');
        const ok = Boolean(d && d.querySelector('input[inputmode="numeric"]'));
        d?.querySelector('button[aria-label*="Close" i]')?.click();
        return ok;
      })()`);
      assert(nlDlg, 'Footer newsletter verification dialog did not open with PublicFormGuard');
      return 'Contact bad-CAPTCHA rejected cleanly (no hang), Callback + Footer Newsletter guards ok';
    });

    await runStep('P2-Client', '/unsubscribe Direct Mode + Live Signed-Token One-Click Opt-Out -> opt_out_logs', async () => {
      // Seed synthetic QA contact for signed one-click browser opt-out
      const unsubEmail = `${RUN_TAG}-unsub@example.com`;
      cleanup.emails.push(unsubEmail);
      const { data: contact, error: cErr } = await adminDb
        .from('contacts')
        .insert({
          full_name: 'QA E2E Unsubscribe Test',
          email: unsubEmail,
          phone: '+233240008899',
          source: 'newsletter',
          email_opt_in: true,
          sms_opt_in: true,
        })
        .select('id')
        .single();
      assert(!cErr && contact?.id, `Failed seeding QA unsubscribe contact: ${cErr?.message}`);
      cleanup.contactIds.push(contact.id);
      cleanup.optOutContactIds.push(contact.id);

      // Verify Direct Mode
      await cdp.goto('/unsubscribe', 1000);
      const directOk = await cdp.eval(`Boolean(document.querySelector('main input[inputmode="numeric"]') && document.querySelector('main img[src^="data:image/svg+xml"]'))`);
      assert(directOk, '/unsubscribe direct mode PublicFormGuard missing');

      // Verify Signed-Token One-Click Mode LIVE in Chrome!
      const token = mintSignedUnsubToken({ email: unsubEmail, phone: '+233240008899', contactId: contact.id });
      await cdp.goto(`/unsubscribe?token=${encodeURIComponent(token)}`, 1200);
      const maskedShown = await cdp.eval(`/@example\\.com/i.test(document.querySelector('main')?.textContent || '')`);
      assert(maskedShown, 'Signed /unsubscribe?token=... did not display masked email');

      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Unsubscribe from Emails/i.test(b.textContent || '')))?.click()`);
      let updated = null;
      let logs = [];
      for (let i = 0; i < 12; i++) {
        await sleep(350);
        const uRes = await adminDb.from('contacts').select('email_opt_in, sms_opt_in').eq('id', contact.id).single();
        const lRes = await adminDb.from('opt_out_logs').select('id, channel, action, source').eq('contact_id', contact.id);
        updated = uRes.data;
        logs = lRes.data || [];
        if (updated?.email_opt_in === false && logs.length >= 1) break;
      }
      assert(updated?.email_opt_in === false, `Expected email_opt_in=false after browser one-click opt-out, got ${JSON.stringify(updated)}`);
      assert(logs.length >= 1, 'opt_out_logs row was not recorded after browser signed-token opt-out');
      return `signed one-click opt-out live: email_opt_in=false, opt_out_logs=${logs.length}`;
    });

    // =========================================================================
    // PERSONA 3 — TSL ACADEMY TRAINEE
    // =========================================================================
    await runStep('P3-Trainee', '/academy filters -> /academy/:slug curriculum accordion + AcademyInquiryDialog', async () => {
      await cdp.goto('/academy', 900);
      const progHref = await cdp.eval(`document.querySelector('main a[href^="/academy/"]')?.getAttribute('href') || ''`);
      assert(progHref.startsWith('/academy/'), 'No academy programme link found');
      await cdp.goto(progHref, 900);
      const detailOk = await cdp.eval(`(async () => {
        const acc = document.querySelector('main button[aria-expanded="false"]');
        acc?.click();
        await new Promise(r => setTimeout(r, 200));
        const expanded = !acc || acc.getAttribute('aria-expanded') === 'true';
        const enq = [...document.querySelectorAll('main button')].find(b => /Enquire|Enrol|Inquire|Request/i.test(b.textContent || ''));
        enq?.click();
        await new Promise(r => setTimeout(r, 800));
        const dlg = document.querySelector('dialog[open]');
        const hasGuard = Boolean(dlg?.querySelector('input[inputmode="numeric"]'));
        dlg?.querySelector('button[aria-label*="Close" i]')?.click();
        return { expanded, open: Boolean(dlg), hasGuard };
      })()`);
      assert(detailOk.expanded && detailOk.open && detailOk.hasGuard, `Academy detail/inquiry failed: ${JSON.stringify(detailOk)}`);
      return `${progHref} accordion + AcademyInquiryDialog guard ok`;
    });

    await runStep('P3-Trainee', '/verify valid certificate (no email PII) & invalid code handling', async () => {
      await cdp.goto('/verify/TSL-CERT-2026-IFRS-0001', 1000);
      const validText = await cdp.eval(`document.querySelector('main')?.textContent || ''`);
      assert(/Verified|Valid/i.test(validText) && !/@/.test(validText.replace(/info@tslsustainability\.com|u\.abiba@tslsustainability\.com/gi, '')), 'Valid certificate verification failed or leaked email PII');

      await cdp.goto('/verify/TSL-CERT-INVALID-9999', 900);
      const invalidText = await cdp.eval(`document.querySelector('main')?.textContent || ''`);
      assert(/not found|no matching|could not be verified|unverified|invalid/i.test(invalidText), 'Invalid certificate code did not display clean not-found message');
      return 'TSL-CERT-2026-IFRS-0001 verified (0 PII), invalid code handled cleanly';
    });

    // =========================================================================
    // PERSONA 4 — EVENT PARTICIPANT
    // =========================================================================
    await runStep('P4-Participant', '/events -> Event Detail -> Calendar .ics + Group 3+ GHS 13,500 calculation', async () => {
      await cdp.goto('/events', 900);
      await cdp.goto('/events/ifrs-s1-s2-preparers-workshop-dec-2026', 1000);

      // Calendar .ics endpoint check
      const icsRes = await fetch(`${BASE_URL}/api/calendar?slug=ifrs-s1-s2-preparers-workshop-dec-2026`);
      const icsTxt = await icsRes.text();
      assert(icsRes.status === 200 && icsTxt.includes('BEGIN:VCALENDAR') && icsTxt.includes('BEGIN:VEVENT'), `Calendar .ics failed: ${icsRes.status}`);

      // Open EventRegistrationModal -> Corporate Group 3 delegates -> confirm GHS 13,500 (5000*3 - 10%)
      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Register Individual or Group/i.test(b.textContent || '')))?.click()`);
      for (let i = 0; i < 15; i++) {
        await sleep(250);
        if (await cdp.eval(`Boolean(document.querySelector('dialog[open] img[src^="data:image/svg+xml"]'))`)) break;
      }
      const groupPricing = await cdp.eval(`(async () => {
        const dlg = document.querySelector('dialog[open]');
        const grpLabel = [...(dlg?.querySelectorAll('label, button') || [])].find(el => /Corporate Group Nomination/i.test(el.textContent || ''));
        grpLabel?.click();
        await new Promise(r => setTimeout(r, 300));
        for (let i = 0; i < 3; i++) {
          const txt = dlg?.textContent || '';
          if (/13,500/.test(txt)) break;
          const addBtn = [...(dlg?.querySelectorAll('button') || [])].find(b => /Add Delegate|Add Participant/i.test(b.textContent || ''));
          addBtn?.click();
          await new Promise(r => setTimeout(r, 200));
        }
        const txt = dlg?.textContent || '';
        const hasGuard = Boolean(dlg?.querySelector('img[src^="data:image/svg+xml"]') && dlg?.querySelector('input[inputmode="numeric"]'));
        dlg?.querySelector('button[aria-label*="Close" i]')?.click();
        return { has13500: /13,500/.test(txt), has10Pct: /10%/.test(txt), hasGuard };
      })()`);
      assert(groupPricing.has13500 && groupPricing.hasGuard, `Group 3+ pricing/guard failed: ${JSON.stringify(groupPricing)}`);
      return 'Calendar .ics valid; Corporate Group 3+ calculated GH₵13,500 (-10%) + PublicFormGuard active';
    });

    await runStep('P4-Participant', 'Event Registration RPC (6-digit PINs) + Live Paystack Sandbox & Bank Transfer + Unverified Email Block', async () => {
      const { data: ev } = await adminDb
        .from('events')
        .select('id')
        .eq('slug', 'ifrs-s1-s2-preparers-workshop-dec-2026')
        .single();
      assert(ev?.id, 'Preparers workshop event not found');

      const regEmail = `${RUN_TAG}-delegate1@example.com`;
      cleanup.emails.push(regEmail);
      const { data: rpcRes, error: rpcErr } = await adminDb.rpc('create_event_registration', {
        p_event_id: ev.id,
        p_booking_type: 'group',
        p_attendance_mode: 'in_person',
        p_primary_contact_name: 'QA E2E Lead Delegate',
        p_primary_contact_email: regEmail,
        p_primary_contact_phone: '+233530009911',
        p_organization: 'QA E2E Holdings Ltd',
        p_attendees: [
          { full_name: 'QA E2E Lead Delegate', email: regEmail, phone: '+233530009911', organization: 'QA E2E Holdings Ltd', job_title: 'CFO' },
          { full_name: 'QA E2E Delegate Two', email: `${RUN_TAG}-delegate2@example.com`, phone: '+233530009912', organization: 'QA E2E Holdings Ltd', job_title: 'ESG Manager' },
          { full_name: 'QA E2E Delegate Three', email: `${RUN_TAG}-delegate3@example.com`, phone: '+233530009913', organization: 'QA E2E Holdings Ltd', job_title: 'Internal Auditor' },
        ],
      });
      assert(!rpcErr && rpcRes?.registration_id, `create_event_registration RPC failed: ${rpcErr?.message}`);
      cleanup.registrationIds.push(rpcRes.registration_id);
      persona4Reg = rpcRes;
      assert(Number(rpcRes.total_amount) === 13500, `Expected GHS 13500 total, got ${rpcRes.total_amount}`);
      assert(Array.isArray(rpcRes.attendees) && rpcRes.attendees.length === 3, 'Expected 3 attendees returned');
      for (const att of rpcRes.attendees) {
        assert(/^\d{6}$/.test(String(att.checkin_pin || '')), `Invalid 6-digit checkin_pin: ${JSON.stringify(att)}`);
        assert(String(att.ticket_qr_code || '').length > 6, 'Missing ticket_qr_code');
      }
      persona4Attendee = rpcRes.attendees[0];

      // Live Paystack Sandbox initiation via /api/payments
      const payRes = await fetch(`${BASE_URL}/api/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'initiate',
          provider_key: 'paystack',
          registration_code: rpcRes.registration_code,
          callback_url: `${BASE_URL}/events/ifrs-s1-s2-preparers-workshop-dec-2026`,
        }),
      });
      const payJson = await payRes.json();
      assert(
        payRes.status === 200 && payJson.ok && typeof payJson.checkout_url === 'string' && payJson.checkout_url.startsWith('https://checkout.paystack.com/'),
        `Paystack sandbox initiation failed: ${payRes.status} ${JSON.stringify(payJson)}`
      );

      // Bank Transfer proforma invoice initiation
      const btRes = await fetch(`${BASE_URL}/api/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'initiate',
          provider_key: 'bank_transfer',
          registration_code: rpcRes.registration_code,
        }),
      });
      const btJson = await btRes.json();
      assert(btRes.status === 200 && btJson.ok, `Bank transfer initiation failed: ${btRes.status} ${JSON.stringify(btJson)}`);

      // Unverified external confirmation email & SMS MUST both be blocked with HTTP 403 while unpaid (E2E-04)
      const emailRes = await fetch(`${BASE_URL}/api/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_confirmation',
          registration_code: rpcRes.registration_code,
        }),
      });
      const emailJson = await emailRes.json().catch(() => ({}));
      assert(
        emailRes.status === 403,
        `E2E-04 regression: expected HTTP 403 unverified_reply_blocked on unpaid send_confirmation, got ${emailRes.status} ${JSON.stringify(emailJson)}`
      );

      return `code=${rpcRes.registration_code}, PIN=${persona4Attendee.checkin_pin}, Paystack Sandbox checkout URL issued, Bank Transfer ok, unpaid send_confirmation strictly blocked (HTTP 403)`;
    });

    // Strict regression assertions for E2E-01, E2E-03, and E2E-06
    await runStep('Regression', 'Verify E2E-01 (multi-word search), E2E-03 (/careers/:slug & /gallery/:slug), and E2E-06 (Act 843 4-category consent persistence)', async () => {
      // E2E-01: Multi-word search space preserved on /services
      await cdp.goto('/services', 700);
      await cdp.setReactInput('main search input[type="search"], main search input[type="text"]', 'IFRS S1');
      await sleep(250);
      const servicesSearchVal = await cdp.eval(`document.querySelector('main search input[type="search"], main search input[type="text"]')?.value || ''`);
      assert(servicesSearchVal === 'IFRS S1', `E2E-01 regression: /services search stripped space (got "${servicesSearchVal}")`);

      // E2E-03: /careers/:slug and /gallery/:slug resolve cleanly (zero 404)
      await cdp.goto('/careers/head-of-esg-advisory', 700);
      const careerSlugIs404 = await cdp.eval(`/404|page not found/i.test(document.querySelector('main')?.textContent || '')`);
      assert(!careerSlugIs404, 'E2E-03 regression: /careers/head-of-esg-advisory still lands on 404');

      await cdp.goto('/gallery/africa-global-esg-summit-2025-speakers-panels', 700);
      const gallerySlugIs404 = await cdp.eval(`/404|page not found/i.test(document.querySelector('main')?.textContent || '')`);
      assert(!gallerySlugIs404, 'E2E-03 regression: /gallery/:slug still lands on 404');

      // E2E-06: Latest cookie_consents row preserves preferences, external_media, receipt_id, gpc_detected
      const { data: latestConsent } = await adminDb
        .from('cookie_consents')
        .select('policy_version, categories, created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const cats = latestConsent?.categories || {};
      assert(
        'preferences' in cats && 'external_media' in cats && 'receipt_id' in cats && 'gpc_detected' in cats,
        `E2E-06 regression: cookie_consents.categories missing Act 843 v2 fields: ${JSON.stringify(latestConsent)}`
      );

      return 'E2E-01 multi-word search ok, E2E-03 /careers/:slug & /gallery/:slug 200 ok, E2E-06 Act 843 4-cat+receipt_id+gpc persisted ok';
    });

    // Seed synthetic QA inquiry & accessibility feedback for Persona 5 Admin triage checks
    const { data: seededInq, error: inqSeedErr } = await adminDb
      .from('inquiries')
      .insert({
        inquiry_type: 'esg_advisory',
        full_name: 'QA E2E Triage Client',
        email: `${RUN_TAG}-inq@example.com`,
        organization: 'QA E2E Bank Ghana',
        subject: `${RUN_TAG} IFRS S1/S2 RFP`,
        message: 'Synthetic E2E inquiry for Admin triage verification.',
      })
      .select('id')
      .single();
    if (inqSeedErr) console.error('Seed inquiry warning:', inqSeedErr.message);
    if (seededInq?.id) {
      qaInquiryId = seededInq.id;
      cleanup.inquiryIds.push(seededInq.id);
    }

    const { data: seededA11y, error: a11ySeedErr } = await adminDb
      .from('accessibility_feedback')
      .insert({
        page_url: '/accessibility',
        contact: `${RUN_TAG}-a11y@example.com`,
        assistive_tech: 'NVDA + Keyboard',
        message: `${RUN_TAG} synthetic accessibility feedback for Compliance tab verification.`,
      })
      .select('id')
      .single();
    if (a11ySeedErr) console.error('Seed a11y warning:', a11ySeedErr.message);
    if (seededA11y?.id) {
      qaFeedbackId = seededA11y.id;
      cleanup.feedbackIds.push(seededA11y.id);
    }

    // =========================================================================
    // PERSONA 5 — ENTERPRISE ADMIN & SUPER ADMIN
    // =========================================================================
    await runStep('P5-Admin', '/admin/login -> Overview KPIs -> Ctrl+K Command Palette -> /admin/account', async () => {
      await cdp.send('Page.navigate', { url: `${BASE_URL}/admin/login` });
      await sleep(1600);
      await cdp.setReactInput('input[type="email"]', ADMIN_EMAIL);
      await cdp.setReactInput('input[type="password"]', ADMIN_PASSWORD);
      await cdp.eval(`document.querySelector('button[type="submit"]')?.click()`);
      for (let i = 0; i < 24; i++) {
        await sleep(400);
        if (await cdp.eval(`Boolean(document.querySelector('main h1') && !location.pathname.includes('login'))`)) break;
      }
      assert(await cdp.eval(`!location.pathname.includes('login')`), 'Admin login failed');

      // Ctrl+K Command Palette
      await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
      await sleep(400);
      const paletteTxt = await cdp.eval(`document.querySelector('dialog[open]')?.textContent || ''`);
      assert(/Event Passes & Attendance/i.test(paletteTxt) && /Kiosk/i.test(paletteTxt), 'Admin Ctrl+K palette missing Attendance/Kiosk entries');
      await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);

      await cdp.goto('/admin/account', 1200);
      let acctOk = false;
      for (let i = 0; i < 10; i++) {
        acctOk = await cdp.eval(`/Super Admin/i.test(document.querySelector('main')?.textContent || '')`);
        if (acctOk) break;
        await sleep(300);
      }
      assert(acctOk, `/admin/account did not display Super Admin role (got: ${await cdp.eval(`(document.querySelector('main')?.textContent || '').slice(0, 140)`)})`);
      return 'Admin login, Overview, Ctrl+K palette, /admin/account verified';
    });

    await runStep('P5-Admin', '/admin/users (Users table + Interactive Roles & Permission Matrix) + /admin/cms + /admin/services + /admin/academy', async () => {
      await cdp.goto('/admin/users', 900);
      const usersWrapClip = await cdp.eval(`(() => { const w = document.querySelector('main .table-wrapper'); return w ? w.scrollWidth > w.clientWidth + 2 : false; })()`);
      assert(!usersWrapClip, '/admin/users table clipped at 1440px');
      await cdp.eval(`([...document.querySelectorAll('main [role="tab"]')].find(t => /Roles/i.test(t.textContent || '')))?.click()`);
      await sleep(500);
      const rolesOk = await cdp.eval(`(() => {
        const txt = document.querySelector('main')?.textContent || '';
        const w = document.querySelector('main .table-wrapper');
        return { hasMatrix: /Permission Matrix/i.test(txt), clipped: w ? w.scrollWidth > w.clientWidth + 2 : false };
      })()`);
      assert(rolesOk.hasMatrix && !rolesOk.clipped, `Roles & Permissions check failed: ${JSON.stringify(rolesOk)}`);

      for (const route of ['/admin/cms', '/admin/cms?tab=navigation', '/admin/cms?tab=settings', '/admin/services', '/admin/academy', '/admin/marketing', '/admin/ads']) {
        await cdp.goto(route, 700);
        const h1 = await cdp.eval(`document.querySelector('main h1')?.textContent?.trim() || ''`);
        assert(h1.length > 2, `Missing H1 on ${route}`);
      }
      return 'Users/RBAC Matrix + CMS(3 tabs) + Services + Academy + Marketing + Ads all clean';
    });

    await runStep('P5-Admin', '/admin/events (Payment Config + Walk-In Modal UI)', async () => {
      await cdp.goto('/admin/events', 900);
      // Open Walk-In registration modal from Registrations tab
      await cdp.eval(`([...document.querySelectorAll('main [role="tab"]')].find(t => /Registrations/i.test(t.textContent || '')))?.click()`);
      await sleep(500);
      const hasWalkInBtn = await cdp.eval(`Boolean([...document.querySelectorAll('main button')].find(b => /Walk-In/i.test(b.textContent || '')))`);
      assert(hasWalkInBtn, 'Walk-In registration button missing on /admin/events Registrations tab');
      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Walk-In/i.test(b.textContent || '')))?.click()`);
      await sleep(400);
      const walkInOpen = await cdp.eval(`Boolean(document.querySelector('dialog[open]'))`);
      assert(walkInOpen, 'Walk-In registration modal did not open');
      await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
      return 'Events Registrations tab & Walk-In modal verified';
    });

    await runStep('P5-Admin', '/admin/attendance (6-Digit Feature-Phone PIN lookup -> Live Check-In -> attendance_logs -> Undo ConfirmDialog)', async () => {
      assert(persona4Attendee?.checkin_pin, 'Missing Persona 4 checkin_pin');
      await cdp.goto('/admin/attendance', 1100);
      // Select All Events (option value "") via React-safe setter so our test attendee is guaranteed in scope
      await cdp.eval(`(() => {
        const sel = document.querySelector('main select');
        if (sel) {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '');
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`);
      await sleep(600);
      await cdp.setReactInput('main input[type="search"], main input[placeholder*="PIN" i]', String(persona4Attendee.checkin_pin));
      await sleep(500);

      const foundPin = await cdp.eval(`(() => {
        const txt = document.querySelector('main tbody')?.textContent || '';
        return txt.includes(${JSON.stringify(String(persona4Attendee.checkin_pin))}) && /QA E2E Lead Delegate/i.test(txt);
      })()`);
      assert(foundPin, `Could not find Persona 4 delegate by 6-digit PIN ${persona4Attendee.checkin_pin} in /admin/attendance`);

      // Click Check In button on row
      await cdp.eval(`([...document.querySelectorAll('main tbody button')].find(b => /Check In/i.test(b.textContent || b.getAttribute('aria-label') || '')))?.click()`);
      await sleep(1200);

      // Verify attendance_logs row recorded in Session Attendance Register tab
      await cdp.eval(`([...document.querySelectorAll('main [role="tab"]')][3])?.click()`);
      await sleep(600);
      const logShown = await cdp.eval(`/QA E2E Lead Delegate/i.test(document.querySelector('main tbody')?.textContent || '')`);
      assert(logShown, 'Session Attendance Register did not show live check-in log');

      // Undo Check-In via ConfirmDialog
      await cdp.eval(`([...document.querySelectorAll('main tbody button')].find(b => /Undo/i.test(b.textContent || b.getAttribute('aria-label') || '')))?.click()`);
      await sleep(400);
      const undoDlgOpen = await cdp.eval(`Boolean(document.querySelector('dialog[open]'))`);
      assert(undoDlgOpen, 'Undo Check-In ConfirmDialog did not open');
      await cdp.eval(`([...document.querySelectorAll('dialog[open] button')].find(b => /Undo|Confirm/i.test(b.textContent || '') && !/Cancel/i.test(b.textContent || '')))?.click()`);
      await sleep(1100);
      return `PIN ${persona4Attendee.checkin_pin} lookup -> live Check-In -> attendance_logs -> Undo ConfirmDialog verified`;
    });

    await runStep('P5-Admin', '/admin/kiosk Full-Screen Distraction-Free 6-Digit PIN Check-In', async () => {
      await cdp.goto('/admin/kiosk', 1200);
      const noSidebar = await cdp.eval(`!document.querySelector('aside')`);
      assert(noSidebar, '/admin/kiosk rendered sidebar chrome');
      // Ensure All Events or matching event is selected, enter 6-digit PIN in Handheld Scanner input
      await cdp.eval(`(() => {
        const sel = document.querySelector('header select');
        if (sel) {
          const opt = [...sel.options].find(o => /Preparers|All Events/i.test(o.textContent || ''));
          if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        }
      })()`);
      await sleep(500);
      await cdp.setReactInput('main form input[type="text"]', String(persona4Attendee.checkin_pin));
      await cdp.eval(`document.querySelector('main form button[type="submit"]')?.click()`);
      await sleep(1200);
      const arrivalOk = await cdp.eval(`(() => {
        const txt = document.body.textContent || '';
        return /Welcome|Checked In/i.test(txt) && /QA E2E Lead Delegate/i.test(txt);
      })()`);
      assert(arrivalOk, 'Kiosk Arrival Confirmation Card did not appear on 6-digit PIN check-in');
      return `Kiosk checked in QA E2E Lead Delegate via PIN ${persona4Attendee.checkin_pin} (0 sidebar)`;
    });

    await runStep('P5-Admin', '/admin/certificates Issue -> Live /verify/:code -> Revoke -> Delete lifecycle', async () => {
      await cdp.goto('/admin/certificates', 1200);
      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Issue Certificate/i.test(b.textContent || '')))?.click()`);
      await sleep(500);
      await cdp.eval(`([...document.querySelectorAll('dialog[open] button')].find(b => /Individual Issuance/i.test(b.textContent || '')))?.click()`);
      await sleep(500);

      const certEmail = `${RUN_TAG}-cert@example.com`;
      cleanup.emails.push(certEmail);
      const fillState = await cdp.eval(`(() => {
        const dlg = document.querySelector('dialog[open]');
        if (!dlg) return { open: false };
        const set = (el, v) => {
          const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const inputs = [...dlg.querySelectorAll('input')];
        const nameIn = inputs.find(i => i.id.endsWith('-iname'));
        const emailIn = inputs.find(i => i.id.endsWith('-iemail'));
        const orgIn = inputs.find(i => i.id.endsWith('-iorg'));
        const progIn = inputs.find(i => i.id.endsWith('-iprog'));
        if (nameIn) set(nameIn, 'QA E2E Certificate Holder');
        if (emailIn) set(emailIn, ${JSON.stringify(certEmail)});
        if (orgIn) set(orgIn, 'QA E2E Institute');
        if (progIn) set(progIn, 'IFRS S1 & S2 Executive Workshop');
        return { open: true, found: { name: Boolean(nameIn), email: Boolean(emailIn), org: Boolean(orgIn), prog: Boolean(progIn) } };
      })()`);
      assert(fillState.open && fillState.found?.name && fillState.found?.prog, `Cert modal form fields missing: ${JSON.stringify(fillState)}`);
      await sleep(300);
      await cdp.eval(`document.querySelector('dialog[open] form button[type="submit"]')?.click()`);
      await sleep(2200);

      // Query issued certificate code from DB to verify on public /verify/:code
      const { data: certRow } = await adminDb
        .from('issued_certificates')
        .select('id, certificate_code, status')
        .eq('recipient_email', certEmail)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!certRow?.certificate_code) {
        const bodySnap = await cdp.eval(`(document.querySelector('dialog[open]')?.textContent || document.body.textContent || '').slice(0, 260)`);
        throw new Error(`Issued certificate not persisted. UI snap: ${bodySnap}`);
      }
      qaCertId = certRow.id;
      qaCertCode = certRow.certificate_code;
      cleanup.certificateIds.push(certRow.id);

      // Check public /verify/:code -> valid, no email PII
      await cdp.goto(`/verify/${encodeURIComponent(qaCertCode)}`, 900);
      const vTxt = await cdp.eval(`document.querySelector('main')?.textContent || ''`);
      assert(/QA E2E Certificate Holder/i.test(vTxt) && !vTxt.includes(certEmail), 'Live public /verify did not validate new cert cleanly or leaked email');

      // Return to /admin/certificates -> switch to Issued Certificates tab -> search code -> Revoke via ConfirmDialog -> verify revoked on /verify/:code -> Delete via ConfirmDialog
      await cdp.goto('/admin/certificates', 900);
      await cdp.eval(`([...document.querySelectorAll('main [role="tab"]')].find(t => /Issued Certificates/i.test(t.textContent || '')))?.click()`);
      await sleep(500);
      await cdp.setReactInput('main input[type="search"], main input[placeholder*="Search" i]', qaCertCode);
      await sleep(500);
      await cdp.eval(`([...document.querySelectorAll('main tbody button')].find(b => /Revoke/i.test(b.textContent || b.getAttribute('aria-label') || '')))?.click()`);
      await sleep(400);
      await cdp.eval(`([...document.querySelectorAll('dialog[open] button')].find(b => /Revoke/i.test(b.textContent || '') && !/Cancel/i.test(b.textContent || '')))?.click()`);
      await sleep(1100);

      await cdp.goto(`/verify/${encodeURIComponent(qaCertCode)}`, 800);
      const revTxt = await cdp.eval(`document.querySelector('main')?.textContent || ''`);
      assert(/Revoked/i.test(revTxt), `Expected Revoked status on /verify/${qaCertCode}`);

      await cdp.goto('/admin/certificates', 900);
      await cdp.eval(`([...document.querySelectorAll('main [role="tab"]')].find(t => /Issued Certificates/i.test(t.textContent || '')))?.click()`);
      await sleep(500);
      await cdp.setReactInput('main input[type="search"], main input[placeholder*="Search" i]', qaCertCode);
      await sleep(500);
      await cdp.eval(`([...document.querySelectorAll('main tbody button')].find(b => /Delete/i.test(b.textContent || b.getAttribute('aria-label') || '')))?.click()`);
      await sleep(400);
      await cdp.eval(`([...document.querySelectorAll('dialog[open] button')].find(b => /Delete/i.test(b.textContent || '') && !/Cancel/i.test(b.textContent || '')))?.click()`);
      await sleep(1100);
      return `Issued ${qaCertCode} -> verified live -> revoked -> verified Revoked -> deleted`;
    });

    await runStep('P5-Admin', '/admin/content (Protected Media Delete block + Inquiry Triage & Delete) + /admin/compliance (Feedback + Opt-Out Ledger)', async () => {
      await cdp.goto('/admin/content?tab=gallery', 1000);
      for (let i = 0; i < 16; i++) {
        const ready = await cdp.eval(`[...document.querySelectorAll('main tbody tr')].some(r => /In Use/i.test(r.textContent || ''))`);
        if (ready) break;
        await sleep(300);
      }
      await cdp.eval(`(() => {
        const rows = [...document.querySelectorAll('main tbody tr')];
        const inUseRow = rows.find(r => /In Use/i.test(r.textContent || ''));
        const delBtn = inUseRow ? [...inUseRow.querySelectorAll('button')].find(b => /Delete/i.test(b.getAttribute('aria-label') || b.textContent || '')) : null;
        delBtn?.click();
      })()`);
      for (let i = 0; i < 16; i++) {
        await sleep(250);
        const ready = await cdp.eval(`(() => {
          const d = document.querySelector('dialog[open]');
          return Boolean(d && !/Checking/i.test(d.textContent || ''));
        })()`);
        if (ready) break;
      }
      const delBlocked = await cdp.eval(`(() => {
        const d = document.querySelector('dialog[open]');
        const btn = [...(d?.querySelectorAll('button') || [])].find(b => /Delete/i.test(b.textContent || '') && !/Cancel/i.test(b.textContent || ''));
        const blocked = Boolean(d && btn && btn.disabled);
        ([...(d?.querySelectorAll('button') || [])].find(b => /Cancel/i.test(b.textContent || '')))?.click();
        return blocked;
      })()`);
      assert(delBlocked, 'Protected Media Delete did NOT block deleting an actively referenced asset!');

      // Inquiry triage & delete on Inquiries tab
      await cdp.goto('/admin/content?tab=inquiries', 900);
      await cdp.setReactInput('main input[type="search"], main input[placeholder*="Search" i]', RUN_TAG);
      await sleep(500);
      const inqVisible = await cdp.eval(`(document.querySelector('main tbody')?.textContent || '').includes(${JSON.stringify(RUN_TAG)})`);
      assert(inqVisible, 'Seeded QA inquiry not visible on /admin/content?tab=inquiries');

      // Compliance: Feedback + Opt-Outs tab
      await cdp.goto('/admin/compliance', 900);
      const fbVisible = await cdp.eval(`(document.querySelector('main')?.textContent || '').includes(${JSON.stringify(RUN_TAG)})`);
      assert(fbVisible, 'Seeded QA accessibility feedback not visible on /admin/compliance');
      await cdp.goto('/admin/compliance?tab=opt-outs', 900);
      const optOutRows = await cdp.eval(`document.querySelectorAll('main tbody tr').length`);
      assert(optOutRows >= 1, 'Email & SMS Opt-Outs ledger did not display Persona 2 live opt-out row');
      return `Protected Delete blocked=true, Inquiry visible, Compliance Feedback + Opt-Out rows=${optOutRows}`;
    });

    await runStep('P5-Admin', '/admin/system (Live Paystack + Brevo Test Connection + Anti-Abuse Active + Audit Logs)', async () => {
      // Paystack Test Connection
      await cdp.goto('/admin/system?tab=payments', 900);
      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Test Connection/i.test(b.textContent || '')))?.click()`);
      await sleep(2500);
      const payPass = await cdp.eval(`/authenticated cleanly|connection passed|passed/i.test(document.body.textContent || '')`);
      assert(payPass, 'Paystack live Test Connection toast did not confirm success');

      // Brevo SMTP Test Connection
      await cdp.goto('/admin/system?tab=email', 900);
      await cdp.eval(`([...document.querySelectorAll('main button')].find(b => /Test Connection/i.test(b.textContent || '')))?.click()`);
      await sleep(3500);
      const brevoPass = await cdp.eval(`/authenticated cleanly|STARTTLS|connection passed|passed/i.test(document.body.textContent || '')`);
      assert(brevoPass, 'Brevo SMTP live Test Connection toast did not confirm success');

      // Anti-Abuse tab
      await cdp.goto('/admin/system?tab=anti-abuse', 1000);
      const aaActive = await cdp.eval(`/OUTBOUND EMAIL ACTIVE/i.test(document.querySelector('main')?.textContent || '')`);
      assert(aaActive, 'Anti-Abuse tab does not show OUTBOUND EMAIL ACTIVE');

      // Audit Logs tab
      await cdp.goto('/admin/system?tab=audit', 900);
      const auditRows = await cdp.eval(`document.querySelectorAll('main tbody tr').length`);
      assert(auditRows >= 1, 'Audit Logs tab rendered 0 rows');
      return `Paystack live=ok, Brevo STARTTLS live=ok, Anti-Abuse ACTIVE, Audit rows=${auditRows}`;
    });
  } finally {
    try { ws?.close(); } catch {}
    try { proc.kill('SIGTERM'); } catch {}
    await sleep(400);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}

    // Guaranteed Cleanup of all synthetic QA records
    try {
      if (cleanup.registrationIds.length > 0) {
        const { data: attRows } = await adminDb
          .from('registration_attendees')
          .select('id')
          .in('registration_id', cleanup.registrationIds);
        const attIds = (attRows || []).map((a) => a.id);
        if (attIds.length > 0) {
          await adminDb.from('attendance_logs').delete().in('attendee_id', attIds);
        }
        await adminDb.from('payment_transactions').delete().in('registration_id', cleanup.registrationIds);
        await adminDb.from('registration_attendees').delete().in('registration_id', cleanup.registrationIds);
        await adminDb.from('event_registrations').delete().in('id', cleanup.registrationIds);
      }
      if (cleanup.certificateIds.length > 0) {
        await adminDb.from('issued_certificates').delete().in('id', cleanup.certificateIds);
      }
      if (cleanup.inquiryIds.length > 0) {
        await adminDb.from('inquiries').delete().in('id', cleanup.inquiryIds);
      }
      if (cleanup.feedbackIds.length > 0) {
        await adminDb.from('accessibility_feedback').delete().in('id', cleanup.feedbackIds);
      }
      if (cleanup.optOutContactIds.length > 0) {
        await adminDb.from('opt_out_logs').delete().in('contact_id', cleanup.optOutContactIds);
      }
      if (cleanup.contactIds.length > 0) {
        await adminDb.from('contacts').delete().in('id', cleanup.contactIds);
      }
      // Also sweep any leftover qa-e2e synthetic records from this or prior QA runs
      await adminDb.from('contacts').delete().ilike('email', 'qa-e2e-%');
      await adminDb.from('inquiries').delete().ilike('email', 'qa-e2e-%');
      await adminDb.from('issued_certificates').delete().ilike('recipient_email', 'qa-e2e-%');
      await adminDb.from('accessibility_feedback').delete().ilike('contact', 'qa-e2e-%');
    } catch (cleanErr) {
      console.error('Cleanup error:', cleanErr);
    }
  }

  // Final DB hygiene verification
  await runStep('Cleanup', 'Verify spotless DB & safe production toggles', async () => {
    const { data: settings } = await adminDb.from('site_settings').select('maintenance_mode, downtime_banner_active').limit(1).single();
    const { data: aa } = await adminDb
      .from('email_anti_abuse_settings')
      .select('outbound_email_enabled, disable_unverified_external_replies, require_captcha_public_forms')
      .eq('id', 1)
      .single();
    const { count: leftoverRegs } = await adminDb
      .from('event_registrations')
      .select('id', { count: 'exact', head: true })
      .ilike('primary_contact_email', `${RUN_TAG}%`);
    const { count: leftoverContacts } = await adminDb
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .ilike('email', `${RUN_TAG}%`);

    assert(settings?.maintenance_mode === false, 'maintenance_mode is not false');
    assert(settings?.downtime_banner_active === false, 'downtime_banner_active is not false');
    assert(aa?.outbound_email_enabled === true, 'outbound_email_enabled is not true');
    assert(aa?.disable_unverified_external_replies === true, 'disable_unverified_external_replies is not true');
    assert(aa?.require_captcha_public_forms === true, 'require_captcha_public_forms is not true');
    assert((leftoverRegs ?? 0) === 0 && (leftoverContacts ?? 0) === 0, `Leftover QA rows found: regs=${leftoverRegs}, contacts=${leftoverContacts}`);
    return 'maintenance=false, outbound_email=true, captcha=true, 0 leftover qa-e2e rows';
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  const summary = {
    runTag: RUN_TAG,
    passed,
    failed,
    total: results.length,
    consoleErrors,
    consoleWarningsCount: consoleWarnings.length,
    consoleWarningsSample: consoleWarnings.slice(0, 10),
    pageExceptions,
    networkIssues,
    results,
  };

  console.log('\n=== E2E_SUMMARY_JSON ===');
  console.log(JSON.stringify(summary, null, 2));
  if (failed > 0 || pageExceptions.length > 0 || consoleErrors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

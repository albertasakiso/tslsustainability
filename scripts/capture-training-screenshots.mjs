/**
 * Automated Live Screenshot Capture for TSL Sustainability & TSL Academy Training Manual (v2.0)
 *
 * Launches an isolated Vite + local API dev server on port 5191 and headless Chrome via CDP,
 * dismisses the Act 843 cookie banner cleanly, waits for network/fonts/images on every route,
 * and captures full-scroll coverage of ALL public frontend pages and ALL 22 Admin Console modules
 * into `docs/training-screenshots/`.
 *
 * Security & Hygiene:
 *   - Reads `TSL_ADMIN_EMAIL` / `TSL_ADMIN_PASSWORD` strictly from `.env.local` (never hardcoded or printed).
 *   - Never toggles live database Maintenance Mode; preserves existing maintenance screenshot cleanly.
 *   - Shuts down Chrome and Vite dev server cleanly in `finally`.
 *
 * Usage: node scripts/capture-training-screenshots.mjs
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SHOTS_DIR = path.join(ROOT_DIR, 'docs', 'training-screenshots');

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

const PORT = Number(process.env.CAPTURE_PORT || 5191);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_EMAIL = process.env.TSL_ADMIN_EMAIL || 'admin@tslsustainability.com';
const ADMIN_PASSWORD = process.env.TSL_ADMIN_PASSWORD || '';

if (!ADMIN_PASSWORD) {
  console.error('Missing TSL_ADMIN_PASSWORD in .env.local.');
  process.exit(1);
}

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
];
const chromePath = CHROME_PATHS.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error('No Chrome or Chromium executable found.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await sleep(350);
  }
  throw new Error(`Timed out waiting for local server at ${url}`);
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const text =
          msg.params.exceptionDetails?.exception?.description ||
          msg.params.exceptionDetails?.text ||
          'exception';
        this.pageExceptions.push(text);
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

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) {
      throw new Error(
        r.exceptionDetails.exception?.description ||
          r.exceptionDetails.text ||
          JSON.stringify(r.exceptionDetails)
      );
    }
    return r.result?.value;
  }

  async setViewport(width, height, mobile = false, scale = 1) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scale,
      mobile,
    });
    await sleep(220);
  }

  async waitImagesAndStable(extraMs = 600) {
    for (let i = 0; i < 45; i++) {
      await sleep(250);
      const state = await this.eval(`(() => {
        if (document.readyState !== 'complete') return { ready: false, reason: 'doc' };
        const loadingNodes = [...document.querySelectorAll('[role="status"]')].filter((el) =>
          /Loading|Verifying TSL Admin Session/i.test(el.textContent || '') &&
          el.offsetWidth > 0 && el.offsetHeight > 0
        );
        if (loadingNodes.length > 0) return { ready: false, reason: 'status' };
        const pulseCount = [...document.querySelectorAll('.animate-pulse')].filter(
          (el) => el.offsetWidth > 0 && el.offsetHeight > 0
        ).length;
        if (pulseCount > 0) return { ready: false, reason: 'pulse' };
        const imgs = [...document.querySelectorAll('img')].filter(
          (img) => img.offsetWidth > 0 && img.offsetHeight > 0 && !img.closest('[aria-hidden="true"]')
        );
        const pendingImgs = imgs.filter((img) => !img.complete || img.naturalWidth === 0);
        if (pendingImgs.length > 0 && imgs.length > 0) {
          return {
            ready: false,
            reason: 'img',
            pending: pendingImgs.slice(0, 3).map((x) => x.getAttribute('src')),
          };
        }
        return { ready: true, imgCount: imgs.length };
      })()`);
      if (state.ready && i >= 2) break;
    }
    await this.eval(`document.fonts ? document.fonts.ready.then(() => true) : true`);
    await sleep(extraMs);
  }

  async goto(route, extraMs = 700) {
    await this.send('Page.navigate', { url: `${BASE_URL}${route}` });
    await this.waitImagesAndStable(extraMs);
  }

  async dismissCookiesAndOverlays() {
    await this.eval(`(() => {
      const btns = [...document.querySelectorAll('button')];
      const acceptBtn = btns.find((b) =>
        /^(Essential Only|Accept All)$/i.test((b.textContent || '').trim())
      );
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(300);
    // Also dismiss any floating announcement modal offer if one popped up
    await this.eval(`(() => {
      const dismissBtns = [...document.querySelectorAll('button[aria-label*="Close" i], button[aria-label*="Dismiss" i]')];
      for (const b of dismissBtns) {
        const parent = b.closest('[role="dialog"], [data-ad-placement="modal_offer"]');
        if (parent) b.click();
      }
    })()`);
    await sleep(200);
  }

  async scrollPublicTo(y) {
    await this.eval(`window.scrollTo({ top: ${Math.max(0, Math.round(y))}, behavior: 'instant' })`);
    await this.waitImagesAndStable(350);
  }

  async scrollPublicToSelector(selector, offsetPx = -88) {
    const found = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const top = Math.max(0, window.scrollY + rect.top + (${offsetPx}));
      window.scrollTo({ top, behavior: 'instant' });
      return true;
    })()`);
    await this.waitImagesAndStable(400);
    return found;
  }

  async scrollPublicToHeading(patternSource, offsetPx = -96) {
    const found = await this.eval(`(() => {
      const re = new RegExp(${JSON.stringify(patternSource)}, 'i');
      const candidates = [...document.querySelectorAll('section h2, main h2')];
      const match = candidates.find((el) => re.test(el.textContent || ''));
      if (!match) return false;
      const anchor = match.closest('section') || match;
      const rect = anchor.getBoundingClientRect();
      const top = Math.max(0, window.scrollY + rect.top + (${offsetPx}));
      window.scrollTo({ top, behavior: 'instant' });
      return true;
    })()`);
    await this.waitImagesAndStable(400);
    return found;
  }

  async scrollAdminTo(y) {
    await this.eval(`(() => {
      const main = document.getElementById('admin-main-content');
      const scroller = main?.parentElement;
      if (scroller) scroller.scrollTop = ${Math.max(0, Math.round(y))};
      else window.scrollTo({ top: ${Math.max(0, Math.round(y))}, behavior: 'instant' });
    })()`);
    await this.waitImagesAndStable(350);
  }

  async scrollAdminToRatio(ratio) {
    await this.eval(`(() => {
      const main = document.getElementById('admin-main-content');
      const scroller = main?.parentElement;
      if (scroller) {
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scroller.scrollTop = Math.round(max * ${ratio});
      }
    })()`);
    await this.waitImagesAndStable(400);
  }

  async scrollAdminToHeading(patternSource, offsetPx = -24) {
    const found = await this.eval(`(() => {
      const re = new RegExp(${JSON.stringify(patternSource)}, 'i');
      const main = document.getElementById('admin-main-content');
      const scroller = main?.parentElement;
      if (!main || !scroller) return false;
      const nodes = [...main.querySelectorAll('h1, h2, h3, legend, section')];
      const match = nodes.find((el) => re.test(el.textContent || ''));
      if (!match) return false;
      const scrollerRect = scroller.getBoundingClientRect();
      const targetRect = match.getBoundingClientRect();
      const targetTop = scroller.scrollTop + (targetRect.top - scrollerRect.top) + (${offsetPx});
      scroller.scrollTop = Math.max(0, Math.round(targetTop));
      return true;
    })()`);
    await this.waitImagesAndStable(400);
    return found;
  }

  async setReactInput(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto =
        el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : el.tagName === 'SELECT'
            ? HTMLSelectElement.prototype
            : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`Input not found: ${selector}`);
  }

  async clickButtonByText(patternSource, rootSelector = 'body') {
    const ok = await this.eval(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSelector)}) || document.body;
      const re = new RegExp(${JSON.stringify(patternSource)}, 'i');
      const btn = [...root.querySelectorAll('button, a[role="tab"], [role="tab"]')].find(
        (el) => el.offsetWidth > 0 && el.offsetHeight > 0 && re.test((el.textContent || '').trim())
      );
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    return ok;
  }

  async capture(filename) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(data, 'base64');
    const outPath = path.join(SHOTS_DIR, filename);
    fs.writeFileSync(outPath, buf);
    const brokenImgs = await this.eval(`(() => {
      return [...document.querySelectorAll('img')]
        .filter((img) => {
          const r = img.getBoundingClientRect();
          const inView = r.bottom > 0 && r.top < window.innerHeight && r.width > 0 && r.height > 0;
          return inView && !img.closest('[aria-hidden="true"]') && (!img.complete || img.naturalWidth === 0);
        })
        .map((img) => img.getAttribute('src'));
    })()`);
    const tag = brokenImgs.length > 0 ? ` [WARN broken visible imgs: ${brokenImgs.join(', ')}]` : '';
    console.log(`[SHOT] ${filename} (${(buf.length / 1024).toFixed(1)} KB)${tag}`);
    return { filename, bytes: buf.length, brokenImgs };
  }
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });

  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg
    ? new Set(
        onlyArg
          .slice('--only='.length)
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    : null;
  const shouldCapture = (filename) => {
    if (!onlySet) return true;
    const prefix = filename.split('-')[0].toLowerCase();
    return onlySet.has(prefix) || onlySet.has(filename.toLowerCase());
  };
  const needsAny = (...prefixes) => !onlySet || prefixes.some((p) => onlySet.has(p.toLowerCase()));

  // Preserve the existing clean maintenance mode screenshot before clearing obsolete v1 files (full run only)
  let preservedMaintenanceBuf = null;
  if (!onlySet) {
    for (const cand of ['15b-frontend-maintenance-mode.png', '15-frontend-maintenance-mode.png']) {
      const p = path.join(SHOTS_DIR, cand);
      if (fs.existsSync(p)) {
        preservedMaintenanceBuf = fs.readFileSync(p);
        break;
      }
    }

    for (const existing of fs.readdirSync(SHOTS_DIR)) {
      if (existing.endsWith('.png')) {
        fs.unlinkSync(path.join(SHOTS_DIR, existing));
      }
    }

    if (preservedMaintenanceBuf) {
      fs.writeFileSync(
        path.join(SHOTS_DIR, '15b-frontend-maintenance-mode.png'),
        preservedMaintenanceBuf
      );
      console.log('[PRESERVED] 15b-frontend-maintenance-mode.png (live DB untouched)');
    }
  }

  console.log(`Starting local Vite + API dev server on ${BASE_URL}...`);
  const viteBin = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteProc = spawn(
    process.execPath,
    [viteBin, '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    }
  );

  let viteLogs = '';
  viteProc.stdout?.on('data', (d) => {
    viteLogs += d.toString();
  });
  viteProc.stderr?.on('data', (d) => {
    viteLogs += d.toString();
  });

  const cdpPort = 9860 + Math.floor(Math.random() * 35);
  const userDataDir = path.join(os.tmpdir(), `tsl-training-shots-${cdpPort}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  let chromeProc = null;
  let ws = null;
  const captured = [];

  try {
    await waitForServer(`${BASE_URL}/`);
    console.log('Vite + API dev server ready.');

    chromeProc = spawn(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        '--window-size=1440,900',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const pages = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
        const pg = pages.find((p) => p.type === 'page');
        if (pg?.webSocketDebuggerUrl) {
          wsUrl = pg.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // wait
      }
      await sleep(250);
    }
    if (!wsUrl) throw new Error('Unable to attach to headless Chrome CDP.');

    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });

    const cdp = new CDPClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.setViewport(1440, 900, false, 1);

    const take = async (filename) => {
      if (!shouldCapture(filename)) return;
      const info = await cdp.capture(filename);
      captured.push(info);
    };

    // =========================================================================
    // PART I — PUBLIC FRONTEND SCREENSHOTS (FULL SCROLL COVERAGE)
    // =========================================================================
    console.log('\n--- Capturing Public Frontend Pages ---');

    // 01a..01g Homepage & Global Search
    await cdp.goto('/', 900);
    await cdp.dismissCookiesAndOverlays();
    if (needsAny('01a', '01b', '01c', '01d', '01e', '01f', '01g')) {
      if (needsAny('01a')) {
        await cdp.scrollPublicTo(0);
        await take('01a-frontend-home-hero-services.png');
      }
      if (needsAny('01b')) {
        await cdp.scrollPublicToHeading('Impact|Academy|Executive Training|TSL Academy', -92);
        await take('01b-frontend-home-impact-academy.png');
      }
      if (needsAny('01c')) {
        const hitEvents = await cdp.scrollPublicToHeading('Upcoming|Workshops|Summit|Gallery|Highlights', -92);
        if (!hitEvents) await cdp.scrollPublicTo(1900);
        await take('01c-frontend-home-events-summit.png');
      }
      if (needsAny('01d')) {
        const hitRoad = await cdp.eval(`(() => {
          const headings = [...document.querySelectorAll('section h2')].filter(
            (h) => !h.closest('[data-ad-placement]')
          );
          const match = headings.find((h) =>
            /Timeline|Roadmap|Mandatory Sustainability|Phased.*IFRS|Why Choose/i.test(h.textContent || '')
          );
          if (!match) return false;
          const sec = match.closest('section') || match;
          const rect = sec.getBoundingClientRect();
          window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 84), behavior: 'instant' });
          return true;
        })()`);
        if (!hitRoad) await cdp.scrollPublicTo(3600);
        await cdp.waitImagesAndStable(400);
        await take('01d-frontend-home-roadmap-why-tsl.png');
      }
      if (needsAny('01e')) {
        const hitIns = await cdp.scrollPublicToHeading('Latest Insights|Insights|Briefings|Thought Leadership|Executive Consultation|Speak With', -88);
        if (!hitIns) await cdp.scrollPublicTo(4450);
        await take('01e-frontend-home-insights-cta.png');
      }
      if (needsAny('01f')) {
        await cdp.scrollPublicToSelector('#home-partners-carousel', -76);
        await take('01f-frontend-home-carousel-footer.png');
      }
      if (needsAny('01g')) {
        await cdp.scrollPublicTo(0);
        await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
        await sleep(350);
        const hasSearchInput = await cdp.eval(`Boolean(document.querySelector('dialog[open] input'))`);
        if (!hasSearchInput) {
          await cdp.eval(`document.querySelector('header button[aria-label*="Search" i]')?.click()`);
          await sleep(350);
        }
        await cdp.setReactInput('dialog[open] input', 'PwC');
        for (let i = 0; i < 15; i++) {
          await sleep(250);
          const count = await cdp.eval(`document.querySelectorAll('dialog[open] a[href]').length`);
          if (count >= 3) break;
        }
        await cdp.waitImagesAndStable(350);
        await take('01g-frontend-global-search-modal.png');
        await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
        await sleep(250);
      }
    }

    // 02a..02e About Page
    if (needsAny('02a', '02b', '02c', '02d', '02e')) {
      await cdp.goto('/about', 850);
      if (needsAny('02a')) {
        await cdp.scrollPublicTo(0);
        await take('02a-frontend-about-story-founder.png');
      }
      if (needsAny('02b')) {
        await cdp.scrollPublicToSelector('#team', -88);
        await take('02b-frontend-about-vision-team.png');
      }
      if (needsAny('02c')) {
        const hitPartners = await cdp.scrollPublicToSelector('#partners', -84);
        if (!hitPartners) await cdp.scrollPublicToHeading('Partners, Clients|Institutional Trust|Partners & Sponsors', -84);
        await take('02c-frontend-about-partners-directory.png');
      }
      if (needsAny('02d')) {
        await cdp.eval(`(() => {
          const container = document.querySelector('#live-partners') || document.querySelector('#partners');
          if (!container) return;
          const btns = [...container.querySelectorAll('button')];
          const pwcBtn = btns.find((b) => /PwC|ISSB|ICAG|SectorFusion/i.test(b.textContent || b.getAttribute('aria-label') || ''));
          (pwcBtn || btns.find((b) => b.querySelector('img')))?.click();
        })()`);
        await cdp.waitImagesAndStable(450);
        await take('02d-frontend-about-partner-spotlight-modal.png');
        await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
        await sleep(250);
      }
      if (needsAny('02e')) {
        await cdp.scrollPublicToSelector('#in-the-media', -84);
        await take('02e-frontend-about-media-office.png');
      }
    }

    // 03a..03b Services & Service Detail
    if (needsAny('03a', '03b')) {
      await cdp.goto('/services', 700);
      if (needsAny('03a')) {
        await cdp.scrollPublicTo(320);
        await take('03a-frontend-services-directory.png');
      }
      if (needsAny('03b')) {
        const serviceSlugHref = await cdp.eval(`(() => {
          const a = [...document.querySelectorAll('main a[href^="/services/"]')].find(
            (x) => x.getAttribute('href') !== '/services'
          );
          return a?.getAttribute('href') || '/services/esg-sustainability-reporting-ifrs-s1-s2';
        })()`);
        await cdp.goto(serviceSlugHref, 700);
        await cdp.scrollPublicTo(0);
        await take('03b-frontend-service-detail.png');
      }
    }

    // 04a..04b ESG Hub + Completed 6-Question IFRS S1/S2 Readiness Checker Scorecard
    if (needsAny('04a', '04b')) {
      await cdp.goto('/esg', 700);
      if (needsAny('04a')) {
        await cdp.scrollPublicTo(280);
        await take('04a-frontend-esg-hub-roadmap.png');
      }
      if (needsAny('04b')) {
        await cdp.scrollPublicToSelector('#readiness-checker', -84);
        await cdp.eval(`(async () => {
          const root = document.querySelector('#readiness-checker');
          if (!root) return;
          const pick = (re) => {
            const el = [...root.querySelectorAll('label, button')].find((n) => re.test(n.textContent || ''));
            if (el) el.click();
          };
          pick(/Bank of Ghana Regulated Bank/i);
          await new Promise((r) => setTimeout(r, 80));
          pick(/31 December/i);
          await new Promise((r) => setTimeout(r, 80));
          pick(/Informal management updates/i);
          await new Promise((r) => setTimeout(r, 80));
          pick(/Initial stakeholder or CSR review only/i);
          await new Promise((r) => setTimeout(r, 80));
          pick(/Partial activity data collected/i);
          await new Promise((r) => setTimeout(r, 80));
          pick(/Draft templates in progress/i);
          await new Promise((r) => setTimeout(r, 300));
          const secRect = root.getBoundingClientRect();
          const targetTop = Math.max(0, window.scrollY + secRect.bottom - 860);
          window.scrollTo({ top: targetTop, behavior: 'instant' });
        })()`);
        await cdp.waitImagesAndStable(450);
        await take('04b-frontend-esg-readiness-scorecard.png');
      }
    }

    // 05a..05b TSL Academy & Programme Detail
    if (needsAny('05a', '05b')) {
      await cdp.goto('/academy', 700);
      if (needsAny('05a')) {
        await cdp.scrollPublicTo(340);
        await take('05a-frontend-academy-directory.png');
      }
      if (needsAny('05b')) {
        const programHref = await cdp.eval(`(() => {
          const a = [...document.querySelectorAll('main a[href^="/academy/"]')].find(
            (x) => x.getAttribute('href') !== '/academy'
          );
          return a?.getAttribute('href') || '/academy';
        })()`);
        await cdp.goto(programHref, 700);
        await cdp.scrollPublicTo(0);
        await take('05b-frontend-academy-program-detail.png');
      }
    }

    // 06a..06b Events Directory & Event Detail + 07a Event Registration Modal
    if (needsAny('06a', '06b', '07a')) {
      await cdp.goto('/events', 700);
      if (needsAny('06a')) {
        await cdp.scrollPublicTo(280);
        await take('06a-frontend-events-directory.png');
      }
      if (needsAny('06b', '07a')) {
        const openEventHref = await cdp.eval(`(() => {
          const cards = [...document.querySelectorAll('main a[href^="/events/"]')].filter(
            (a) => !/payment-callback/.test(a.getAttribute('href') || '')
          );
          const preferred = cards.find((a) => /jan-2027|clinic|open/i.test(a.getAttribute('href') || a.textContent || ''));
          return (preferred || cards[0])?.getAttribute('href') || '/events';
        })()`);
        if (needsAny('06b')) {
          await cdp.goto(openEventHref, 700);
          await cdp.scrollPublicTo(0);
          await take('06b-frontend-event-detail.png');
        }
        if (needsAny('07a')) {
          await cdp.goto(`${openEventHref}?register=1`, 800);
          const modalOpen = await cdp.eval(`Boolean(document.querySelector('dialog[open], [role="dialog"]'))`);
          if (!modalOpen) {
            await cdp.clickButtonByText('Register Individual or Group|Register Now', 'main');
            await cdp.waitImagesAndStable(550);
          }
          await take('07a-frontend-event-registration-modal.png');
          await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i], [role="dialog"] button[aria-label*="Close" i]')?.click()`);
          await sleep(250);
        }
      }
    }

    // 08a Insights, 08b Newsletters Archive, 08c Newsletter Reader Modal
    if (needsAny('08a')) {
      await cdp.goto('/news', 700);
      await cdp.scrollPublicTo(240);
      await take('08a-frontend-insights-news.png');
    }

    if (needsAny('08b', '08c')) {
      await cdp.goto('/newsletters', 700);
      if (needsAny('08b')) {
        await cdp.scrollPublicTo(220);
        await take('08b-frontend-newsletters-archive.png');
      }
      if (needsAny('08c')) {
        await cdp.clickButtonByText('Read Edition|Read Issue|Open Issue', 'main');
        await cdp.waitImagesAndStable(500);
        await take('08c-frontend-newsletter-reader-modal.png');
        await cdp.eval(`document.querySelector('dialog[open] button[aria-label*="Close" i]')?.click()`);
        await sleep(250);
      }
    }

    // 09a Photo Gallery
    if (needsAny('09a')) {
      await cdp.goto('/gallery', 800);
      await cdp.scrollPublicTo(320);
      await take('09a-frontend-gallery.png');
    }

    // 10a Careers Portal
    if (needsAny('10a')) {
      await cdp.goto('/careers', 700);
      await cdp.scrollPublicTo(260);
      await take('10a-frontend-careers.png');
    }

    // 11a..11b Contact & RFP Desk + GhanaPostGPS Office
    if (needsAny('11a', '11b')) {
      await cdp.goto('/contact', 700);
      if (needsAny('11a')) {
        await cdp.scrollPublicTo(220);
        await take('11a-frontend-contact-rfp.png');
      }
      if (needsAny('11b')) {
        await cdp.scrollPublicToHeading('Accra Office|GhanaPostGPS|Direct Contact|Office Location|Visit', -96);
        await take('11b-frontend-contact-office-gps.png');
      }
    }

    // 12a..12c Delegate Self-Service Portal (/my-pass)
    if (needsAny('12a')) {
      await cdp.goto('/my-pass', 700);
      await cdp.scrollPublicTo(200);
      await take('12a-frontend-mypass-lookup.png');
    }
    if (needsAny('12b')) {
      await cdp.goto('/my-pass?tab=survey', 700);
      await cdp.scrollPublicTo(200);
      await take('12b-frontend-mypass-evaluation.png');
    }
    if (needsAny('12c')) {
      await cdp.goto('/my-pass?tab=dispute', 700);
      await cdp.scrollPublicTo(240);
      await take('12c-frontend-mypass-dispute-refund.png');
    }

    // 13a Certificate Verification (/verify/TSL-CERT-2026-IFRS-0001)
    if (needsAny('13a')) {
      await cdp.goto('/verify/TSL-CERT-2026-IFRS-0001', 900);
      await cdp.scrollPublicTo(220);
      await take('13a-frontend-verify-certificate.png');
    }

    // 14a Unsubscribe Portal
    if (needsAny('14a')) {
      await cdp.goto('/unsubscribe', 600);
      await cdp.scrollPublicTo(0);
      await take('14a-frontend-unsubscribe.png');
    }

    // 15a Mobile Venue Self-Check-In (/checkin at 390x844)
    if (needsAny('15a')) {
      await cdp.setViewport(390, 844, true, 2);
      await cdp.goto('/checkin', 700);
      await cdp.scrollPublicTo(0);
      await take('15a-frontend-venue-checkin-mobile.png');
      await cdp.setViewport(1440, 900, false, 1);
    }

    // =========================================================================
    // PART II — ADMIN CONSOLE SCREENSHOTS (ALL 22 MODULES)
    // =========================================================================
    const needsAdmin = needsAny(
      '16a', '17a', '17b', '18a', '19a', '20a', '21a', '22a', '23a', '24a', '24b',
      '25a', '26a', '26b', '27a', '28a', '28b', '29a', '30a', '30b', '30c', '30d',
      '31a', '32a', '32b', '32c', '33a', '33b', '33c', '33d', '34a', '35a', '35b',
      '36a', '37a', '38a', '39a', '39b', '39c', '40a', '41a', '41b', '41c'
    );
    if (needsAdmin) {
      console.log('\n--- Capturing Admin Console (All 22 Modules) ---');

      await cdp.goto('/admin', 700);
      await take('16a-admin-login.png');

      await cdp.setReactInput('input[type="email"]', ADMIN_EMAIL);
      await cdp.setReactInput('input[type="password"]', ADMIN_PASSWORD);
      await cdp.eval(`document.querySelector('button[type="submit"]')?.click()`);
      for (let i = 0; i < 40; i++) {
        await sleep(300);
        const signedIn = await cdp.eval(`Boolean(document.getElementById('admin-main-content'))`);
        if (signedIn) break;
      }
      await cdp.waitImagesAndStable(900);
      const signedInOk = await cdp.eval(`Boolean(document.getElementById('admin-main-content'))`);
      if (!signedInOk) {
        throw new Error('Admin login did not complete into #admin-main-content.');
      }

      if (needsAny('17a')) {
        await cdp.scrollAdminTo(0);
        await take('17a-admin-dashboard-top.png');
      }
      if (needsAny('17b')) {
        await cdp.scrollAdminToRatio(0.95);
        await take('17b-admin-dashboard-lower.png');
      }

      if (needsAny('18a')) {
        await cdp.goto('/admin/cms', 700);
        await cdp.scrollAdminTo(0);
        await take('18a-admin-cms-sections.png');
      }
      if (needsAny('19a')) {
        await cdp.goto('/admin/cms?tab=settings', 700);
        await cdp.scrollAdminToHeading('GhanaPostGPS|Company Profile|Exchange Rate|Digital Address', -30);
        await take('19a-admin-cms-settings.png');
      }
      if (needsAny('20a')) {
        await cdp.goto('/admin/services', 700);
        await cdp.scrollAdminTo(0);
        await take('20a-admin-services.png');
      }
      if (needsAny('21a')) {
        await cdp.goto('/admin/academy', 700);
        await cdp.scrollAdminTo(0);
        await take('21a-admin-academy.png');
      }
      if (needsAny('22a')) {
        await cdp.goto('/admin/events', 700);
        await cdp.scrollAdminTo(0);
        await take('22a-admin-events-overview.png');
      }
      if (needsAny('23a')) {
        await cdp.goto('/admin/events?tab=registrations', 700);
        await cdp.scrollAdminTo(0);
        await take('23a-admin-events-registrations.png');
      }
      if (needsAny('24a')) {
        await cdp.goto('/admin/events?tab=badges', 800);
        await cdp.scrollAdminToHeading('Physical Name Badge|Lanyard Tag Studio', -20);
        await take('24a-admin-events-badges.png');
      }
      if (needsAny('24b')) {
        await cdp.goto('/admin/events?tab=promos', 700);
        await cdp.scrollAdminTo(0);
        await take('24b-admin-events-waitlist-promos.png');
      }
      if (needsAny('25a', '26a')) {
        await cdp.goto('/admin/attendance', 700);
        if (needsAny('25a')) {
          await cdp.scrollAdminTo(0);
          await take('25a-admin-attendance-passes.png');
        }
        if (needsAny('26a')) {
          const qrOpened = await cdp.clickButtonByText('Venue Entrance QR', '#admin-main-content');
          if (qrOpened) {
            await cdp.waitImagesAndStable(500);
            await take('26a-admin-attendance-venue-qr.png');
            await cdp.eval(`document.querySelector('[role="dialog"] button[aria-label*="Close" i], dialog[open] button[aria-label*="Close" i]')?.click()`);
            await sleep(250);
          } else {
            await take('26a-admin-attendance-venue-qr.png');
          }
        }
      }
      if (needsAny('26b')) {
        await cdp.goto('/admin/attendance?tab=register', 700);
        await cdp.scrollAdminTo(0);
        await take('26b-admin-attendance-session-matrix.png');
      }
      if (needsAny('27a')) {
        await cdp.goto('/admin/kiosk', 800);
        await take('27a-admin-kiosk.png');
      }
      if (needsAny('28a', '28b')) {
        await cdp.goto('/admin/certificates', 800);
        if (needsAny('28a')) {
          await cdp.scrollAdminTo(0);
          await take('28a-admin-certificates-designer.png');
        }
        if (needsAny('28b')) {
          await cdp.scrollAdminToHeading('Live Certificate Preview|Signatories|Digital Signatures|300 DPI', -20);
          await take('28b-admin-certificates-preview.png');
        }
      }
      if (needsAny('29a')) {
        await cdp.goto('/admin/certificates?tab=issued', 700);
        await cdp.scrollAdminTo(0);
        await take('29a-admin-certificates-issued.png');
      }
      if (needsAny('30a')) {
        await cdp.goto('/admin/marketing', 700);
        await cdp.scrollAdminTo(0);
        await take('30a-admin-marketing-crm.png');
      }
      if (needsAny('30b', '30c')) {
        await cdp.goto('/admin/newsletters', 700);
        if (needsAny('30b')) {
          await cdp.scrollAdminTo(0);
          await take('30b-admin-newsletters-editions.png');
        }
        if (needsAny('30c')) {
          const nlPreviewClicked = await cdp.eval(`(() => {
            const btn = document.querySelector('button[aria-label*="Preview email HTML" i]');
            if (!btn) return false;
            btn.click();
            return true;
          })()`);
          if (nlPreviewClicked) {
            await cdp.waitImagesAndStable(800);
            await take('30c-admin-newsletters-preview.png');
            await cdp.eval(`document.querySelector('[role="dialog"] button[aria-label*="Close" i]')?.click()`);
            await sleep(250);
          } else {
            await take('30c-admin-newsletters-preview.png');
          }
        }
      }
      if (needsAny('30d')) {
        await cdp.goto('/admin/newsletters?tab=subscribers', 700);
        await cdp.scrollAdminTo(0);
        await take('30d-admin-newsletters-subscribers.png');
      }
      if (needsAny('31a')) {
        await cdp.goto('/admin/templates', 700);
        await cdp.scrollAdminTo(0);
        await take('31a-admin-templates.png');
      }
      if (needsAny('32a', '32b')) {
        await cdp.goto('/admin/partners', 800);
        if (needsAny('32a')) {
          await cdp.scrollAdminTo(260);
          await take('32a-admin-partners-grid.png');
        }
        if (needsAny('32b')) {
          await cdp.eval(`(() => {
            const selects = [...document.querySelectorAll('#admin-main-content select')];
            const catSel = selects.find((s) => [...s.options].some((o) => o.value === 'media_partner'));
            if (catSel) {
              const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
              if (setter) setter.call(catSel, 'media_partner');
              else catSel.value = 'media_partner';
              catSel.dispatchEvent(new Event('change', { bubbles: true }));
            }
          })()`);
          await cdp.waitImagesAndStable(550);
          await cdp.scrollAdminTo(180);
          await take('32b-admin-partners-media-channel.png');
        }
      }
      if (needsAny('32c')) {
        await cdp.goto('/admin/team', 800);
        await cdp.scrollAdminTo(200);
        await take('32c-admin-team-faculty.png');
      }
      if (needsAny('33a')) {
        await cdp.goto('/admin/finance', 700);
        await cdp.scrollAdminTo(0);
        await take('33a-admin-finance-invoices.png');
      }
      if (needsAny('33b')) {
        await cdp.goto('/admin/finance?tab=challenges', 700);
        await cdp.scrollAdminTo(0);
        await take('33b-admin-finance-challenges.png');
      }
      if (needsAny('33c')) {
        await cdp.goto('/admin/finance?tab=policies', 700);
        await cdp.scrollAdminTo(0);
        await take('33c-admin-finance-policies.png');
      }
      if (needsAny('33d')) {
        await cdp.goto('/admin/finance?tab=webhooks', 700);
        await cdp.scrollAdminTo(0);
        await take('33d-admin-finance-credit-webhooks.png');
      }
      if (needsAny('34a')) {
        await cdp.goto('/admin/ads', 700);
        await cdp.scrollAdminTo(0);
        await take('34a-admin-ads.png');
      }
      if (needsAny('35a')) {
        await cdp.goto('/admin/content', 700);
        await cdp.scrollAdminTo(0);
        await take('35a-admin-content-news.png');
      }
      if (needsAny('35b')) {
        await cdp.goto('/admin/content?tab=gallery', 800);
        await cdp.scrollAdminTo(160);
        await take('35b-admin-content-gallery-grid.png');
      }
      if (needsAny('36a')) {
        await cdp.goto('/admin/compliance', 700);
        await cdp.scrollAdminTo(0);
        await take('36a-admin-compliance.png');
      }
      if (needsAny('37a')) {
        await cdp.goto('/admin/users?tab=roles', 700);
        await cdp.scrollAdminTo(0);
        await take('37a-admin-users-rbac.png');
      }
      if (needsAny('38a')) {
        await cdp.goto('/admin/account', 700);
        await cdp.scrollAdminToHeading('Two-Factor|Authenticator|TOTP', -24);
        await take('38a-admin-account-2fa.png');
      }
      if (needsAny('39a', '39b')) {
        await cdp.goto('/admin/analytics', 900);
        if (needsAny('39a')) {
          await cdp.scrollAdminTo(0);
          await take('39a-admin-analytics-top.png');
        }
        if (needsAny('39b')) {
          await cdp.scrollAdminToHeading('Storage Hygiene|Orphan|Orphaned Storage', -24);
          await take('39b-admin-analytics-orphans.png');
        }
      }
      if (needsAny('39c')) {
        await cdp.goto('/admin/analytics?tab=funnels', 800);
        await cdp.scrollAdminTo(0);
        await take('39c-admin-analytics-funnels.png');
      }
      if (needsAny('40a')) {
        await cdp.goto('/admin/backups', 800);
        await cdp.scrollAdminTo(0);
        await take('40a-admin-backups.png');
      }
      if (needsAny('41a')) {
        await cdp.goto('/admin/system', 700);
        await cdp.scrollAdminTo(0);
        await take('41a-admin-system-providers.png');
      }
      if (needsAny('41b')) {
        await cdp.goto('/admin/system?tab=anti-abuse', 700);
        await cdp.scrollAdminTo(0);
        await take('41b-admin-system-antiabuse.png');
      }
      if (needsAny('41c')) {
        await cdp.goto('/admin/system?tab=maintenance', 700);
        await cdp.scrollAdminToRatio(1.0);
        await take('41c-admin-system-maintenance-cron.png');
      }
    }

    const totalBroken = captured.reduce((acc, c) => acc + c.brokenImgs.length, 0);
    console.log(`\n=== CAPTURE COMPLETE ===`);
    console.log(`Captured screenshots: ${captured.length} (+ 1 preserved maintenance screen = ${captured.length + (preservedMaintenanceBuf ? 1 : 0)} total PNGs)`);
    console.log(`Console errors: ${cdp.consoleErrors.length}`);
    console.log(`Page exceptions: ${cdp.pageExceptions.length}`);
    console.log(`Visible broken images: ${totalBroken}`);
    if (cdp.consoleErrors.length > 0) {
      console.log('Console error samples:', cdp.consoleErrors.slice(0, 5));
    }
    if (cdp.pageExceptions.length > 0) {
      console.log('Page exception samples:', cdp.pageExceptions.slice(0, 5));
    }
  } catch (err) {
    console.error('Capture failed:', err);
    if (viteLogs) {
      console.error('--- Vite logs tail ---\n' + viteLogs.slice(-1500));
    }
    process.exitCode = 1;
  } finally {
    try {
      ws?.close();
    } catch {}
    killProcessTree(chromeProc);
    killProcessTree(viteProc);
    await sleep(400);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main();

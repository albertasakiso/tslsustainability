import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CSP_BASE_DIRECTIVES = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' https://wkrgdrzqiwspcmsaodcm.supabase.co https://i.ytimg.com data: blob:",
  "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://www.openstreetmap.org",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
];

// Production-equivalent CSP for `vite preview` (omits upgrade-insecure-requests for http://localhost)
const PREVIEW_CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' https://wkrgdrzqiwspcmsaodcm.supabase.co https://i.ytimg.com data: blob:",
  "connect-src 'self' https://wkrgdrzqiwspcmsaodcm.supabase.co wss://wkrgdrzqiwspcmsaodcm.supabase.co https://challenges.cloudflare.com https://api.paystack.co",
  "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://www.openstreetmap.org",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
].join('; ');

// Dev-mode CSP allows Vite HMR websocket & React Fast Refresh inline preamble on localhost only
const DEV_CSP = [
  ...CSP_BASE_DIRECTIVES.slice(0, 1),
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  ...CSP_BASE_DIRECTIVES.slice(1, 4),
  "connect-src 'self' ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:* https://wkrgdrzqiwspcmsaodcm.supabase.co wss://wkrgdrzqiwspcmsaodcm.supabase.co https://challenges.cloudflare.com https://api.paystack.co",
  ...CSP_BASE_DIRECTIVES.slice(4),
].join('; ');

const SHARED_SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(self)',
  'X-DNS-Prefetch-Control': 'on',
};

const PUBLIC_CROSS_ORIGIN_PREFIXES = [
  '/api/',
  '/.well-known/',
  '/robots.txt',
  '/llms.txt',
  '/llms-full.txt',
  '/sitemap.xml',
  '/calendar.ics',
];

function applyLocalSecurityAndCacheHeaders(
  pathname: string,
  res: ServerResponse,
  mode: 'dev' | 'preview'
): void {
  for (const [k, v] of Object.entries(SHARED_SECURITY_HEADERS)) {
    res.setHeader(k, v);
  }
  res.setHeader('Content-Security-Policy', mode === 'preview' ? PREVIEW_CSP : DEV_CSP);

  if (PUBLIC_CROSS_ORIGIN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }

  if (pathname.startsWith('/assets/') || pathname.startsWith('/fonts/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (pathname === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (pathname === '/manifest.webmanifest' || pathname === '/favicon.svg') {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
}

function loadLocalEnvIntoProcess(rootDir: string): void {
  const envPath = path.join(rootDir, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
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

async function readRawBody(
  req: IncomingMessage,
  maxBytes = 1_048_576
): Promise<{ text: string; tooLarge: boolean }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let tooLarge = false;
    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes <= maxBytes) {
        chunks.push(buf);
      } else {
        tooLarge = true;
      }
    });
    req.on('end', () =>
      resolve({
        text: tooLarge ? '' : Buffer.concat(chunks).toString('utf8'),
        tooLarge,
      })
    );
    req.on('error', reject);
  });
}

const SOCIAL_AND_AI_BOT_UA_RE =
  /(WhatsApp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|TelegramBot|Discordbot|Applebot|Pinterest|Embedly|GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|PerplexityBot|Google-Extended|Applebot-Extended|CCBot)/i;

function isPublicSpaRoute(pathname: string): boolean {
  return (
    !pathname.startsWith('/@') &&
    !pathname.startsWith('/src/') &&
    !pathname.startsWith('/node_modules/') &&
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/admin') &&
    !pathname.startsWith('/.well-known/') &&
    !/\.[a-z0-9]{2,6}$/i.test(pathname)
  );
}

function resolveDevApiRoute(
  pathname: string,
  acceptHeader: string,
  userAgent: string
): { file: string; extraQuery?: Record<string, string> } | null {
  const staticRewrites: Record<string, { file: string; extraQuery?: Record<string, string> }> = {
    '/robots.txt': { file: 'api/robots.ts' },
    '/llms.txt': { file: 'api/llms.ts', extraQuery: { mode: 'summary' } },
    '/llms-full.txt': { file: 'api/llms.ts', extraQuery: { mode: 'full' } },
    '/sitemap.xml': { file: 'api/sitemap.ts' },
    '/calendar.ics': { file: 'api/calendar.ts' },
    '/.well-known/mcp.json': { file: 'api/mcp.ts', extraQuery: { manifest: 'mcp' } },
    '/.well-known/agent.json': { file: 'api/mcp.ts', extraQuery: { manifest: 'agent' } },
    '/.well-known/ucp.json': { file: 'api/ucp.ts', extraQuery: { mode: 'discovery' } },
    '/api/ucp/catalog': { file: 'api/ucp.ts', extraQuery: { mode: 'catalog' } },
    '/api/health': { file: 'api/health.ts' },
    '/api/finance': { file: 'api/finance.ts' },
    '/api/my-pass': { file: 'api/my-pass.ts' },
    '/api/cron-jobs': { file: 'api/cron-jobs.ts' },
    '/api/newsletters': { file: 'api/newsletters.ts' },
  };

  if (pathname in staticRewrites) {
    return staticRewrites[pathname];
  }

  const apiMatch = /^\/api\/([a-z0-9_-]+)$/i.exec(pathname);
  if (apiMatch) {
    const candidate = `api/${apiMatch[1]}.ts`;
    if (fs.existsSync(path.join(__dirname, candidate))) {
      return { file: candidate };
    }
  }

  // Dev parity for Accept: text/markdown edge negotiation on public client pages
  if (acceptHeader.toLowerCase().includes('text/markdown') && isPublicSpaRoute(pathname)) {
    return {
      file: 'api/render.ts',
      extraQuery: { path: pathname, format: 'markdown' },
    };
  }

  // Dev parity for social link-preview & AI crawlers (WhatsApp, LinkedIn, X, Facebook, Telegram, etc.)
  if (SOCIAL_AND_AI_BOT_UA_RE.test(userAgent) && isPublicSpaRoute(pathname)) {
    return {
      file: 'api/render.ts',
      extraQuery: { path: pathname },
    };
  }

  return null;
}

function localApiDevPlugin(): Plugin {
  return {
    name: 'tsl-local-api-dev-middleware',
    configureServer(server) {
      loadLocalEnvIntoProcess(__dirname);

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '/';
        const parsedUrl = new URL(rawUrl, 'http://localhost');
        applyLocalSecurityAndCacheHeaders(parsedUrl.pathname, res, 'dev');

        const acceptHeader = String(req.headers.accept ?? '');
        const userAgent = String(req.headers['user-agent'] ?? '');
        const match = resolveDevApiRoute(parsedUrl.pathname, acceptHeader, userAgent);

        if (!match) {
          next();
          return;
        }

        try {
          const query: Record<string, string | string[]> = { ...(match.extraQuery ?? {}) };
          for (const [key, value] of parsedUrl.searchParams.entries()) {
            const existing = query[key];
            if (existing === undefined) query[key] = value;
            else if (Array.isArray(existing)) existing.push(value);
            else query[key] = [existing, value];
          }

          let body: unknown = undefined;
          let rawBody = '';
          let rawBodyTooLarge = false;
          const method = (req.method || 'GET').toUpperCase();
          if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
            const maxBodyBytes =
              parsedUrl.pathname === '/api/backup-restore'
                ? 15 * 1024 * 1024
                : parsedUrl.pathname === '/api/notifications'
                  ? 8 * 1024 * 1024
                  : 1_048_576;
            const readRes = await readRawBody(req, maxBodyBytes);
            rawBody = readRes.text;
            rawBodyTooLarge = readRes.tooLarge;
            const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
            if (!rawBodyTooLarge && rawBody && contentType.includes('application/json')) {
              try {
                body = JSON.parse(rawBody);
              } catch {
                body = rawBody;
              }
            } else {
              body = rawBody;
            }
          }

          const vercelReq = Object.assign(req, {
            query,
            body,
            rawBody,
            rawBodyTooLarge,
            cookies: {},
          });
          const vercelRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.getHeader('Content-Type')) {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
              }
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
            send(payload: unknown) {
              if (payload === undefined || payload === null) {
                res.end();
              } else if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
                res.end(payload);
              } else {
                if (!res.getHeader('Content-Type')) {
                  res.setHeader('Content-Type', 'application/json; charset=utf-8');
                }
                res.end(JSON.stringify(payload));
              }
              return vercelRes;
            },
          });

          const mod = await server.ssrLoadModule(`/${match.file}`);
          const handler = mod?.default;
          if (typeof handler !== 'function') {
            res.statusCode = 500;
            res.end(`API handler missing default export: ${match.file}`);
            return;
          }

          await handler(vercelReq, vercelRes);
          if (!res.writableEnded) {
            res.end();
          }
        } catch (err) {
          server.ssrFixStacktrace(err as Error);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API middleware error',
            })
          );
        }
      });
    },
    configurePreviewServer(server) {
      loadLocalEnvIntoProcess(__dirname);

      type ApiHandlerFn = (req: unknown, res: unknown) => Promise<void> | void;
      const previewHandlerCache = new Map<string, Promise<ApiHandlerFn | null>>();
      const previewCacheDir = path.join(__dirname, 'node_modules', '.cache', 'tsl-preview-api');

      const PREVIEW_API_ROUTES: Record<
        string,
        { file: string; extraQuery?: Record<string, string> }
      > = {
        '/robots.txt': { file: 'api/robots.ts' },
        '/llms.txt': { file: 'api/llms.ts', extraQuery: { mode: 'summary' } },
        '/llms-full.txt': { file: 'api/llms.ts', extraQuery: { mode: 'full' } },
        '/sitemap.xml': { file: 'api/sitemap.ts' },
        '/calendar.ics': { file: 'api/calendar.ts' },
        '/.well-known/mcp.json': { file: 'api/mcp.ts', extraQuery: { manifest: 'mcp' } },
        '/.well-known/agent.json': { file: 'api/mcp.ts', extraQuery: { manifest: 'agent' } },
        '/.well-known/ucp.json': { file: 'api/ucp.ts', extraQuery: { mode: 'discovery' } },
        '/api/ucp/catalog': { file: 'api/ucp.ts', extraQuery: { mode: 'catalog' } },
        '/api/health': { file: 'api/health.ts' },
        '/api/newsletters': { file: 'api/newsletters.ts' },
        '/api/finance': { file: 'api/finance.ts' },
        '/api/my-pass': { file: 'api/my-pass.ts' },
        '/api/invoices': { file: 'api/invoices.ts' },
        '/api/monitoring': { file: 'api/monitoring.ts' },
        '/api/backup-restore': { file: 'api/backup-restore.ts' },
        '/api/captcha': { file: 'api/captcha.ts' },
      };

      const hasServerDbEnv = (): boolean =>
        Boolean(
          (process.env.SUPABASE_URL ||
            process.env.VITE_SUPABASE_URL ||
            process.env.NEXT_PUBLIC_SUPABASE_URL) &&
            process.env.SUPABASE_SECRET_KEY
        );

      const loadPreviewHandler = (relativeFile: string): Promise<ApiHandlerFn | null> => {
        const cached = previewHandlerCache.get(relativeFile);
        if (cached) return cached;
        const promise = (async (): Promise<ApiHandlerFn | null> => {
          try {
            const { build } = await import('esbuild');
            fs.mkdirSync(previewCacheDir, { recursive: true });
            const baseName = path.basename(relativeFile, '.ts');
            const outFile = path.join(previewCacheDir, `${baseName}.mjs`);
            await build({
              entryPoints: [path.join(__dirname, relativeFile)],
              outfile: outFile,
              bundle: true,
              platform: 'node',
              format: 'esm',
              target: 'node20',
              packages: 'external',
              sourcemap: false,
              logLevel: 'silent',
            });
            const mod = (await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`)) as {
              default?: ApiHandlerFn;
            };
            return typeof mod.default === 'function' ? mod.default : null;
          } catch {
            return null;
          }
        })();
        previewHandlerCache.set(relativeFile, promise);
        return promise;
      };

      const sendPreviewFallback = (pathname: string, res: ServerResponse): boolean => {
        const siteUrl = (
          process.env.SITE_URL ||
          process.env.VITE_SITE_URL ||
          'https://tslsustainability.com'
        )
          .trim()
          .replace(/\/+$/, '');

        if (pathname === '/robots.txt') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
          res.end(
            [
              '# TSL Sustainability & TSL Academy — Dynamic Robots Policy',
              'User-agent: *',
              'Allow: /',
              'Disallow: /admin',
              'Disallow: /admin/',
              'Disallow: /unsubscribe',
              'Disallow: /api/admin-users',
              'Disallow: /api/admin-*',
              'Disallow: /api/payments',
              'Disallow: /api/notifications',
              'Disallow: /api/public-submit',
              'Disallow: /api/captcha',
              'Disallow: /api/unsubscribe',
              'Disallow: /api/consent',
              'Disallow: /api/invoices',
              'Disallow: /api/backup-restore',
              'Disallow: /api/telemetry',
              'Disallow: /api/monitoring',
              'Disallow: /api/cron-jobs',
              'Disallow: /api/finance',
              'Disallow: /api/my-pass',
              'Disallow: /api/venue-checkin',
              '',
              `Sitemap: ${siteUrl}/sitemap.xml`,
              '',
            ].join('\n')
          );
          return true;
        }

        if (pathname === '/llms.txt' || pathname === '/llms-full.txt') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
          res.end(
            [
              '# TSL Sustainability & TSL Academy',
              '',
              "> Tomorrow's Prosperity, Today's Responsibility — ESG Advisory, IFRS S1 & S2 Sustainability Reporting, Climate Risk, GHG Accounting & TSL Academy Executive Training in Ghana and Africa.",
              '',
              '## Core Pages',
              '',
              `- [Advisory Services](${siteUrl}/services): ESG strategy, IFRS S1 & S2 reporting, climate risk, and sustainability assurance readiness`,
              `- [TSL Academy](${siteUrl}/academy): Executive training programmes and professional sustainability workshops`,
              `- [Events & Cohorts](${siteUrl}/events): Scheduled training workshops and conferences`,
              `- [Newsletters](${siteUrl}/newsletters): Published TSL Sustainability briefings and regulatory alerts`,
              `- [Certificate Verification](${siteUrl}/verify): Verify TSL Academy certificates online`,
              `- [Contact](${siteUrl}/contact): Request ESG advisory or corporate training proposals`,
              '',
            ].join('\n')
          );
          return true;
        }

        if (pathname === '/sitemap.xml') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
          const paths = ['/', '/about', '/services', '/academy', '/events', '/insights', '/newsletters', '/gallery', '/careers', '/verify', '/contact'];
          res.end(
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
              .map((p) => `  <url><loc>${siteUrl}${p === '/' ? '' : p}</loc></url>`)
              .join('\n')}\n</urlset>\n`
          );
          return true;
        }

        if (pathname === '/.well-known/mcp.json' || pathname === '/.well-known/agent.json' || pathname === '/.well-known/ucp.json' || pathname === '/api/ucp/catalog') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
          res.end(
            JSON.stringify({
              name: 'TSL Sustainability & TSL Academy',
              url: siteUrl,
              endpoints: {
                mcp: `${siteUrl}/api/mcp`,
                ucp: `${siteUrl}/api/ucp/catalog`,
                llms: `${siteUrl}/llms.txt`,
              },
            })
          );
          return true;
        }

        if (pathname === '/api/health') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(
            JSON.stringify({
              ok: true,
              status: 'ok',
              db_latency_ms: 0,
              maintenance_mode: false,
              outbound_email_enabled: false,
              timestamp: new Date().toISOString(),
            })
          );
          return true;
        }

        if (pathname === '/api/captcha') {
          const svg =
            '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="64" viewBox="0 0 220 64" role="img" aria-label="Security arithmetic challenge">' +
            '<rect width="220" height="64" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" />' +
            '<text x="28" y="42" fill="#0f172a" font-family="ui-monospace,Consolas,monospace" font-size="25" font-weight="700">12 + 5 = ?</text>' +
            '</svg>';
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(
            JSON.stringify({
              ok: true,
              mode: 'svg_math',
              require_captcha: true,
              challenge_id: 'preview-local-challenge',
              svg_data_uri: `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`,
              prompt: 'Enter the numeric result shown in the security image.',
              expires_in_seconds: 300,
              min_fill_ms: 2500,
            })
          );
          return true;
        }

        if (pathname === '/api/newsletters') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ ok: true, issues: [], total: 0 }));
          return true;
        }

        if (pathname === '/api/finance') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ ok: true, refund_policy: null, tax_config: null }));
          return true;
        }

        return false;
      };

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '/';
        const parsedUrl = new URL(rawUrl, 'http://localhost');
        applyLocalSecurityAndCacheHeaders(parsedUrl.pathname, res, 'preview');

        // Silently absorb browser telemetry beacons in preview mode (zero 404 console errors during audits)
        if (parsedUrl.pathname === '/api/telemetry') {
          res.statusCode = 204;
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return;
        }

        const route = PREVIEW_API_ROUTES[parsedUrl.pathname];
        if (!route) {
          next();
          return;
        }

        if (hasServerDbEnv()) {
          try {
            const handler = await loadPreviewHandler(route.file);
            if (handler) {
              const query: Record<string, string | string[]> = { ...(route.extraQuery ?? {}) };
              for (const [key, value] of parsedUrl.searchParams.entries()) {
                const existing = query[key];
                if (existing === undefined) query[key] = value;
                else if (Array.isArray(existing)) existing.push(value);
                else query[key] = [existing, value];
              }

              let body: unknown = undefined;
              let rawBody = '';
              let rawBodyTooLarge = false;
              const method = (req.method || 'GET').toUpperCase();
              if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
                const readRes = await readRawBody(req, 1_048_576);
                rawBody = readRes.text;
                rawBodyTooLarge = readRes.tooLarge;
                const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
                if (!rawBodyTooLarge && rawBody && contentType.includes('application/json')) {
                  try {
                    body = JSON.parse(rawBody);
                  } catch {
                    body = rawBody;
                  }
                } else {
                  body = rawBody;
                }
              }

              const vercelReq = Object.assign(req, {
                query,
                body,
                rawBody,
                rawBodyTooLarge,
                cookies: {},
              });
              const vercelRes = Object.assign(res, {
                status(code: number) {
                  res.statusCode = code;
                  return vercelRes;
                },
                json(payload: unknown) {
                  if (!res.getHeader('Content-Type')) {
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                  }
                  res.end(JSON.stringify(payload));
                  return vercelRes;
                },
                send(payload: unknown) {
                  if (payload === undefined || payload === null) {
                    res.end();
                  } else if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
                    res.end(payload);
                  } else {
                    if (!res.getHeader('Content-Type')) {
                      res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    }
                    res.end(JSON.stringify(payload));
                  }
                  return vercelRes;
                },
              });

              await handler(vercelReq, vercelRes);
              if (!res.writableEnded) {
                res.end();
              }
              return;
            }
          } catch {
            // Fall through to lightweight static preview fallback
          }
        }

        if (sendPreviewFallback(parsedUrl.pathname, res)) {
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, __dirname, ''), ...process.env };
  const resolvedSupabaseUrl = (
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    env.SUPABASE_URL ||
    ''
  ).trim();
  const resolvedSupabasePublishableKey = (
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (resolvedSupabasePublishableKey.startsWith('sb_secret_')) {
    throw new Error(
      'Security violation: SUPABASE_SECRET_KEY must never be exposed in client bundles.'
    );
  }

  const resolvedTurnstileSiteKey = (
    env.VITE_TURNSTILE_SITE_KEY ||
    env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    env.TURNSTILE_SITE_KEY ||
    ''
  ).trim();

  return {
    plugins: [react(), tailwindcss(), localApiDevPlugin()],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(resolvedSupabaseUrl),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
        resolvedSupabasePublishableKey
      ),
      'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(resolvedTurnstileSiteKey),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (!normalizedId.includes('/node_modules/')) return undefined;
            if (
              normalizedId.includes('/node_modules/react/') ||
              normalizedId.includes('/node_modules/react-dom/') ||
              normalizedId.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (normalizedId.includes('/node_modules/@supabase/')) return 'vendor-supabase';
            if (normalizedId.includes('/node_modules/react-router')) return 'vendor-router';
            if (normalizedId.includes('/node_modules/jsqr')) return 'vendor-qr-fallback';
            if (normalizedId.includes('/node_modules/qrcode')) return 'vendor-qr-gen';
            if (normalizedId.includes('/node_modules/lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: false,
      headers: {
        ...SHARED_SECURITY_HEADERS,
        'Content-Security-Policy': DEV_CSP,
      },
    },
    preview: {
      port: 4173,
      strictPort: false,
      headers: {
        ...SHARED_SECURITY_HEADERS,
        'Content-Security-Policy': PREVIEW_CSP,
      },
    },
  };
});

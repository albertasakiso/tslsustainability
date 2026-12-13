import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

async function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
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
    apply: 'serve',
    configureServer(server) {
      loadLocalEnvIntoProcess(__dirname);

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '/';
        const parsedUrl = new URL(rawUrl, 'http://localhost');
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
          const method = (req.method || 'GET').toUpperCase();
          if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
            const rawBody = await readRawBody(req);
            const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
            if (rawBody && contentType.includes('application/json')) {
              try {
                body = JSON.parse(rawBody);
              } catch {
                body = rawBody;
              }
            } else {
              body = rawBody;
            }
          }

          const vercelReq = Object.assign(req, { query, body, cookies: {} });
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
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiDevPlugin()],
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
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@supabase/')) return 'vendor-supabase';
          if (id.includes('react-router')) return 'vendor-router';
          if (id.includes('jspdf')) return 'vendor-pdf';
          if (id.includes('html5-qrcode') || id.includes('qrcode')) return 'vendor-qr';
          if (id.includes('lucide-react')) return 'vendor-icons';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});

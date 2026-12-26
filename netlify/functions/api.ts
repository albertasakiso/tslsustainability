import type { VercelRequest, VercelResponse } from '@vercel/node';
import adminUsersHandler from '../../api/admin-users';
import backupRestoreHandler from '../../api/backup-restore';
import calendarHandler from '../../api/calendar';
import captchaHandler from '../../api/captcha';
import consentHandler from '../../api/consent';
import cronJobsHandler from '../../api/cron-jobs';
import financeHandler from '../../api/finance';
import healthHandler from '../../api/health';
import invoicesHandler from '../../api/invoices';
import llmsHandler from '../../api/llms';
import mcpHandler from '../../api/mcp';
import monitoringHandler from '../../api/monitoring';
import myPassHandler from '../../api/my-pass';
import newslettersHandler from '../../api/newsletters';
import notificationsHandler from '../../api/notifications';
import paymentsHandler from '../../api/payments';
import publicSubmitHandler from '../../api/public-submit';
import qrLinksHandler from '../../api/qr-links';
import renderHandler from '../../api/render';
import robotsHandler from '../../api/robots';
import sitemapHandler from '../../api/sitemap';
import telemetryHandler from '../../api/telemetry';
import ucpHandler from '../../api/ucp';
import unsubscribeHandler from '../../api/unsubscribe';
import venueCheckinHandler from '../../api/venue-checkin';

type ApiHandler = (req: VercelRequest, res: VercelResponse) => unknown | Promise<unknown>;

const API_HANDLERS: Record<string, ApiHandler> = {
  'admin-users': adminUsersHandler,
  'backup-restore': backupRestoreHandler,
  calendar: calendarHandler,
  captcha: captchaHandler,
  consent: consentHandler,
  'cron-jobs': cronJobsHandler,
  finance: financeHandler,
  health: healthHandler,
  invoices: invoicesHandler,
  llms: llmsHandler,
  mcp: mcpHandler,
  monitoring: monitoringHandler,
  'my-pass': myPassHandler,
  newsletters: newslettersHandler,
  notifications: notificationsHandler,
  payments: paymentsHandler,
  'public-submit': publicSubmitHandler,
  'qr-links': qrLinksHandler,
  render: renderHandler,
  robots: robotsHandler,
  sitemap: sitemapHandler,
  telemetry: telemetryHandler,
  ucp: ucpHandler,
  unsubscribe: unsubscribeHandler,
  'venue-checkin': venueCheckinHandler,
};

const STATIC_ROUTE_MAP: Record<string, { name: string; extraQuery?: Record<string, string> }> = {
  '/robots.txt': { name: 'robots' },
  '/llms.txt': { name: 'llms', extraQuery: { mode: 'summary' } },
  '/llms-full.txt': { name: 'llms', extraQuery: { mode: 'full' } },
  '/sitemap.xml': { name: 'sitemap' },
  '/calendar.ics': { name: 'calendar' },
  '/.well-known/mcp.json': { name: 'mcp', extraQuery: { manifest: 'mcp' } },
  '/.well-known/agent.json': { name: 'mcp', extraQuery: { manifest: 'agent' } },
  '/.well-known/ucp.json': { name: 'ucp', extraQuery: { mode: 'discovery' } },
  '/api/ucp/catalog': { name: 'ucp', extraQuery: { mode: 'catalog' } },
};

function resolveTarget(pathname: string, searchParams: URLSearchParams): {
  handler: ApiHandler | null;
  extraQuery: Record<string, string>;
  routeName: string;
} {
  const explicitRoute = searchParams.get('__route');
  const strippedPath = pathname.replace(/^\/\.netlify\/functions\/api(?=\/|$)/i, '') || '/';
  const effectivePath = explicitRoute ? explicitRoute.trim() : strippedPath;

  if (effectivePath in STATIC_ROUTE_MAP) {
    const mapped = STATIC_ROUTE_MAP[effectivePath];
    return {
      handler: API_HANDLERS[mapped.name] ?? null,
      extraQuery: mapped.extraQuery ?? {},
      routeName: mapped.name,
    };
  }

  const apiMatch = /^\/api\/([a-z0-9_-]+)\/?$/i.exec(effectivePath);
  if (apiMatch) {
    const name = apiMatch[1].toLowerCase();
    return {
      handler: API_HANDLERS[name] ?? null,
      extraQuery: {},
      routeName: name,
    };
  }

  return { handler: null, extraQuery: {}, routeName: '' };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export default async function netlifyApiAdapter(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { handler, extraQuery, routeName } = resolveTarget(url.pathname, url.searchParams);

  if (!handler) {
    return new Response(JSON.stringify({ error: 'API endpoint not found.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const query: Record<string, string | string[]> = { ...extraQuery };
  for (const [key, value] of url.searchParams.entries()) {
    if (key === '__route') continue;
    const existing = query[key];
    if (existing === undefined) query[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else query[key] = [existing, value];
  }

  const headersObj: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headersObj[key.toLowerCase()] = value;
  });

  const method = (request.method || 'GET').toUpperCase();
  const maxBodyBytes =
    routeName === 'backup-restore'
      ? 15 * 1024 * 1024
      : routeName === 'notifications'
        ? 8 * 1024 * 1024
        : 1_048_576;
  let rawBody = '';
  let rawBodyTooLarge = false;
  let body: unknown = undefined;

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const buf = Buffer.from(await request.arrayBuffer());
    if (buf.byteLength > maxBodyBytes) {
      rawBodyTooLarge = true;
    } else {
      rawBody = buf.toString('utf8');
      const contentType = (headersObj['content-type'] ?? '').toLowerCase();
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
  }

  const clientIp =
    headersObj['x-nf-client-connection-ip'] ||
    headersObj['x-forwarded-for']?.split(',')[0]?.trim() ||
    '';

  const req = {
    method,
    url: `${url.pathname}${url.search}`,
    headers: headersObj,
    query,
    body,
    rawBody,
    rawBodyTooLarge,
    cookies: parseCookies(headersObj.cookie),
    socket: { remoteAddress: clientIp },
  } as unknown as VercelRequest;

  let statusCode = 200;
  const responseHeaders = new Headers();
  const bodyChunks: Buffer[] = [];
  let ended = false;

  const setHeader = (name: string, value: number | string | readonly string[]) => {
    if (Array.isArray(value)) {
      responseHeaders.delete(name);
      for (const item of value) responseHeaders.append(name, String(item));
    } else {
      responseHeaders.set(name, String(value));
    }
  };

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    get writableEnded() {
      return ended;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader(name: string, value: number | string | readonly string[]) {
      setHeader(name, value);
      return res;
    },
    getHeader(name: string) {
      return responseHeaders.get(name) ?? undefined;
    },
    removeHeader(name: string) {
      responseHeaders.delete(name);
    },
    writeHead(code: number, headers?: Record<string, string | number | readonly string[]>) {
      statusCode = code;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) setHeader(k, v);
      }
      return res;
    },
    write(chunk: unknown) {
      if (chunk !== undefined && chunk !== null) {
        bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
      }
      return true;
    },
    json(payload: unknown) {
      if (!responseHeaders.has('content-type')) {
        responseHeaders.set('content-type', 'application/json; charset=utf-8');
      }
      bodyChunks.push(Buffer.from(JSON.stringify(payload), 'utf8'));
      ended = true;
      return res;
    },
    send(payload: unknown) {
      if (payload !== undefined && payload !== null) {
        if (Buffer.isBuffer(payload)) {
          bodyChunks.push(payload);
        } else if (typeof payload === 'string') {
          bodyChunks.push(Buffer.from(payload, 'utf8'));
        } else {
          if (!responseHeaders.has('content-type')) {
            responseHeaders.set('content-type', 'application/json; charset=utf-8');
          }
          bodyChunks.push(Buffer.from(JSON.stringify(payload), 'utf8'));
        }
      }
      ended = true;
      return res;
    },
    end(payload?: unknown) {
      if (payload !== undefined && payload !== null) {
        bodyChunks.push(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8'));
      }
      ended = true;
      return res;
    },
  } as unknown as VercelResponse;

  try {
    await handler(req, res);
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Internal serverless function error.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const finalBody =
    method === 'HEAD' || statusCode === 204 || statusCode === 304
      ? null
      : new Uint8Array(Buffer.concat(bodyChunks));

  return new Response(finalBody, {
    status: statusCode,
    headers: responseHeaders,
  });
}

export const config = {
  path: [
    '/robots.txt',
    '/llms.txt',
    '/llms-full.txt',
    '/sitemap.xml',
    '/calendar.ics',
    '/.well-known/mcp.json',
    '/.well-known/agent.json',
    '/.well-known/ucp.json',
    '/api/ucp/catalog',
    '/api/*',
  ],
};

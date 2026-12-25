/**
 * Netlify Edge Function: Per-Request Cryptographic CSP Nonce Injection
 *
 * Runs strictly on HTML page responses for public routes (skips `/api/*`,
 * `/assets/*`, `/fonts/*`, `/admin*`, `/.well-known/*`, and static file extensions).
 * Generates a fresh 128-bit cryptographic nonce per request, injects `nonce="..."`
 * onto `<script>` tags in the HTML response, and emits a strict Content-Security-Policy
 * header without breaking React/Vite runtime execution.
 */

interface EdgeContext {
  next: () => Promise<Response>;
}

const SKIP_PREFIXES = [
  '/api/',
  '/assets/',
  '/fonts/',
  '/admin',
  '/.well-known/',
  '/.netlify/',
];

const SKIP_EXACT = new Set([
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/llms-full.txt',
  '/calendar.ics',
  '/sw.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
]);

const STATIC_EXT_RE = /\.(?:js|mjs|css|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|json|xml|txt|pdf|ics|webmanifest)$/i;

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildNonceCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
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
    'upgrade-insecure-requests',
  ].join('; ');
}

export default async function handler(request: Request, context: EdgeContext): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (
    request.method !== 'GET' &&
    request.method !== 'HEAD'
  ) {
    return context.next();
  }

  if (
    SKIP_EXACT.has(pathname) ||
    SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    STATIC_EXT_RE.test(pathname)
  ) {
    return context.next();
  }

  const response = await context.next();
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/html')) {
    return response;
  }

  const nonce = generateNonce();
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', buildNonceCsp(nonce));

  if (request.method === 'HEAD') {
    return new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const html = await response.text();
  // Inject nonce attribute onto <script> tags that do not already carry a nonce
  const rewrittenHtml = html.replace(
    /<script(?![^>]*\bnonce=)([^>]*)>/gi,
    `<script nonce="${nonce}"$1>`
  );

  headers.delete('content-length');
  return new Response(rewrittenHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const config = {
  path: '/*',
};

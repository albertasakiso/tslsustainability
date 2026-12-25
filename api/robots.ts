import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyCors, getAdminSupabase, getSiteUrl } from './_lib/supabase';

const AI_CRAWLER_AGENTS = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'PerplexityBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
];

const CORE_DISALLOW_PATHS = [
  '/admin',
  '/admin/',
  '/unsubscribe',
  '/api/admin-users',
  '/api/admin-*',
  '/api/payments',
  '/api/notifications',
  '/api/public-submit',
  '/api/captcha',
  '/api/unsubscribe',
  '/api/consent',
  '/api/invoices',
  '/api/backup-restore',
  '/api/telemetry',
  '/api/monitoring',
  '/api/cron-jobs',
  '/api/finance',
  '/api/my-pass',
  '/api/venue-checkin',
];

function parseExtraDisallow(raw: unknown): string[] {
  const items: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === 'string' && v.trim()) items.push(v.trim());
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    for (const part of raw.split(/[\r\n,]+/)) {
      if (part.trim()) items.push(part.trim());
    }
  }

  const normalized = new Set<string>();
  for (const p of items) {
    // Strip CRLF / comments / whitespace to prevent robots.txt directive injection
    const safe = p.replace(/[\r\n#\s]+/g, '');
    if (!safe) continue;
    normalized.add(safe.startsWith('/') ? safe : `/${safe}`);
  }
  return [...normalized];
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, HEAD, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).end();
    return;
  }

  const siteUrl = getSiteUrl();
  let allowAiBots = true;
  let extraDisallow: string[] = [];
  let orgName = 'TSL Sustainability & TSL Academy';

  try {
    const supabase = getAdminSupabase();
    const { data: settings } = await supabase
      .from('site_settings')
      .select('org_name, seo_defaults')
      .limit(1)
      .maybeSingle();

    if (settings?.org_name) orgName = settings.org_name;
    const seo =
      settings?.seo_defaults &&
      typeof settings.seo_defaults === 'object' &&
      !Array.isArray(settings.seo_defaults)
        ? (settings.seo_defaults as Record<string, unknown>)
        : {};

    if (typeof seo.robots_allow_ai_bots === 'boolean') {
      allowAiBots = seo.robots_allow_ai_bots;
    }
    extraDisallow = parseExtraDisallow(seo.robots_extra_disallow);
  } catch {
    // Graceful fallback to safe institutional defaults if DB is unreachable.
  }

  const hostname = (() => {
    try {
      return new URL(siteUrl).host;
    } catch {
      return 'tslsustainability.com';
    }
  })();

  const allDisallows = [...new Set([...CORE_DISALLOW_PATHS, ...extraDisallow])];

  const lines: string[] = [
    `# ${orgName} — Dynamic Robots & AI Discovery Policy`,
    `# Managed via Admin Portal (Global Site Settings -> seo_defaults)`,
    `# Machine-Readable Indexes:`,
    `#   LLMs Summary: ${siteUrl}/llms.txt`,
    `#   LLMs Full:    ${siteUrl}/llms-full.txt`,
    `#   MCP Manifest: ${siteUrl}/.well-known/mcp.json`,
    `#   Agent Card:   ${siteUrl}/.well-known/agent.json`,
    `#   UCP Manifest: ${siteUrl}/.well-known/ucp.json`,
    '',
    'User-agent: *',
    'Allow: /',
    'Allow: /.well-known/',
    'Allow: /llms.txt',
    'Allow: /llms-full.txt',
    'Allow: /sitemap.xml',
    'Allow: /calendar.ics',
    'Allow: /api/mcp',
    'Allow: /api/ucp/catalog',
    ...allDisallows.map((p) => `Disallow: ${p}`),
    '',
  ];

  if (allowAiBots) {
    lines.push('# AI Search & Discovery Crawlers (Allowed by Admin Policy)');
    for (const bot of AI_CRAWLER_AGENTS) {
      lines.push(`User-agent: ${bot}`);
      lines.push('Allow: /');
      for (const p of allDisallows) {
        lines.push(`Disallow: ${p}`);
      }
      lines.push('');
    }
  } else {
    lines.push('# AI Search & Training Crawlers (Restricted by Admin Policy)');
    for (const bot of AI_CRAWLER_AGENTS) {
      lines.push(`User-agent: ${bot}`);
      lines.push('Disallow: /');
      lines.push('');
    }
  }

  lines.push(`# Canonical Host: ${hostname}`);
  lines.push(`Sitemap: ${siteUrl}/sitemap.xml`);
  lines.push('');

  res.status(200);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  res.send(lines.join('\n'));
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyCors,
  escapeXml,
  getAdminSupabase,
  getSiteUrl,
  sendXml,
} from './_lib/supabase';

interface SitemapEntry {
  loc: string;
  lastmod?: string | null;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
}

function toIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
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
  const nowIso = new Date().toISOString();

  const entries: SitemapEntry[] = [
    { loc: `${siteUrl}/`, lastmod: nowIso, changefreq: 'daily', priority: '1.0' },
    { loc: `${siteUrl}/about`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${siteUrl}/services`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${siteUrl}/academy`, changefreq: 'weekly', priority: '0.95' },
    { loc: `${siteUrl}/events`, changefreq: 'daily', priority: '0.95' },
    { loc: `${siteUrl}/insights`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${siteUrl}/gallery`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${siteUrl}/careers`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${siteUrl}/verify`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${siteUrl}/contact`, changefreq: 'monthly', priority: '0.8' },
  ];

  try {
    const supabase = getAdminSupabase();

    const [servicesRes, programsRes, eventsRes, newsRes, galleryRes, careersRes] =
      await Promise.all([
        supabase
          .from('services')
          .select('slug, updated_at')
          .eq('is_published', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('academy_programs')
          .select('slug, updated_at')
          .eq('is_published', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('events')
          .select('slug, updated_at, status')
          .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
          .order('start_date', { ascending: false }),
        supabase
          .from('news_articles')
          .select('slug, updated_at, published_at')
          .eq('is_published', true)
          .order('published_at', { ascending: false }),
        supabase
          .from('gallery_albums')
          .select('slug, created_at')
          .eq('is_published', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('career_openings')
          .select('slug, updated_at')
          .eq('is_published', true)
          .order('created_at', { ascending: false }),
      ]);

    for (const row of servicesRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/services/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'monthly',
        priority: '0.85',
      });
    }

    for (const row of programsRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/academy/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'weekly',
        priority: '0.9',
      });
    }

    for (const row of eventsRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/events/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: row.status === 'registration_open' ? 'daily' : 'weekly',
        priority: row.status === 'registration_open' ? '0.9' : '0.75',
      });
    }

    for (const row of newsRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/insights/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at ?? row.published_at),
        changefreq: 'monthly',
        priority: '0.75',
      });
    }

    for (const row of galleryRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/gallery/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.created_at),
        changefreq: 'monthly',
        priority: '0.55',
      });
    }

    for (const row of careersRes.data ?? []) {
      entries.push({
        loc: `${siteUrl}/careers/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'weekly',
        priority: '0.7',
      });
    }
  } catch {
    // Graceful fallback: still serve static core URLs if DB is temporarily unreachable.
  }

  const urlNodes = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod
        ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`
        : '';
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;

  sendXml(res, 200, xml);
}

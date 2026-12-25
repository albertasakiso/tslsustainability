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

function maxIsoDate(...values: Array<string | null | undefined>): string | null {
  let bestMs = -1;
  let bestIso: string | null = null;
  for (const val of values) {
    const iso = toIsoDate(val);
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (ms > bestMs) {
      bestMs = ms;
      bestIso = iso;
    }
  }
  return bestIso;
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
  const entryMap = new Map<string, SitemapEntry>();

  const upsertEntry = (entry: SitemapEntry) => {
    const existing = entryMap.get(entry.loc);
    if (!existing) {
      entryMap.set(entry.loc, entry);
      return;
    }
    entryMap.set(entry.loc, {
      ...existing,
      lastmod: maxIsoDate(existing.lastmod, entry.lastmod),
    });
  };

  // Baseline institutional routes (updated dynamically with live DB lastmod below)
  const coreDefaults: SitemapEntry[] = [
    { loc: `${siteUrl}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${siteUrl}/about`, changefreq: 'monthly', priority: '0.85' },
    { loc: `${siteUrl}/services`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${siteUrl}/esg`, changefreq: 'weekly', priority: '0.85' },
    { loc: `${siteUrl}/academy`, changefreq: 'weekly', priority: '0.95' },
    { loc: `${siteUrl}/events`, changefreq: 'daily', priority: '0.95' },
    { loc: `${siteUrl}/insights`, changefreq: 'weekly', priority: '0.85' },
    { loc: `${siteUrl}/newsletters`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${siteUrl}/gallery`, changefreq: 'monthly', priority: '0.65' },
    { loc: `${siteUrl}/careers`, changefreq: 'weekly', priority: '0.75' },
    { loc: `${siteUrl}/verify`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${siteUrl}/contact`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${siteUrl}/privacy`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${siteUrl}/terms`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${siteUrl}/cookies`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${siteUrl}/accessibility`, changefreq: 'monthly', priority: '0.5' },
  ];
  for (const item of coreDefaults) upsertEntry(item);

  try {
    const supabase = getAdminSupabase();

    const [
      settingsRes,
      cmsRes,
      servicesRes,
      programsRes,
      eventsRes,
      newsRes,
      newslettersRes,
      galleryRes,
      careersRes,
    ] = await Promise.all([
      supabase.from('site_settings').select('updated_at').limit(1).maybeSingle(),
      supabase
        .from('cms_sections')
        .select('page_slug, updated_at')
        .eq('is_published', true),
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
        .from('newsletter_issues')
        .select('slug, updated_at, sent_at')
        .eq('published_publicly', true)
        .in('status', ['sent', 'archived'])
        .order('sent_at', { ascending: false }),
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

    const settingsUpdated = toIsoDate(settingsRes.data?.updated_at);
    if (settingsUpdated) {
      upsertEntry({ loc: `${siteUrl}/`, lastmod: settingsUpdated, changefreq: 'daily', priority: '1.0' });
    }

    // Propagate published CMS page routes & live lastmod timestamps
    for (const row of cmsRes.data ?? []) {
      const slug = (row.page_slug || '').trim().replace(/^\/+/, '');
      if (!slug || slug.startsWith('admin')) continue;
      const loc = slug === 'home' ? `${siteUrl}/` : `${siteUrl}/${encodeURIComponent(slug)}`;
      upsertEntry({
        loc,
        lastmod: toIsoDate(row.updated_at),
        changefreq: slug === 'home' ? 'daily' : 'weekly',
        priority: slug === 'home' ? '1.0' : '0.8',
      });
    }

    const services = servicesRes.data ?? [];
    const latestService = maxIsoDate(...services.map((r) => r.updated_at));
    if (latestService) {
      upsertEntry({ loc: `${siteUrl}/services`, lastmod: latestService, changefreq: 'weekly', priority: '0.9' });
    }
    for (const row of services) {
      upsertEntry({
        loc: `${siteUrl}/services/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'monthly',
        priority: '0.85',
      });
    }

    const programs = programsRes.data ?? [];
    const latestProgram = maxIsoDate(...programs.map((r) => r.updated_at));
    if (latestProgram) {
      upsertEntry({ loc: `${siteUrl}/academy`, lastmod: latestProgram, changefreq: 'weekly', priority: '0.95' });
    }
    for (const row of programs) {
      upsertEntry({
        loc: `${siteUrl}/academy/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'weekly',
        priority: '0.9',
      });
    }

    const events = eventsRes.data ?? [];
    const latestEvent = maxIsoDate(...events.map((r) => r.updated_at));
    if (latestEvent) {
      upsertEntry({ loc: `${siteUrl}/events`, lastmod: latestEvent, changefreq: 'daily', priority: '0.95' });
    }
    for (const row of events) {
      upsertEntry({
        loc: `${siteUrl}/events/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: row.status === 'registration_open' ? 'daily' : 'weekly',
        priority: row.status === 'registration_open' ? '0.9' : '0.75',
      });
    }

    const articles = newsRes.data ?? [];
    const latestArticle = maxIsoDate(...articles.map((r) => r.updated_at ?? r.published_at));
    if (latestArticle) {
      upsertEntry({ loc: `${siteUrl}/insights`, lastmod: latestArticle, changefreq: 'weekly', priority: '0.85' });
    }
    for (const row of articles) {
      upsertEntry({
        loc: `${siteUrl}/insights/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at ?? row.published_at),
        changefreq: 'monthly',
        priority: '0.75',
      });
    }

    const newsletters = newslettersRes.data ?? [];
    const latestNewsletter = maxIsoDate(...newsletters.map((r) => r.updated_at ?? r.sent_at));
    if (latestNewsletter) {
      upsertEntry({
        loc: `${siteUrl}/newsletters`,
        lastmod: latestNewsletter,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
    for (const row of newsletters) {
      upsertEntry({
        loc: `${siteUrl}/newsletters?issue=${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at ?? row.sent_at),
        changefreq: 'monthly',
        priority: '0.7',
      });
    }

    const albums = galleryRes.data ?? [];
    const latestAlbum = maxIsoDate(...albums.map((r) => r.created_at));
    if (latestAlbum) {
      upsertEntry({ loc: `${siteUrl}/gallery`, lastmod: latestAlbum, changefreq: 'monthly', priority: '0.65' });
    }
    for (const row of albums) {
      upsertEntry({
        loc: `${siteUrl}/gallery/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.created_at),
        changefreq: 'monthly',
        priority: '0.55',
      });
    }

    const careers = careersRes.data ?? [];
    const latestCareer = maxIsoDate(...careers.map((r) => r.updated_at));
    if (latestCareer) {
      upsertEntry({ loc: `${siteUrl}/careers`, lastmod: latestCareer, changefreq: 'weekly', priority: '0.75' });
    }
    for (const row of careers) {
      upsertEntry({
        loc: `${siteUrl}/careers/${encodeURIComponent(row.slug)}`,
        lastmod: toIsoDate(row.updated_at),
        changefreq: 'weekly',
        priority: '0.7',
      });
    }

    // Update homepage lastmod to freshest live content change
    const freshest = maxIsoDate(
      settingsUpdated,
      latestService,
      latestProgram,
      latestEvent,
      latestArticle,
      latestNewsletter,
      latestAlbum,
      latestCareer
    );
    if (freshest) {
      upsertEntry({ loc: `${siteUrl}/`, lastmod: freshest, changefreq: 'daily', priority: '1.0' });
    }
  } catch {
    // Graceful fallback: still serve core URLs if DB is temporarily unreachable.
  }

  const entries = [...entryMap.values()];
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

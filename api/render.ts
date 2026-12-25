import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadPublicStaffDirectory } from './_lib/staffDirectory';
import {
  applyCors,
  asStringArray,
  escapeHtml,
  formatMoney,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  sendHtml,
  sendMarkdown,
} from './_lib/supabase';

const TSL_STORAGE_BUCKET = 'tsl-media';
const SUPABASE_BASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://wkrgdrzqiwspcmsaodcm.supabase.co'
).replace(/\/+$/, '');

const TSL_STORAGE_PUBLIC_BASE = `${SUPABASE_BASE_URL}/storage/v1/object/public/${TSL_STORAGE_BUCKET}`;
const TSL_DEFAULT_LOGO_URL = `${TSL_STORAGE_PUBLIC_BASE}/brand/tsl-logo.webp`;
const TSL_DEFAULT_OG_IMAGE_URL = `${TSL_STORAGE_PUBLIC_BASE}/brand/tsl-og-default.webp`;

interface RenderPayload {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: 'website' | 'article';
  imageUrl: string;
  imageAlt: string;
  markdown: string;
  bodyHtml: string;
  jsonLd: Record<string, unknown>[];
  status?: number;
}

const PAGE_METADATA_DEFAULTS: Record<
  string,
  { heading: string; titleSuffix?: string; description?: string; cmsSlug?: string }
> = {
  home: {
    heading: 'TSL Sustainability & TSL Academy',
    cmsSlug: 'home',
  },
  about: {
    heading: 'About TSL Sustainability',
    description:
      'Meet the leadership and technical advisory team behind TSL Sustainability and TSL Academy in Accra, Ghana.',
    cmsSlug: 'about',
  },
  services: {
    heading: 'ESG & Sustainability Advisory Services',
    description:
      'IFRS S1 & S2 reporting readiness, ESG strategy, Scope 1 & 2 GHG accounting, climate risk assessment, and limited assurance readiness.',
    cmsSlug: 'services',
  },
  academy: {
    heading: 'TSL Academy Executive Programmes',
    description:
      'ISSB-aligned executive workshops, IFRS S1 & S2 preparer courses, and accredited ESG capacity building in Ghana and across Africa.',
    cmsSlug: 'academy',
  },
  events: {
    heading: 'Upcoming Workshops, Summits & Events',
    description:
      'Register for upcoming TSL Academy workshops, executive briefings, and sustainability summits in Accra, Ghana.',
    cmsSlug: 'events',
  },
  insights: {
    heading: 'Insights, Technical Memos & News',
    description:
      'Technical sustainability reporting memos, IFRS S1 & S2 regulatory updates, and TSL Sustainability publications.',
    cmsSlug: 'insights',
  },
  news: {
    heading: 'Insights, Technical Memos & News',
    description:
      'Technical sustainability reporting memos, IFRS S1 & S2 regulatory updates, and TSL Sustainability publications.',
    cmsSlug: 'insights',
  },
  newsletters: {
    heading: 'Company Newsletters & Technical Briefings',
    description:
      'Published editions of the TSL Sustainability newsletter covering Ghana IFRS S1 & S2 adoption milestones, ESG governance updates, and TSL Academy digests.',
    cmsSlug: 'insights',
  },
  gallery: {
    heading: 'Summit & Workshop Photo Gallery',
    description:
      'Highlights from TSL Sustainability summits, ESG roundtables, and TSL Academy executive workshops.',
    cmsSlug: 'gallery',
  },
  careers: {
    heading: 'Careers at TSL Sustainability',
    description:
      'Explore open advisory, research, training, and operations roles at TSL Sustainability in Accra, Ghana.',
    cmsSlug: 'careers',
  },
  esg: {
    heading: 'ESG Knowledge Hub & IFRS S1/S2 Roadmap',
    description:
      'Ghana ICAG IFRS S1 & S2 implementation guidance, materiality frameworks, and ESG disclosure resources.',
    cmsSlug: 'esg',
  },
  contact: {
    heading: 'Contact TSL Sustainability',
    description:
      'Request an ESG advisory proposal, register a corporate delegation, or contact our Accra office.',
    cmsSlug: 'contact',
  },
  verify: {
    heading: 'Verify a TSL Academy Certificate',
    description:
      'Independently verify official TSL Academy workshop and programme completion certificates online.',
    cmsSlug: 'verify',
  },
  'my-pass': {
    heading: 'Delegate Self-Service Pass, Receipts & Payment Support',
    description:
      'Retrieve your event QR pass, 6-digit check-in PIN, official A4 invoice, certificates, course evaluation, or submit and track a payment challenge.',
    cmsSlug: 'events',
  },
};

function prefersMarkdown(req: VercelRequest): boolean {
  const format = getQueryParam(req, 'format').toLowerCase();
  if (format === 'markdown' || format === 'md') return true;
  const accept = String(req.headers.accept ?? '').toLowerCase();
  return accept.includes('text/markdown');
}

function normalizePath(rawPath: string): string {
  const clean = rawPath.split('?')[0].trim();
  if (!clean || clean === '/') return '/';
  const withLeading = clean.startsWith('/') ? clean : `/${clean}`;
  return withLeading.replace(/\/+$/, '') || '/';
}

function normalizeImageUrl(url?: string | null, siteUrl?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/fonts/')) {
    return `${(siteUrl || getSiteUrl()).replace(/\/+$/, '')}${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return `${TSL_STORAGE_PUBLIC_BASE}${trimmed}`;
  }
  return null;
}

function formatEventListingFee(ev: {
  require_payment?: boolean;
  regular_price?: number | null;
  early_bird_price?: number | null;
  early_bird_deadline?: string | null;
  currency?: string | null;
}): string {
  if (ev.require_payment === false) return 'Complimentary';
  const earlyBirdActive = Boolean(
    ev.early_bird_price != null &&
      ev.early_bird_deadline &&
      Date.parse(ev.early_bird_deadline) >= Date.now()
  );
  const price = earlyBirdActive ? ev.early_bird_price : ev.regular_price;
  if (Number(price ?? 0) <= 0) return 'Complimentary';
  return formatMoney(price, ev.currency || 'GHS');
}

function resolveOgImage(
  entityImage: string | null | undefined,
  seoDefaultOgImage: string | null | undefined,
  siteLogoUrl: string | null | undefined
): string {
  return (
    normalizeImageUrl(entityImage) ??
    normalizeImageUrl(seoDefaultOgImage) ??
    normalizeImageUrl(siteLogoUrl) ??
    TSL_DEFAULT_OG_IMAGE_URL
  );
}

function inferImageMime(url: string): string | null {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.avif')) return 'image/avif';
  return null;
}

function buildOrgJsonLd(
  siteUrl: string,
  settings: {
    org_name?: string | null;
    tagline?: string | null;
    logo_url?: string | null;
    primary_email?: string | null;
    support_phone?: string | null;
    address?: string | null;
  } | null,
  defaultOgImage: string
): Record<string, unknown> {
  const logo = normalizeImageUrl(settings?.logo_url) ?? TSL_DEFAULT_LOGO_URL;
  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'EducationalOrganization'],
    '@id': `${siteUrl}/#organization`,
    name: settings?.org_name || 'TSL Sustainability',
    alternateName: 'TSL Academy',
    url: siteUrl,
    description:
      settings?.tagline ||
      'ESG Advisory, IFRS S1 & S2 Sustainability Reporting, Climate Risk, GHG Accounting, and Executive Training in Ghana.',
    logo,
    image: defaultOgImage,
    ...(settings?.primary_email ? { email: settings.primary_email } : {}),
    ...(settings?.support_phone ? { telephone: settings.support_phone } : {}),
    ...(settings?.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: settings.address,
            addressLocality: 'Accra',
            addressCountry: 'GH',
          },
        }
      : {}),
  };
}

function wrapHtmlDocument(
  siteUrl: string,
  orgName: string,
  payload: RenderPayload
): string {
  const canonicalUrl = `${siteUrl}${payload.canonicalPath === '/' ? '/' : payload.canonicalPath}`;
  const imageMime = inferImageMime(payload.imageUrl);
  const jsonLdScript = payload.jsonLd
    .map(
      (doc) =>
        `  <script type="application/ld+json">${JSON.stringify(doc).replace(/</g, '\\u003c')}</script>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.title)}</title>
  <meta name="description" content="${escapeHtml(payload.description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="${payload.ogType}" />
  <meta property="og:site_name" content="${escapeHtml(orgName)}" />
  <meta property="og:locale" content="en_GH" />
  <meta property="og:title" content="${escapeHtml(payload.title)}" />
  <meta property="og:description" content="${escapeHtml(payload.description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(payload.imageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(payload.imageUrl)}" />
  ${imageMime ? `<meta property="og:image:type" content="${imageMime}" />` : ''}
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(payload.imageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(payload.title)}" />
  <meta name="twitter:description" content="${escapeHtml(payload.description)}" />
  <meta name="twitter:image" content="${escapeHtml(payload.imageUrl)}" />
  <meta name="twitter:image:alt" content="${escapeHtml(payload.imageAlt)}" />
  <link rel="alternate" type="text/plain" title="LLMs Summary" href="${escapeHtml(siteUrl)}/llms.txt" />
  <link rel="alternate" type="text/plain" title="LLMs Full Reference" href="${escapeHtml(siteUrl)}/llms-full.txt" />
${jsonLdScript}
</head>
<body>
  <header>
    <nav aria-label="Primary">
      <a href="${escapeHtml(siteUrl)}/">${escapeHtml(orgName)}</a> |
      <a href="${escapeHtml(siteUrl)}/about">About</a> |
      <a href="${escapeHtml(siteUrl)}/services">Services</a> |
      <a href="${escapeHtml(siteUrl)}/esg">ESG Hub</a> |
      <a href="${escapeHtml(siteUrl)}/academy">TSL Academy</a> |
      <a href="${escapeHtml(siteUrl)}/events">Events</a> |
      <a href="${escapeHtml(siteUrl)}/insights">Insights</a> |
      <a href="${escapeHtml(siteUrl)}/newsletters">Newsletters</a> |
      <a href="${escapeHtml(siteUrl)}/gallery">Gallery</a> |
      <a href="${escapeHtml(siteUrl)}/careers">Careers</a> |
      <a href="${escapeHtml(siteUrl)}/verify">Verify Certificate</a> |
      <a href="${escapeHtml(siteUrl)}/contact">Contact</a>
    </nav>
  </header>
  <main>
${payload.bodyHtml}
  </main>
  <footer>
    <p>${escapeHtml(orgName)} — <a href="${escapeHtml(siteUrl)}/llms.txt">llms.txt</a> · <a href="${escapeHtml(siteUrl)}/.well-known/mcp.json">MCP</a> · <a href="${escapeHtml(siteUrl)}/.well-known/ucp.json">UCP</a></p>
  </footer>
</body>
</html>`;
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
  const routePath = normalizePath(getQueryParam(req, 'path') || '/');
  const segments = routePath.split('/').filter(Boolean);
  const wantMarkdown = prefersMarkdown(req);

  try {
    const supabase = getAdminSupabase();
    const { data: settings } = await supabase
      .from('site_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    const orgName = settings?.org_name || 'TSL Sustainability';
    const seoDefaults =
      settings?.seo_defaults && typeof settings.seo_defaults === 'object'
        ? (settings.seo_defaults as Record<string, unknown>)
        : {};
    const seoOgImage =
      typeof seoDefaults.og_image === 'string' ? seoDefaults.og_image : null;
    const seoDefaultDesc =
      typeof seoDefaults.default_description === 'string' && seoDefaults.default_description.trim()
        ? seoDefaults.default_description.trim()
        : null;

    const defaultDesc =
      seoDefaultDesc ||
      settings?.tagline ||
      'TSL Sustainability and TSL Academy provide ESG advisory, IFRS S1 & S2 sustainability reporting readiness, greenhouse gas accounting, assurance support, and executive workshops in Ghana.';

    const siteDefaultOgImage = resolveOgImage(null, seoOgImage, settings?.logo_url);
    const orgLd = buildOrgJsonLd(siteUrl, settings, siteDefaultOgImage);

    let payload: RenderPayload | null = null;

    // 1. Service Detail: /services/:slug
    if (segments[0] === 'services' && segments[1]) {
      const { data: svc } = await supabase
        .from('services')
        .select('*')
        .eq('slug', segments[1])
        .eq('is_published', true)
        .maybeSingle();

      if (svc) {
        const deliverables = asStringArray(svc.deliverables);
        const ogImage = resolveOgImage(svc.cover_image_url, seoOgImage, settings?.logo_url);
        payload = {
          title: `${svc.title} | ${orgName}`,
          description: svc.summary || defaultDesc,
          canonicalPath: `/services/${svc.slug}`,
          ogType: 'website',
          imageUrl: ogImage,
          imageAlt: `${svc.title} — ${orgName}`,
          markdown: [
            `# ${svc.title}`,
            '',
            svc.category ? `**Category:** ${svc.category}` : '',
            svc.standard_framework ? `**Framework:** ${svc.standard_framework}` : '',
            '',
            svc.summary || '',
            '',
            svc.description || '',
            deliverables.length
              ? `\n## Key Deliverables\n${deliverables.map((d) => `- ${d}`).join('\n')}`
              : '',
            svc.target_audience ? `\n## Target Audience\n${svc.target_audience}` : '',
            `\n[Request Advisory Consultation](${siteUrl}/contact?type=esg_advisory&service=${encodeURIComponent(svc.slug)})`,
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(svc.title)}</h1><p>${escapeHtml(svc.summary)}</p><p>${escapeHtml(svc.description)}</p>${deliverables.length ? `<h2>Key Deliverables</h2><ul>${deliverables.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>` : ''}</article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'Service',
              name: svc.title,
              serviceType: svc.category,
              description: svc.summary || svc.description,
              image: ogImage,
              provider: { '@id': `${siteUrl}/#organization` },
              url: `${siteUrl}/services/${svc.slug}`,
            },
          ],
        };
      }
    }

    // 2. Academy Program Detail: /academy/:slug
    if (!payload && segments[0] === 'academy' && segments[1]) {
      const { data: prog } = await supabase
        .from('academy_programs')
        .select('*')
        .eq('slug', segments[1])
        .eq('is_published', true)
        .maybeSingle();

      if (prog) {
        const outcomes = asStringArray(prog.learning_outcomes);
        const curriculum = asStringArray(prog.curriculum);
        const fee =
          prog.standard_fee != null
            ? formatMoney(prog.standard_fee, prog.currency)
            : 'Custom institutional pricing';
        const ogImage = resolveOgImage(prog.cover_image_url, seoOgImage, settings?.logo_url);

        payload = {
          title: `${prog.title} | TSL Academy`,
          description: prog.summary || prog.subtitle || defaultDesc,
          canonicalPath: `/academy/${prog.slug}`,
          ogType: 'website',
          imageUrl: ogImage,
          imageAlt: `${prog.title} — TSL Academy`,
          markdown: [
            `# ${prog.title}`,
            prog.subtitle ? `> ${prog.subtitle}` : '',
            '',
            `- Delivery Mode: ${prog.delivery_mode}`,
            prog.duration_label ? `- Duration: ${prog.duration_label}` : '',
            `- Standard Fee: ${fee}`,
            prog.cpd_credits ? `- CPD Credits: ${prog.cpd_credits}` : '',
            '',
            prog.summary || '',
            prog.overview ? `\n## Programme Overview\n${prog.overview}` : '',
            outcomes.length
              ? `\n## Learning Outcomes\n${outcomes.map((o) => `- ${o}`).join('\n')}`
              : '',
            curriculum.length
              ? `\n## Curriculum\n${curriculum.map((c) => `- ${c}`).join('\n')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(prog.title)}</h1><p>${escapeHtml(prog.subtitle)}</p><p>${escapeHtml(prog.summary)}</p><p><strong>Fee:</strong> ${escapeHtml(fee)} · <strong>Delivery:</strong> ${escapeHtml(prog.delivery_mode)}</p><p>${escapeHtml(prog.overview)}</p>${outcomes.length ? `<h2>Learning Outcomes</h2><ul>${outcomes.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>` : ''}</article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'Course',
              name: prog.title,
              courseCode: prog.code || undefined,
              description: prog.summary || prog.overview,
              image: ogImage,
              provider: { '@id': `${siteUrl}/#organization` },
              url: `${siteUrl}/academy/${prog.slug}`,
              ...(prog.standard_fee != null
                ? {
                    offers: {
                      '@type': 'Offer',
                      price: Number(prog.standard_fee),
                      priceCurrency: prog.currency,
                      availability: 'https://schema.org/InStock',
                    },
                  }
                : {}),
            },
          ],
        };
      }
    }

    // 3. Event Detail: /events/:slug
    if (!payload && segments[0] === 'events' && segments[1]) {
      const { data: ev } = await supabase
        .from('events')
        .select('*')
        .eq('slug', segments[1])
        .in('status', ['published', 'registration_open', 'sold_out', 'completed'])
        .maybeSingle();

      if (ev) {
        const inclusions = asStringArray(ev.inclusions);
        const isFreeEvent = ev.require_payment === false;
        const paymentModeLabel = isFreeEvent
          ? 'Complimentary Registration (No Payment Required)'
          : ev.online_payment_enabled === false
            ? 'Corporate Invoice / Bank Transfer Only'
            : 'Online Payment & Corporate Invoice';
        const regularText = isFreeEvent
          ? 'Complimentary (Free)'
          : formatMoney(ev.regular_price, ev.currency);
        const earlyText =
          !isFreeEvent && ev.early_bird_price != null
            ? formatMoney(ev.early_bird_price, ev.currency)
            : null;
        const ogImage = resolveOgImage(ev.cover_image_url, seoOgImage, settings?.logo_url);

        const offers: Record<string, unknown>[] = [
          {
            '@type': 'Offer',
            name: isFreeEvent ? 'Complimentary Registration' : 'Regular Delegate Fee',
            price: isFreeEvent ? 0 : Number(ev.regular_price ?? 0),
            priceCurrency: ev.currency,
            url: `${siteUrl}/events/${ev.slug}?register=1`,
            availability:
              ev.status === 'sold_out'
                ? 'https://schema.org/SoldOut'
                : 'https://schema.org/InStock',
          },
        ];
        if (!isFreeEvent && ev.early_bird_price != null) {
          offers.push({
            '@type': 'Offer',
            name: 'Early-Bird / Seasonal Rate',
            price: Number(ev.early_bird_price),
            priceCurrency: ev.currency,
            validThrough: ev.early_bird_deadline || undefined,
            url: `${siteUrl}/events/${ev.slug}?register=1`,
          });
        }

        payload = {
          title: `${ev.title} | TSL Academy Events`,
          description: ev.summary || ev.subtitle || defaultDesc,
          canonicalPath: `/events/${ev.slug}`,
          ogType: 'website',
          imageUrl: ogImage,
          imageAlt: `${ev.title} — TSL Academy Events`,
          markdown: [
            `# ${ev.title}`,
            ev.subtitle ? `> ${ev.subtitle}` : '',
            '',
            `- Status: ${ev.status}`,
            `- Dates: ${ev.start_date} to ${ev.end_date} (${ev.timezone})`,
            `- Location: ${ev.location_name || ev.delivery_mode}${ev.location_address ? ` — ${ev.location_address}` : ''}`,
            `- Payment Mode: ${paymentModeLabel}`,
            `- Regular Fee: ${regularText}`,
            earlyText ? `- Early-Bird Rate: ${earlyText}` : '',
            !isFreeEvent && ev.group_discount_percent > 0
              ? `- Group Discount: ${ev.group_discount_percent}% off for ${ev.group_discount_min_qty}+ delegates`
              : '',
            ev.payment_instructions ? `- Payment Instructions: ${ev.payment_instructions}` : '',
            '',
            ev.summary || '',
            ev.description ? `\n${ev.description}` : '',
            inclusions.length
              ? `\n## Inclusions\n${inclusions.map((i) => `- ${i}`).join('\n')}`
              : '',
            `\n[Register Online](${siteUrl}/events/${ev.slug}?register=1)`,
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(ev.title)}</h1><p>${escapeHtml(ev.summary)}</p><p><strong>Dates:</strong> ${escapeHtml(ev.start_date)} – ${escapeHtml(ev.end_date)} · <strong>Venue:</strong> ${escapeHtml(ev.location_name || ev.delivery_mode)}</p><p><strong>Payment Mode:</strong> ${escapeHtml(paymentModeLabel)} · <strong>Regular Fee:</strong> ${escapeHtml(regularText)}${earlyText ? ` · <strong>Early-Bird:</strong> ${escapeHtml(earlyText)}` : ''}</p>${ev.payment_instructions ? `<p><strong>Payment Instructions:</strong> ${escapeHtml(ev.payment_instructions)}</p>` : ''}<p>${escapeHtml(ev.description)}</p></article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'Event',
              name: ev.title,
              description: ev.summary || ev.description,
              image: ogImage,
              startDate: ev.start_date,
              endDate: ev.end_date,
              eventStatus:
                ev.status === 'completed' ||
                (ev.end_date && Date.parse(ev.end_date) < Date.now())
                  ? 'https://schema.org/EventCompleted'
                  : 'https://schema.org/EventScheduled',
              eventAttendanceMode:
                ev.delivery_mode === 'virtual'
                  ? 'https://schema.org/OnlineEventAttendanceMode'
                  : ev.delivery_mode === 'hybrid'
                    ? 'https://schema.org/MixedEventAttendanceMode'
                    : 'https://schema.org/OfflineEventAttendanceMode',
              location:
                ev.delivery_mode === 'virtual'
                  ? { '@type': 'VirtualLocation', url: `${siteUrl}/events/${ev.slug}` }
                  : {
                      '@type': 'Place',
                      name: ev.location_name || 'Accra, Ghana',
                      address: ev.location_address || 'Accra, Ghana',
                    },
              organizer: { '@id': `${siteUrl}/#organization` },
              offers,
              url: `${siteUrl}/events/${ev.slug}`,
            },
          ],
        };
      }
    }

    // 4. Insights / News Article Detail: /insights/:slug or /news/:slug
    if (!payload && (segments[0] === 'insights' || segments[0] === 'news') && segments[1]) {
      const { data: art } = await supabase
        .from('news_articles')
        .select('*')
        .eq('slug', segments[1])
        .eq('is_published', true)
        .maybeSingle();

      if (art) {
        const ogImage = resolveOgImage(art.cover_image_url, seoOgImage, settings?.logo_url);
        payload = {
          title: art.seo_title || `${art.title} | ${orgName}`,
          description: art.seo_description || art.excerpt || defaultDesc,
          canonicalPath: `/insights/${art.slug}`,
          ogType: 'article',
          imageUrl: ogImage,
          imageAlt: art.cover_image_alt || `${art.title} — ${orgName}`,
          markdown: [
            `# ${art.title}`,
            '',
            art.author_name
              ? `By ${art.author_name}${art.author_role ? ` (${art.author_role})` : ''}`
              : '',
            art.published_at ? `Published: ${art.published_at}` : '',
            '',
            art.excerpt || '',
            '',
            art.body || '',
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(art.title)}</h1><p>${escapeHtml(art.excerpt)}</p><div>${escapeHtml(art.body)}</div></article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: art.title,
              description: art.excerpt || art.seo_description,
              image: ogImage,
              datePublished: art.published_at || art.created_at,
              dateModified: art.updated_at,
              author: art.author_name
                ? { '@type': 'Person', name: art.author_name }
                : { '@id': `${siteUrl}/#organization` },
              publisher: { '@id': `${siteUrl}/#organization` },
              mainEntityOfPage: `${siteUrl}/insights/${art.slug}`,
            },
          ],
        };
      }
    }

    // 4b. Newsletter Edition Detail: /newsletters?issue=<slug> or /newsletters/:slug
    const newsletterIssueSlug =
      segments[0] === 'newsletters'
        ? segments[1] || getQueryParam(req, 'issue')
        : '';
    if (!payload && newsletterIssueSlug) {
      const { data: issue } = await supabase
        .from('newsletter_issues')
        .select('*')
        .eq('slug', newsletterIssueSlug)
        .eq('published_publicly', true)
        .in('status', ['sent', 'archived'])
        .maybeSingle();

      if (issue) {
        const ogImage = resolveOgImage(issue.cover_image_url, seoOgImage, settings?.logo_url);
        const issueCanonical = `/newsletters?issue=${encodeURIComponent(issue.slug)}`;
        payload = {
          title: `${issue.issue_number}: ${issue.title} | ${orgName}`,
          description: issue.summary || issue.subtitle || defaultDesc,
          canonicalPath: issueCanonical,
          ogType: 'article',
          imageUrl: ogImage,
          imageAlt: `${issue.title} — ${orgName}`,
          markdown: [
            `# ${issue.issue_number} — ${issue.title}`,
            issue.subtitle ? `> ${issue.subtitle}` : '',
            '',
            issue.sent_at ? `Published: ${issue.sent_at}` : '',
            issue.pdf_url ? `[Download PDF Edition](${issue.pdf_url})` : '',
            '',
            issue.summary || '',
            '',
            issue.content_markdown || '',
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><p><strong>${escapeHtml(issue.issue_number)}</strong></p><h1>${escapeHtml(issue.title)}</h1>${issue.subtitle ? `<p>${escapeHtml(issue.subtitle)}</p>` : ''}${issue.summary ? `<p>${escapeHtml(issue.summary)}</p>` : ''}${issue.pdf_url ? `<p><a href="${escapeHtml(issue.pdf_url)}">Download PDF Edition</a></p>` : ''}<div>${escapeHtml(issue.content_markdown)}</div></article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: issue.title,
              description: issue.summary || issue.subtitle || defaultDesc,
              image: ogImage,
              datePublished: issue.sent_at || issue.created_at,
              dateModified: issue.updated_at,
              publisher: { '@id': `${siteUrl}/#organization` },
              mainEntityOfPage: `${siteUrl}${issueCanonical}`,
            },
          ],
        };
      }
    }

    // 5. Gallery Album Detail: /gallery/:slug
    if (!payload && segments[0] === 'gallery' && segments[1]) {
      const { data: album } = await supabase
        .from('gallery_albums')
        .select('*')
        .eq('slug', segments[1])
        .eq('is_published', true)
        .maybeSingle();

      if (album) {
        const ogImage = resolveOgImage(album.cover_image_url, seoOgImage, settings?.logo_url);
        payload = {
          title: `${album.title} — Gallery | ${orgName}`,
          description: album.description || defaultDesc,
          canonicalPath: `/gallery/${album.slug}`,
          ogType: 'website',
          imageUrl: ogImage,
          imageAlt: `${album.title} — ${orgName}`,
          markdown: [
            `# ${album.title}`,
            '',
            album.location ? `- Location: ${album.location}` : '',
            album.event_date ? `- Date: ${album.event_date}` : '',
            '',
            album.description || '',
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(album.title)}</h1><p>${escapeHtml(album.description)}</p></article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'ImageGallery',
              name: album.title,
              description: album.description || defaultDesc,
              image: ogImage,
              url: `${siteUrl}/gallery/${album.slug}`,
            },
          ],
        };
      }
    }

    // 6. Career Opening Detail: /careers/:slug
    if (!payload && segments[0] === 'careers' && segments[1]) {
      const { data: role } = await supabase
        .from('career_openings')
        .select('*')
        .eq('slug', segments[1])
        .eq('is_published', true)
        .maybeSingle();

      if (role) {
        const reqs = asStringArray(role.requirements);
        const ogImage = resolveOgImage(null, seoOgImage, settings?.logo_url);
        payload = {
          title: `${role.title} — Careers | ${orgName}`,
          description: role.summary || defaultDesc,
          canonicalPath: `/careers/${role.slug}`,
          ogType: 'website',
          imageUrl: ogImage,
          imageAlt: `${role.title} — Careers at ${orgName}`,
          markdown: [
            `# ${role.title}`,
            '',
            `- Department: ${role.department || 'Sustainability'}`,
            `- Location: ${role.location || 'Accra, Ghana'}`,
            `- Type: ${role.employment_type || 'Full-time'}`,
            role.deadline ? `- Application Deadline: ${role.deadline}` : '',
            '',
            role.summary || '',
            role.description ? `\n${role.description}` : '',
            reqs.length ? `\n## Requirements\n${reqs.map((r) => `- ${r}`).join('\n')}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
          bodyHtml: `<article><h1>${escapeHtml(role.title)}</h1><p>${escapeHtml(role.summary)}</p><p>${escapeHtml(role.description)}</p>${reqs.length ? `<h2>Requirements</h2><ul>${reqs.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>` : ''}</article>`,
          jsonLd: [
            orgLd,
            {
              '@context': 'https://schema.org',
              '@type': 'JobPosting',
              title: role.title,
              description: role.description || role.summary,
              image: ogImage,
              datePosted: role.created_at,
              validThrough: role.deadline || undefined,
              employmentType: role.employment_type || 'FULL_TIME',
              hiringOrganization: { '@id': `${siteUrl}/#organization` },
              jobLocation: {
                '@type': 'Place',
                address: {
                  '@type': 'PostalAddress',
                  addressLocality: role.location || 'Accra',
                  addressCountry: 'GH',
                },
              },
            },
          ],
        };
      }
    }

    // 6b. Explicit HTTP 404 for unknown entity detail slugs (prevent crawler soft-404s)
    const DETAIL_PREFIXES = new Set([
      'services',
      'academy',
      'events',
      'insights',
      'news',
      'gallery',
      'careers',
    ]);
    if (
      !payload &&
      segments.length >= 2 &&
      DETAIL_PREFIXES.has(segments[0].toLowerCase()) &&
      routePath !== '/events/payment-callback'
    ) {
      payload = {
        status: 404,
        title: `Page Not Found | ${orgName}`,
        description: `The requested page (${routePath}) was not found on ${orgName}.`,
        canonicalPath: routePath,
        ogType: 'website',
        imageUrl: siteDefaultOgImage,
        imageAlt: orgName,
        markdown: `# Page Not Found (404)\n\nThe requested resource \`${routePath}\` could not be found on ${orgName}.\n\n- [Home](${siteUrl}/)\n- [Services](${siteUrl}/services)\n- [TSL Academy](${siteUrl}/academy)\n- [Events](${siteUrl}/events)\n`,
        bodyHtml: `<article><h1>Page Not Found</h1><p>The requested resource (<code>${escapeHtml(routePath)}</code>) could not be found.</p><p><a href="${escapeHtml(siteUrl)}/">Return to ${escapeHtml(orgName)}</a></p></article>`,
        jsonLd: [orgLd],
      };
    }

    // 7. Core Pages & Directories
    // (/, /about, /services, /academy, /events, /insights, /news, /gallery, /careers, /esg, /contact, /verify)
    if (!payload) {
      const pageKey = (segments[0] || 'home').toLowerCase();
      const meta = PAGE_METADATA_DEFAULTS[pageKey];
      const cmsPageSlug = meta?.cmsSlug ?? pageKey;

      const [
        sectionsRes,
        servicesRes,
        programsRes,
        eventsRes,
        articlesRes,
        newslettersRes,
        albumsRes,
        staffList,
      ] = await Promise.all([
          supabase
            .from('cms_sections')
            .select('section_key, title, subtitle, eyebrow, body, media_url, media_alt')
            .eq('page_slug', cmsPageSlug)
            .eq('is_published', true)
            .order('sort_order', { ascending: true }),
          supabase
            .from('services')
            .select('slug, title, summary, category, cover_image_url')
            .eq('is_published', true)
            .order('sort_order', { ascending: true })
            .limit(50),
          supabase
            .from('academy_programs')
            .select('slug, title, summary, delivery_mode, standard_fee, currency, cover_image_url')
            .eq('is_published', true)
            .order('sort_order', { ascending: true })
            .limit(30),
          supabase
            .from('events')
            .select(
              'slug, title, start_date, location_name, regular_price, early_bird_price, early_bird_deadline, currency, require_payment, online_payment_enabled, status, cover_image_url'
            )
            .in('status', ['registration_open', 'published'])
            .order('start_date', { ascending: true })
            .limit(10),
          pageKey === 'insights' || pageKey === 'news'
            ? supabase
                .from('news_articles')
                .select('slug, title, excerpt, cover_image_url')
                .eq('is_published', true)
                .order('published_at', { ascending: false })
                .limit(10)
            : Promise.resolve({ data: null }),
          pageKey === 'newsletters' || pageKey === 'insights' || pageKey === 'news'
            ? supabase
                .from('newsletter_issues')
                .select('issue_number, slug, title, summary, sent_at, pdf_url, cover_image_url')
                .eq('published_publicly', true)
                .in('status', ['sent', 'archived'])
                .order('sent_at', { ascending: false })
                .limit(20)
            : Promise.resolve({ data: null }),
          pageKey === 'gallery'
            ? supabase
                .from('gallery_albums')
                .select('slug, title, description, cover_image_url')
                .eq('is_published', true)
                .order('sort_order', { ascending: true })
                .limit(10)
            : Promise.resolve({ data: null }),
          pageKey === 'about'
            ? loadPublicStaffDirectory(supabase)
            : Promise.resolve([]),
        ]);

      const sections = sectionsRes.data ?? [];
      const pageHeading =
        sections[0]?.title ||
        meta?.heading ||
        `${pageKey.charAt(0).toUpperCase() + pageKey.slice(1)} | ${orgName}`;
      const pageDesc = sections[0]?.subtitle || meta?.description || defaultDesc;

      // Resolve route-level image:
      // - Home (/) & routes without custom page media (/verify, /contact, /careers)
      //   prefer site_settings.seo_defaults.og_image -> logo -> brand/tsl-og-default.webp
      // - Content directory pages (/about, /esg, /gallery) use page section or top album media if present
      const sectionWithMedia =
        pageKey !== 'home' ? sections.find((s) => Boolean(normalizeImageUrl(s.media_url))) : null;
      const galleryAlbumImage =
        pageKey === 'gallery'
          ? (albumsRes.data ?? []).find((a) => Boolean(normalizeImageUrl(a.cover_image_url)))
              ?.cover_image_url ?? null
          : null;
      const routeSpecificImage = sectionWithMedia?.media_url ?? galleryAlbumImage ?? null;
      const ogImage = resolveOgImage(routeSpecificImage, seoOgImage, settings?.logo_url);
      const imageAlt =
        sectionWithMedia?.media_alt ||
        (pageKey === 'home'
          ? `${orgName} & TSL Academy — ESG Advisory and IFRS S1/S2 Executive Training`
          : `${pageHeading} — ${orgName}`);

      const mdParts: string[] = [`# ${pageHeading}`, '', `> ${pageDesc}`, ''];
      const htmlParts: string[] = [
        `<h1>${escapeHtml(pageHeading)}</h1>`,
        `<p>${escapeHtml(pageDesc)}</p>`,
      ];

      for (const sec of sections) {
        if (sec.title && sec.title !== pageHeading) {
          mdParts.push(`## ${sec.title}`);
          htmlParts.push(`<h2>${escapeHtml(sec.title)}</h2>`);
        }
        if (sec.subtitle && sec.subtitle !== pageDesc) {
          mdParts.push(sec.subtitle);
          htmlParts.push(`<p>${escapeHtml(sec.subtitle)}</p>`);
        }
        if (sec.body) {
          mdParts.push(sec.body);
          htmlParts.push(`<p>${escapeHtml(sec.body)}</p>`);
        }
        mdParts.push('');
      }

      if (pageKey === 'about' && staffList.length > 0) {
        mdParts.push(
          '## Leadership & Staff Directory',
          ...staffList.map(
            (m) =>
              `- **${m.name}** — ${m.role}${m.department ? ` (${m.department})` : ''}${m.bio ? `: ${m.bio}` : ''}`
          ),
          ''
        );
        htmlParts.push(
          `<h2>Leadership &amp; Staff Directory</h2><ul>${staffList
            .map(
              (m) =>
                `<li><strong>${escapeHtml(m.name)}</strong> — ${escapeHtml(m.role)}${m.department ? ` (${escapeHtml(m.department)})` : ''}${m.bio ? `<p>${escapeHtml(m.bio)}</p>` : ''}</li>`
            )
            .join('')}</ul>`
        );
      }

      if (pageKey === 'home' || pageKey === 'services') {
        const list = servicesRes.data ?? [];
        if (list.length > 0) {
          mdParts.push(
            '## Services',
            ...list.map((s) => `- [${s.title}](${siteUrl}/services/${s.slug}): ${s.summary || ''}`),
            ''
          );
          htmlParts.push(
            `<h2>Services</h2><ul>${list.map((s) => `<li><a href="${escapeHtml(siteUrl)}/services/${escapeHtml(s.slug)}">${escapeHtml(s.title)}</a> — ${escapeHtml(s.summary)}</li>`).join('')}</ul>`
          );
        }
      }

      if (pageKey === 'home' || pageKey === 'academy') {
        const list = programsRes.data ?? [];
        if (list.length > 0) {
          mdParts.push(
            '## TSL Academy Programmes',
            ...list.map((p) => `- [${p.title}](${siteUrl}/academy/${p.slug}): ${p.summary || ''}`),
            ''
          );
          htmlParts.push(
            `<h2>TSL Academy Programmes</h2><ul>${list.map((p) => `<li><a href="${escapeHtml(siteUrl)}/academy/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.summary)}</li>`).join('')}</ul>`
          );
        }
      }

      if (pageKey === 'home' || pageKey === 'events') {
        const list = eventsRes.data ?? [];
        if (list.length > 0) {
          mdParts.push(
            '## Upcoming Workshops & Events',
            ...list.map(
              (ev) =>
                `- [${ev.title}](${siteUrl}/events/${ev.slug}) — ${ev.location_name || 'Accra'} (${formatEventListingFee(ev)})`
            ),
            ''
          );
          htmlParts.push(
            `<h2>Upcoming Events</h2><ul>${list.map((ev) => `<li><a href="${escapeHtml(siteUrl)}/events/${escapeHtml(ev.slug)}">${escapeHtml(ev.title)}</a> (${escapeHtml(formatEventListingFee(ev))})</li>`).join('')}</ul>`
          );
        }
      }

      if (pageKey === 'insights' || pageKey === 'news') {
        const list = articlesRes.data ?? [];
        if (list.length > 0) {
          mdParts.push(
            '## Latest Insights & News',
            ...list.map((a) => `- [${a.title}](${siteUrl}/insights/${a.slug}): ${a.excerpt || ''}`),
            ''
          );
          htmlParts.push(
            `<h2>Latest Insights &amp; News</h2><ul>${list.map((a) => `<li><a href="${escapeHtml(siteUrl)}/insights/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a> — ${escapeHtml(a.excerpt)}</li>`).join('')}</ul>`
          );
        }
      }

      if (pageKey === 'newsletters' || pageKey === 'insights' || pageKey === 'news') {
        const nlList = newslettersRes.data ?? [];
        if (nlList.length > 0) {
          mdParts.push(
            '## Company Newsletters',
            ...nlList.map(
              (n) =>
                `- [${n.issue_number} — ${n.title}](${siteUrl}/newsletters?issue=${encodeURIComponent(n.slug)}): ${n.summary || ''}`
            ),
            ''
          );
          htmlParts.push(
            `<h2>Company Newsletters</h2><ul>${nlList
              .map(
                (n) =>
                  `<li><a href="${escapeHtml(siteUrl)}/newsletters?issue=${encodeURIComponent(n.slug)}">${escapeHtml(n.issue_number)} — ${escapeHtml(n.title)}</a> — ${escapeHtml(n.summary)}</li>`
              )
              .join('')}</ul>`
          );
        }
      }

      if (pageKey === 'gallery') {
        const list = albumsRes.data ?? [];
        if (list.length > 0) {
          mdParts.push(
            '## Photo Albums',
            ...list.map(
              (a) => `- [${a.title}](${siteUrl}/gallery/${a.slug}): ${a.description || ''}`
            ),
            ''
          );
          htmlParts.push(
            `<h2>Photo Albums</h2><ul>${list.map((a) => `<li><a href="${escapeHtml(siteUrl)}/gallery/${escapeHtml(a.slug)}">${escapeHtml(a.title)}</a> — ${escapeHtml(a.description)}</li>`).join('')}</ul>`
          );
        }
      }

      const personJsonLd: Record<string, unknown>[] =
        pageKey === 'about'
          ? staffList.map((m) => ({
              '@context': 'https://schema.org',
              '@type': 'Person',
              name: m.name,
              jobTitle: m.role,
              ...(m.bio ? { description: m.bio } : {}),
              ...(m.photo_url ? { image: m.photo_url } : {}),
              ...(m.public_email ? { email: m.public_email } : {}),
              worksFor: { '@id': `${siteUrl}/#organization` },
            }))
          : [];

      const canonicalUrl = `${siteUrl}${routePath === '/' ? '/' : routePath}`;
      payload = {
        title:
          pageKey === 'home'
            ? `${orgName} & TSL Academy | ESG Advisory & IFRS S1/S2 Training`
            : `${pageHeading} | ${orgName}`,
        description: pageDesc,
        canonicalPath: routePath,
        ogType: 'website',
        imageUrl: ogImage,
        imageAlt,
        markdown: mdParts.join('\n').trim() + '\n',
        bodyHtml: htmlParts.join('\n'),
        jsonLd: [
          orgLd,
          ...personJsonLd,
          pageKey === 'home'
            ? {
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: orgName,
                url: siteUrl,
                image: ogImage,
                potentialAction: {
                  '@type': 'SearchAction',
                  target: `${siteUrl}/academy?q={search_term_string}`,
                  'query-input': 'required name=search_term_string',
                },
              }
            : {
                '@context': 'https://schema.org',
                '@type': 'WebPage',
                name: pageHeading,
                description: pageDesc,
                url: canonicalUrl,
                image: ogImage,
                isPartOf: { '@id': `${siteUrl}/#organization` },
              },
        ],
      };
    }

    if (wantMarkdown) {
      sendMarkdown(res, payload.status ?? 200, payload.markdown);
      return;
    }

    sendHtml(
      res,
      payload.status ?? 200,
      wrapHtmlDocument(siteUrl, orgName, payload)
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Edge renderer error';
    if (wantMarkdown) {
      sendMarkdown(res, 500, `# TSL Sustainability\n\nError rendering page: ${message}\n`, 'no-store');
      return;
    }
    sendHtml(
      res,
      500,
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>TSL Sustainability</title></head><body><main><h1>TSL Sustainability</h1><p>${escapeHtml(message)}</p></main></body></html>`,
      'no-store'
    );
  }
}

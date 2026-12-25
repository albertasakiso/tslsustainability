/**
 * Build-Time Static Route Prerenderer for TSL Sustainability & TSL Academy
 *
 * Emits static `dist/<route>/index.html` shells for core public routes so
 * search crawlers, social scrapers, and direct URL navigations receive accurate
 * route-specific `<title>`, `<meta name="description">`, `<link rel="canonical">`,
 * OpenGraph, Twitter Card, and JSON-LD structured data immediately on the first byte.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const BASE_HTML_PATH = path.join(DIST_DIR, 'index.html');

const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://tslsustainability.com')
  .trim()
  .replace(/\/+$/, '');
const DEFAULT_OG_IMAGE =
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-og-default.webp';

const ROUTES = [
  {
    route: '/about',
    title: 'About TSL Sustainability & Leadership | TSL Sustainability & TSL Academy',
    description:
      'Meet the leadership team, sustainability advisory specialists, ISSB faculty, and institutional partners advancing IFRS S1/S2 readiness across Ghana and Africa.',
    schemaType: 'AboutPage',
    breadcrumbName: 'About Us',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/services',
    title: 'ESG & Sustainability Advisory Services | TSL Sustainability & TSL Academy',
    description:
      'Explore TSL Sustainability advisory practices: IFRS S1 & S2 reporting, Scope 1 & 2 GHG accounting, ESG strategy, climate risk, and assurance readiness.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Advisory Services',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/esg',
    title: 'ESG & IFRS S1/S2 Knowledge Hub | TSL Sustainability & TSL Academy',
    description:
      'Practical implementation roadmap for IFRS S1 & S2 sustainability disclosures, GHG Protocol carbon accounting, ICAG adoption timelines, and corporate ESG governance in Ghana.',
    schemaType: 'WebPage',
    breadcrumbName: 'ESG Knowledge Hub',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/academy',
    title: 'TSL Academy Executive Training Programmes | TSL Sustainability & TSL Academy',
    description:
      'IFRS Foundation ISSB Training Partner executive courses in IFRS S1 & S2 reporting, Scope 1 & 2 GHG inventories, ESG leadership, and climate finance.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'TSL Academy',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/events',
    title: 'Workshops, Executive Cohorts & Events | TSL Sustainability & TSL Academy',
    description:
      'Browse upcoming TSL Academy workshops, IFRS S1 & S2 preparer clinics, ESG summits, and corporate training cohorts in Accra, Ghana and online.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Events & Workshops',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/news',
    title: 'Insights, Regulatory Updates & News | TSL Sustainability & TSL Academy',
    description:
      'Latest sustainability briefings, ICAG IFRS S1/S2 regulatory updates, carbon market insights, and ESG thought leadership from TSL Sustainability.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Insights & News',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/insights',
    title: 'Insights, Regulatory Updates & News | TSL Sustainability & TSL Academy',
    description:
      'Latest sustainability briefings, ICAG IFRS S1/S2 regulatory updates, carbon market insights, and ESG thought leadership from TSL Sustainability.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Insights',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/newsletters',
    title: 'Company Newsletters & Technical Briefings | TSL Sustainability & TSL Academy',
    description:
      'Read published TSL Sustainability monthly briefings, regulatory alerts, and TSL Academy digests covering IFRS S1/S2 and ESG governance in Ghana.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Newsletters',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/gallery',
    title: 'Summit & Workshop Photo Galleries | TSL Sustainability & TSL Academy',
    description:
      'Photo archives from TSL Academy executive workshops, IFRS S1/S2 preparer clinics, corporate board trainings, and sustainability forums in Accra.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Gallery',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/careers',
    title: 'Careers at TSL Sustainability | TSL Sustainability & TSL Academy',
    description:
      'Explore open roles and submit applications to join TSL Sustainability ESG advisory, climate risk, and executive education teams in Accra, Ghana.',
    schemaType: 'CollectionPage',
    breadcrumbName: 'Careers',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/contact',
    title: 'Contact & Request Advisory Proposals | TSL Sustainability & TSL Academy',
    description:
      'Contact TSL Sustainability in Accra, Ghana for ESG advisory proposals, IFRS S1 & S2 readiness assessments, corporate in-house training, and event sponsorships.',
    schemaType: 'ContactPage',
    breadcrumbName: 'Contact',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/my-pass',
    title: 'Delegate Pass, Invoices, Alumni CPD & Payment Support | TSL Sustainability',
    description:
      'Access your event QR pass, 6-digit check-in PIN, official GRA-compliant PDF invoices, multi-year Alumni CPD transcript, private course materials, and payment support.',
    schemaType: 'WebPage',
    breadcrumbName: 'Delegate & Alumni Portal',
    image: DEFAULT_OG_IMAGE,
  },
  {
    route: '/verify',
    title: 'Official Certificate Credential Registry | TSL Sustainability & TSL Academy',
    description:
      'Authenticate TSL Academy executive training certificates online by certificate serial code or QR scan and download archival PDF credentials.',
    schemaType: 'WebPage',
    breadcrumbName: 'Certificate Registry',
    image: DEFAULT_OG_IMAGE,
  },
];

function escapeAttr(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function replaceOrInsertMeta(html, attrName, attrValue, content) {
  const safeContent = escapeAttr(content);
  const re = new RegExp(
    `<meta\\s+[^>]*${attrName}=["']${attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'i'
  );
  const tag = `<meta ${attrName}="${attrValue}" content="${safeContent}" />`;
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace('</head>', `  ${tag}\n</head>`);
}

function replaceOrInsertCanonical(html, canonicalUrl) {
  const safeUrl = escapeAttr(canonicalUrl);
  const re = /<link\s+[^>]*rel=["']canonical["'][^>]*>/i;
  const tag = `<link rel="canonical" href="${safeUrl}" />`;
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace('</head>', `  ${tag}\n</head>`);
}

function buildRouteJsonLd(entry, canonicalUrl) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': entry.schemaType,
      name: entry.title,
      description: entry.description,
      url: canonicalUrl,
      inLanguage: 'en',
      isPartOf: {
        '@type': 'WebSite',
        name: 'TSL Sustainability & TSL Academy',
        url: `${SITE_URL}/`,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${SITE_URL}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: entry.breadcrumbName,
          item: canonicalUrl,
        },
      ],
    },
  ];
}

function main() {
  if (!fs.existsSync(BASE_HTML_PATH)) {
    console.error('prerender-routes: dist/index.html not found. Run vite build first.');
    process.exit(1);
  }

  const baseHtml = fs.readFileSync(BASE_HTML_PATH, 'utf8');
  let emitted = 0;

  for (const entry of ROUTES) {
    const cleanRoute = entry.route.replace(/^\/+|\/+$/g, '');
    const canonicalUrl = `${SITE_URL}/${cleanRoute}`;
    let html = baseHtml;

    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(entry.title)}</title>`);
    html = replaceOrInsertMeta(html, 'name', 'description', entry.description);
    html = replaceOrInsertMeta(html, 'property', 'og:title', entry.title);
    html = replaceOrInsertMeta(html, 'property', 'og:description', entry.description);
    html = replaceOrInsertMeta(html, 'property', 'og:url', canonicalUrl);
    html = replaceOrInsertMeta(html, 'property', 'og:image', entry.image);
    html = replaceOrInsertMeta(html, 'property', 'og:image:secure_url', entry.image);
    html = replaceOrInsertMeta(html, 'name', 'twitter:title', entry.title);
    html = replaceOrInsertMeta(html, 'name', 'twitter:description', entry.description);
    html = replaceOrInsertMeta(html, 'name', 'twitter:image', entry.image);
    html = replaceOrInsertCanonical(html, canonicalUrl);

    const jsonLd = JSON.stringify(buildRouteJsonLd(entry, canonicalUrl)).replace(/</g, '\\u003c');
    const jsonLdTag = `<script id="tsl-route-jsonld" type="application/ld+json">${jsonLd}</script>`;
    if (/<script\s+id=["']tsl-route-jsonld["'][\s\S]*?<\/script>/i.test(html)) {
      html = html.replace(/<script\s+id=["']tsl-route-jsonld["'][\s\S]*?<\/script>/i, jsonLdTag);
    } else {
      html = html.replace('</head>', `  ${jsonLdTag}\n</head>`);
    }

    const outDir = path.join(DIST_DIR, cleanRoute);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
    emitted += 1;
  }

  console.log(`prerender-routes: emitted ${emitted} static route HTML shells in dist/`);
}

main();

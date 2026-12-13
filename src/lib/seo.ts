import { useEffect, useState } from 'react';
import {
  resolveShareImage,
  TSL_DEFAULT_LOGO_URL,
  TSL_DEFAULT_OG_IMAGE_URL,
} from './mediaDefaults';

export interface SeoConfig {
  title: string;
  description: string;
  path?: string;
  image?: string;
  imageAlt?: string;
  fallbackImage?: string;
  type?: 'website' | 'article' | 'event';
  noIndex?: boolean;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

export const ROUTE_TITLE_EVENT = 'tsl:route:title-announced';

const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://tslsustainability.com';

let configuredSiteFallbackImage: string = TSL_DEFAULT_OG_IMAGE_URL;
const fallbackListeners = new Set<() => void>();

export function setSiteSeoFallback(ogImage?: string | null, logoUrl?: string | null): void {
  const next = resolveShareImage(ogImage, logoUrl);
  if (next === configuredSiteFallbackImage) return;
  configuredSiteFallbackImage = next;
  fallbackListeners.forEach((cb) => cb());
}

function upsertMeta(selector: string, attrName: 'name' | 'property', attrValue: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function usePageSeo(config: SeoConfig): void {
  const {
    title,
    description,
    path,
    image,
    imageAlt,
    fallbackImage,
    type = 'website',
    noIndex = false,
    jsonLd,
  } = config;
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd).replace(/</g, '\\u003c') : '';
  const [siteFallback, setSiteFallback] = useState<string>(configuredSiteFallbackImage);

  useEffect(() => {
    const sync = () => setSiteFallback(configuredSiteFallbackImage);
    fallbackListeners.add(sync);
    sync();
    return () => {
      fallbackListeners.delete(sync);
    };
  }, []);

  useEffect(() => {
    const fullTitle = title.includes('TSL Sustainability')
      ? title
      : `${title} | TSL Sustainability & TSL Academy`;
    document.title = fullTitle;

    // Notify accessible route announcer
    window.dispatchEvent(
      new CustomEvent<{ title: string }>(ROUTE_TITLE_EVENT, { detail: { title: fullTitle } })
    );

    const cleanPath = path ?? window.location.pathname;
    const canonicalUrl = `${SITE_URL.replace(/\/$/, '')}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
    const ogImage = resolveShareImage(image, fallbackImage || siteFallback);
    const ogImageAlt = imageAlt || fullTitle;

    const safeDescription =
      description?.trim() ||
      'TSL Sustainability and TSL Academy deliver ESG advisory, IFRS S1 and S2 readiness, Scope 1 and 2 GHG accounting, and ISSB Training Partner executive programmes in Accra, Ghana.';

    upsertMeta('meta[name="description"]', 'name', 'description', safeDescription);
    upsertMeta('meta[name="robots"]', 'name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow');
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', safeDescription);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    upsertMeta('meta[property="og:type"]', 'property', 'og:type', type);
    upsertMeta('meta[property="og:image"]', 'property', 'og:image', ogImage);
    upsertMeta('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', ogImage);
    upsertMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', ogImageAlt);
    upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', fullTitle);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', safeDescription);
    upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage);
    upsertMeta('meta[name="twitter:image:alt"]', 'name', 'twitter:image:alt', ogImageAlt);
    upsertCanonical(canonicalUrl);

    const scriptId = 'tsl-route-jsonld';
    const existing = document.getElementById(scriptId);
    if (serializedJsonLd) {
      const script = (existing as HTMLScriptElement | null) ?? document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      script.textContent = serializedJsonLd;
      if (!existing) {
        document.head.appendChild(script);
      }
    } else if (existing) {
      existing.remove();
    }
  }, [title, description, path, image, imageAlt, fallbackImage, siteFallback, type, noIndex, serializedJsonLd]);
}

export function buildOrganizationJsonLd(settings?: {
  org_name?: string;
  tagline?: string | null;
  logo_url?: string | null;
  primary_email?: string | null;
  support_phone?: string | null;
  address?: string | null;
  social_links?: unknown;
}): Record<string, unknown> {
  const socials =
    settings?.social_links && typeof settings.social_links === 'object'
      ? Object.values(settings.social_links as Record<string, unknown>).filter(
          (v): v is string => typeof v === 'string' && v.startsWith('http')
        )
      : ['https://www.youtube.com/channel/UCBFCYxm31dw2EGDFz2QGdAg'];

  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'EducationalOrganization'],
    name: settings?.org_name || 'TSL Sustainability Ltd',
    alternateName: 'TSL Academy',
    url: SITE_URL,
    logo: settings?.logo_url || TSL_DEFAULT_LOGO_URL,
    slogan: settings?.tagline || "Tomorrow's Prosperity, Today's Responsibility",
    email: settings?.primary_email || 'info@tslsustainability.com',
    telephone: settings?.support_phone || '+233 535 065 476',
    address: {
      '@type': 'PostalAddress',
      streetAddress:
        settings?.address || 'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates',
      addressLocality: 'Accra',
      addressCountry: 'GH',
    },
    sameAs: socials,
  };
}

/**
 * Privacy-preserving first-party telemetry & Core Web Vitals engine for TSL Sustainability.
 *
 * Compliance guarantees (Ghana Data Protection Act, 2012 — Act 843):
 *  - Behavioral funnel events (`page_view`, `cta_click`, `form_open`, `form_submit`,
 *    `registration_started`, `registration_completed`, `payment_completed`, `search`,
 *    `outbound_click`) fire ONLY when the visitor has explicitly granted `analytics` consent
 *    via `tsl_consent` (`src/lib/consent.ts`).
 *  - Anonymous Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`) record strictly technical
 *    performance metrics with zero PII, zero cookies, and zero session identifiers.
 *  - Never blocks rendering, never throws uncaught exceptions, and uses `sendBeacon` / `keepalive`.
 */

import { hasConsent } from './consent';

export type TelemetryEventType =
  | 'page_view'
  | 'cta_click'
  | 'form_open'
  | 'form_submit'
  | 'registration_started'
  | 'registration_completed'
  | 'payment_completed'
  | 'search'
  | 'outbound_click';

export type TrafficSource =
  | 'organic_search'
  | 'ai_search'
  | 'direct'
  | 'social'
  | 'referral'
  | 'campaign';

export type WebVitalMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';
export type DeviceType = 'mobile' | 'tablet' | 'desktop';

const SESSION_KEY = 'tsl_anon_session_v1';
const TELEMETRY_ENDPOINT = '/api/telemetry';

const AI_SEARCH_HOSTS = [
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'perplexity.ai',
  'claude.ai',
  'anthropic.com',
  'gemini.google.com',
  'bard.google.com',
  'copilot.microsoft.com',
  'you.com',
  'phind.com',
  'meta.ai',
  'poe.com',
  'grok.com',
  'x.ai',
  'kagi.com',
  'deepseek.com',
];

const ORGANIC_SEARCH_HOSTS = [
  'google.',
  'bing.com',
  'duckduckgo.com',
  'search.yahoo.com',
  'yahoo.com',
  'ecosia.org',
  'search.brave.com',
  'startpage.com',
  'baidu.com',
  'yandex.',
  'qwant.com',
];

const SOCIAL_HOSTS = [
  'linkedin.com',
  'lnkd.in',
  'twitter.com',
  'x.com',
  't.co',
  'facebook.com',
  'fb.com',
  'm.facebook.com',
  'l.facebook.com',
  'instagram.com',
  'l.instagram.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'whatsapp.com',
  'wa.me',
  'threads.net',
  'reddit.com',
];

interface AttributionSnapshot {
  referrer_host: string | null;
  traffic_source: TrafficSource;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

let cachedAttribution: AttributionSnapshot | null = null;
let vitalsInitialized = false;
let delegationInstalled = false;

function matchesHost(host: string, patterns: readonly string[]): boolean {
  return patterns.some((p) => {
    if (p.endsWith('.')) return host === p.slice(0, -1) || host.includes(p);
    return host === p || host.endsWith(`.${p}`);
  });
}

export function getDeviceType(): DeviceType {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth || 1280;
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

export function classifyTrafficSource(
  referrer: string,
  search: string,
  currentHostname = ''
): AttributionSnapshot {
  const params = new URLSearchParams(search || '');
  const utm_source = params.get('utm_source')?.trim().slice(0, 80) || null;
  const utm_medium = params.get('utm_medium')?.trim().slice(0, 80) || null;
  const utm_campaign = params.get('utm_campaign')?.trim().slice(0, 100) || null;

  let referrer_host: string | null = null;
  if (referrer) {
    try {
      const parsed = new URL(referrer);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
      const ownHost = currentHostname.toLowerCase().replace(/^www\./, '');
      if (host && host !== ownHost) {
        referrer_host = host;
      }
    } catch {
      referrer_host = null;
    }
  }

  // Classify AI search first (covers both direct referrer and `?utm_source=chatgpt.com` / perplexity)
  const utmSrcLower = (utm_source || '').toLowerCase();
  if (
    (referrer_host && matchesHost(referrer_host, AI_SEARCH_HOSTS)) ||
    (utmSrcLower && AI_SEARCH_HOSTS.some((h) => utmSrcLower.includes(h.split('.')[0])))
  ) {
    return {
      referrer_host: referrer_host || (utm_source ? utmSrcLower : null),
      traffic_source: 'ai_search',
      utm_source,
      utm_medium,
      utm_campaign,
    };
  }

  if (utm_source || utm_medium || utm_campaign) {
    return {
      referrer_host,
      traffic_source: 'campaign',
      utm_source,
      utm_medium,
      utm_campaign,
    };
  }

  if (referrer_host) {
    if (matchesHost(referrer_host, ORGANIC_SEARCH_HOSTS)) {
      return {
        referrer_host,
        traffic_source: 'organic_search',
        utm_source,
        utm_medium,
        utm_campaign,
      };
    }
    if (matchesHost(referrer_host, SOCIAL_HOSTS)) {
      return {
        referrer_host,
        traffic_source: 'social',
        utm_source,
        utm_medium,
        utm_campaign,
      };
    }
    return {
      referrer_host,
      traffic_source: 'referral',
      utm_source,
      utm_medium,
      utm_campaign,
    };
  }

  return {
    referrer_host: null,
    traffic_source: 'direct',
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
  };
}

function getAttribution(): AttributionSnapshot {
  if (typeof window === 'undefined') {
    return {
      referrer_host: null,
      traffic_source: 'direct',
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
    };
  }

  const currentSearch = window.location.search || '';
  if (!cachedAttribution || currentSearch.includes('utm_')) {
    cachedAttribution = classifyTrafficSource(
      document.referrer || '',
      currentSearch,
      window.location.hostname || ''
    );
  }
  return cachedAttribution;
}

function getAnonymousSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return `ephemeral-${Date.now().toString(36)}`;
  }
}

function sanitizePath(rawPath?: string): string {
  const path = (rawPath || (typeof window !== 'undefined' ? window.location.pathname : '/')).trim();
  const clean = path.split('?')[0].split('#')[0] || '/';
  return clean.slice(0, 200);
}

function sanitizeMetadata(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const blocked = new Set(['email', 'phone', 'password', 'token', 'secret', 'full_name', 'name']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (blocked.has(k.toLowerCase())) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 140);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
  }
  return out;
}

function sendBeaconPayload(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  // Skip telemetry inside internal admin routes
  if (window.location.pathname.startsWith('/admin')) return;

  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon(TELEMETRY_ENDPOINT, blob);
      if (queued) return;
    }
  } catch {
    // Fall back to keepalive fetch below
  }

  try {
    void fetch(TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never disrupt UI
  }
}

/**
 * Records a consent-gated behavioral funnel event to `POST /api/telemetry`.
 * Automatically respects Ghana Act 843 `analytics` cookie consent.
 */
export function trackFunnelEvent(
  eventType: TelemetryEventType,
  options?: {
    path?: string;
    ctaId?: string | null;
    ctaLabel?: string | null;
    metadata?: Record<string, unknown>;
  }
): void {
  if (typeof window === 'undefined') return;
  if (!hasConsent('analytics')) return;
  if (window.location.pathname.startsWith('/admin')) return;

  const attr = getAttribution();
  sendBeaconPayload({
    kind: 'event',
    session_id: getAnonymousSessionId(),
    event_type: eventType,
    path: sanitizePath(options?.path),
    cta_id: options?.ctaId ? options.ctaId.trim().slice(0, 80) : null,
    cta_label: options?.ctaLabel ? options.ctaLabel.trim().slice(0, 120) : null,
    referrer_host: attr.referrer_host,
    traffic_source: attr.traffic_source,
    utm_source: attr.utm_source,
    utm_medium: attr.utm_medium,
    utm_campaign: attr.utm_campaign,
    device_type: getDeviceType(),
    analytics_consented: true,
    metadata: sanitizeMetadata(options?.metadata),
  });
}

export function trackPageView(path?: string): void {
  trackFunnelEvent('page_view', { path });
}

export function trackCtaClick(
  ctaId: string,
  ctaLabel: string,
  metadata?: Record<string, unknown>
): void {
  trackFunnelEvent('cta_click', {
    ctaId,
    ctaLabel,
    metadata,
  });
}

function rateVital(metric: WebVitalMetricName, value: number): WebVitalRating {
  switch (metric) {
    case 'LCP':
      return value <= 2500 ? 'good' : value <= 4000 ? 'needs-improvement' : 'poor';
    case 'INP':
      return value <= 200 ? 'good' : value <= 500 ? 'needs-improvement' : 'poor';
    case 'CLS':
      return value <= 0.1 ? 'good' : value <= 0.25 ? 'needs-improvement' : 'poor';
    case 'FCP':
      return value <= 1800 ? 'good' : value <= 3000 ? 'needs-improvement' : 'poor';
    case 'TTFB':
      return value <= 800 ? 'good' : value <= 1800 ? 'needs-improvement' : 'poor';
  }
}

function reportVital(metricName: WebVitalMetricName, rawValue: number, navType?: string): void {
  if (!Number.isFinite(rawValue) || rawValue < 0) return;
  const rounded =
    metricName === 'CLS' ? Math.round(rawValue * 10000) / 10000 : Math.round(rawValue * 10) / 10;

  sendBeaconPayload({
    kind: 'vital',
    path: sanitizePath(),
    metric_name: metricName,
    metric_value: rounded,
    rating: rateVital(metricName, rounded),
    device_type: getDeviceType(),
    navigation_type: navType || 'navigate',
  });
}

/**
 * Installs native browser `PerformanceObserver` listeners to capture anonymous
 * Core Web Vitals (`LCP`, `INP`, `CLS`, `FCP`, `TTFB`) with zero PII.
 */
export function initWebVitalsObserver(): () => void {
  if (typeof window === 'undefined' || vitalsInitialized) return () => {};
  if (window.location.pathname.startsWith('/admin')) return () => {};
  vitalsInitialized = true;

  const sent = new Set<WebVitalMetricName>();
  const observers: PerformanceObserver[] = [];

  let navType = 'navigate';
  try {
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (navEntries && navEntries[0]) {
      navType = navEntries[0].type || 'navigate';
      const ttfb = navEntries[0].responseStart;
      if (ttfb > 0 && !sent.has('TTFB')) {
        sent.add('TTFB');
        reportVital('TTFB', ttfb, navType);
      }
    }
  } catch {
    // Ignore unsupported navigation timing
  }

  let latestLcp = 0;
  let maxInp = 0;
  let maxCls = 0;
  let sessionCls = 0;
  let sessionStart = 0;
  let prevShiftTime = 0;

  const observe = (
    init: PerformanceObserverInit,
    handler: (list: PerformanceObserverEntryList) => void
  ) => {
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      const obs = new PerformanceObserver(handler);
      obs.observe(init);
      observers.push(obs);
    } catch {
      // Metric entry type not supported in this browser
    }
  };

  // FCP
  observe({ type: 'paint', buffered: true }, (list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === 'first-contentful-paint' && !sent.has('FCP')) {
        sent.add('FCP');
        reportVital('FCP', entry.startTime, navType);
      }
    }
  });

  // LCP
  observe({ type: 'largest-contentful-paint', buffered: true }, (list) => {
    const entries = list.getEntries();
    const last = entries[entries.length - 1];
    if (last && last.startTime > 0) {
      latestLcp = last.startTime;
    }
  });

  // CLS (session window algorithm)
  observe({ type: 'layout-shift', buffered: true }, (list) => {
    for (const raw of list.getEntries()) {
      const entry = raw as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
      if (entry.hadRecentInput || typeof entry.value !== 'number') continue;
      if (
        sessionStart === 0 ||
        entry.startTime - prevShiftTime > 1000 ||
        entry.startTime - sessionStart > 5000
      ) {
        sessionStart = entry.startTime;
        sessionCls = 0;
      }
      prevShiftTime = entry.startTime;
      sessionCls += entry.value;
      if (sessionCls > maxCls) maxCls = sessionCls;
    }
  });

  // INP (Interaction to Next Paint)
  observe(
    { type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit,
    (list) => {
      for (const raw of list.getEntries()) {
        const entry = raw as PerformanceEntry & { interactionId?: number };
        if (entry.interactionId && entry.interactionId > 0 && entry.duration > maxInp) {
          maxInp = entry.duration;
        }
      }
    }
  );

  const flushDeferredVitals = () => {
    if (latestLcp > 0 && !sent.has('LCP')) {
      sent.add('LCP');
      reportVital('LCP', latestLcp, navType);
    }
    if (!sent.has('CLS')) {
      sent.add('CLS');
      reportVital('CLS', maxCls, navType);
    }
    if (maxInp > 0 && !sent.has('INP')) {
      sent.add('INP');
      reportVital('INP', maxInp, navType);
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flushDeferredVitals();
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flushDeferredVitals);

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', flushDeferredVitals);
    for (const obs of observers) {
      try {
        obs.disconnect();
      } catch {
        // ignore
      }
    }
    vitalsInitialized = false;
  };
}

/**
 * Installs a single lightweight delegated document click listener that tracks:
 *  - Any element carrying `data-cta="<id>"` (optional `data-cta-label="<label>"`)
 *  - Outbound external links (`<a href="https://...">` pointing to another domain)
 */
export function installCtaDelegation(): () => void {
  if (typeof document === 'undefined' || delegationInstalled) return () => {};
  delegationInstalled = true;

  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const ctaEl = target.closest<HTMLElement>('[data-cta]');
    if (ctaEl) {
      const ctaId = ctaEl.getAttribute('data-cta')?.trim();
      if (ctaId) {
        const explicitLabel = ctaEl.getAttribute('data-cta-label')?.trim();
        const fallbackLabel = (ctaEl.textContent || '').replace(/\s+/g, ' ').trim();
        trackCtaClick(ctaId, explicitLabel || fallbackLabel || ctaId);
      }
      return;
    }

    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (anchor) {
      const href = anchor.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        try {
          const url = new URL(href);
          if (url.hostname && url.hostname !== window.location.hostname) {
            trackFunnelEvent('outbound_click', {
              ctaId: 'outbound_link',
              ctaLabel: (anchor.textContent || url.hostname).replace(/\s+/g, ' ').trim(),
              metadata: { target_host: url.hostname },
            });
          }
        } catch {
          // ignore malformed href
        }
      }
    }
  };

  document.addEventListener('click', onClick, { capture: true, passive: true });
  return () => {
    document.removeEventListener('click', onClick, { capture: true });
    delegationInstalled = false;
  };
}

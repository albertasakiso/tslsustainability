import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  applyCors,
  checkRateLimit,
  getAdminSupabase,
  getClientIp,
  parseBody,
  sendJson,
} from './_lib/supabase';

const MAX_TELEMETRY_BYTES = 64 * 1024; // 64 KB cap for lightweight beacons

const EVENT_TYPES = [
  'page_view',
  'cta_click',
  'form_open',
  'form_submit',
  'registration_started',
  'registration_completed',
  'payment_completed',
  'search',
  'outbound_click',
] as const;

const TRAFFIC_SOURCES = [
  'organic_search',
  'ai_search',
  'direct',
  'social',
  'referral',
  'campaign',
] as const;

const VITAL_NAMES = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const;
const VITAL_RATINGS = ['good', 'needs-improvement', 'poor'] as const;
const DEVICE_TYPES = ['desktop', 'tablet', 'mobile'] as const;

const FORBIDDEN_PII_KEY_RE = /(email|phone|mobile|password|passwd|secret|token|cookie|address|tin|ssn|card)/i;

const analyticsEventSchema = z.object({
  kind: z.literal('event'),
  session_id: z.string().trim().min(4).max(128),
  event_type: z.enum(EVENT_TYPES),
  path: z.string().trim().min(1).max(300),
  cta_id: z.string().trim().max(120).optional().nullable(),
  cta_label: z.string().trim().max(160).optional().nullable(),
  referrer_host: z.string().trim().max(180).optional().nullable(),
  traffic_source: z.enum(TRAFFIC_SOURCES).default('direct'),
  utm_source: z.string().trim().max(120).optional().nullable(),
  utm_medium: z.string().trim().max(120).optional().nullable(),
  utm_campaign: z.string().trim().max(160).optional().nullable(),
  device_type: z.enum(DEVICE_TYPES).default('desktop'),
  analytics_consented: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const webVitalSchema = z.object({
  kind: z.literal('vital'),
  path: z.string().trim().min(1).max(300),
  metric_name: z.enum(VITAL_NAMES),
  metric_value: z.number().finite().min(0).max(600_000),
  rating: z.enum(VITAL_RATINGS).optional(),
  device_type: z.enum(DEVICE_TYPES).default('desktop'),
  navigation_type: z.string().trim().max(64).optional().nullable(),
});

const singleBeaconSchema = z.discriminatedUnion('kind', [
  analyticsEventSchema,
  webVitalSchema,
]);

const batchBeaconSchema = z.object({
  items: z.array(singleBeaconSchema).min(1).max(20),
  analytics_consented: z.boolean().optional(),
});

const telemetryPayloadSchema = z.union([singleBeaconSchema, batchBeaconSchema]);

function normalizePathname(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  const withoutQuery = trimmed.split('?')[0].split('#')[0];
  if (withoutQuery.startsWith('/')) return withoutQuery.slice(0, 300);
  try {
    const parsed = new URL(withoutQuery);
    return (parsed.pathname || '/').slice(0, 300);
  } catch {
    return `/${withoutQuery.replace(/^\/+/, '')}`.slice(0, 300);
  }
}

function sanitizeMetadata(raw?: Record<string, unknown>): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string | number | boolean> = {};
  let keys = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (keys >= 12) break;
    if (!k || k.length > 64 || FORBIDDEN_PII_KEY_RE.test(k)) continue;
    if (typeof v === 'string') {
      out[k] = v.slice(0, 200);
      keys += 1;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
      keys += 1;
    } else if (typeof v === 'boolean') {
      out[k] = v;
      keys += 1;
    }
  }
  return out;
}

function deriveVitalRating(
  name: (typeof VITAL_NAMES)[number],
  value: number
): (typeof VITAL_RATINGS)[number] {
  switch (name) {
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

function hasBrowserPrivacyOptOut(req: VercelRequest): boolean {
  const dnt = String(req.headers['dnt'] ?? '').trim();
  const gpc = String(req.headers['sec-gpc'] ?? '').trim();
  return dnt === '1' || gpc === '1';
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'POST, OPTIONS' })) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`telemetry:${ip}`, 120, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Telemetry rate limit exceeded.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  // Handle sendBeacon text/plain JSON payloads gracefully
  if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
    try {
      req.body = JSON.parse(req.body);
    } catch {
      // let parseBody return 400
    }
  }

  const parsed = parseBody(req, telemetryPayloadSchema, MAX_TELEMETRY_BYTES);
  if (!parsed.ok) {
    sendJson(res, parsed.status ?? 400, {
      ok: false,
      error: parsed.error,
      issues: parsed.issues,
    });
    return;
  }

  const items = 'items' in parsed.data ? parsed.data.items : [parsed.data];
  const topConsent = 'items' in parsed.data ? parsed.data.analytics_consented : undefined;
  const dntOrGpc = hasBrowserPrivacyOptOut(req);

  const eventRows: Record<string, unknown>[] = [];
  const vitalRows: Record<string, unknown>[] = [];
  let skippedForPrivacy = 0;

  for (const item of items) {
    if (item.kind === 'event') {
      const explicitConsent = item.analytics_consented ?? topConsent;
      // Respect explicit decline OR DNT/GPC unless user explicitly consented in cookie banner
      if (explicitConsent === false || (dntOrGpc && explicitConsent !== true)) {
        skippedForPrivacy += 1;
        continue;
      }
      eventRows.push({
        session_id: item.session_id.slice(0, 128),
        event_type: item.event_type,
        path: normalizePathname(item.path),
        cta_id: item.cta_id?.trim() || null,
        cta_label: item.cta_label?.trim() || null,
        referrer_host: item.referrer_host?.trim().toLowerCase() || null,
        traffic_source: item.traffic_source,
        utm_source: item.utm_source?.trim() || null,
        utm_medium: item.utm_medium?.trim() || null,
        utm_campaign: item.utm_campaign?.trim() || null,
        device_type: item.device_type,
        metadata: sanitizeMetadata(item.metadata),
      });
    } else {
      const roundedVal = Number(item.metric_value.toFixed(3));
      vitalRows.push({
        path: normalizePathname(item.path),
        metric_name: item.metric_name,
        metric_value: roundedVal,
        rating: item.rating ?? deriveVitalRating(item.metric_name, roundedVal),
        device_type: item.device_type,
        navigation_type: item.navigation_type?.trim() || null,
      });
    }
  }

  if (eventRows.length === 0 && vitalRows.length === 0) {
    sendJson(res, 200, {
      ok: true,
      recorded_events: 0,
      recorded_vitals: 0,
      skipped_for_privacy: skippedForPrivacy,
    });
    return;
  }

  try {
    const untyped = getAdminSupabase() as unknown as SupabaseClient;
    const ops: Promise<{ error: { message: string } | null }>[] = [];

    if (eventRows.length > 0) {
      ops.push(
        Promise.resolve(untyped.from('analytics_events').insert(eventRows)).then((r) => ({
          error: r.error,
        }))
      );
    }
    if (vitalRows.length > 0) {
      ops.push(
        Promise.resolve(untyped.from('web_vitals_metrics').insert(vitalRows)).then((r) => ({
          error: r.error,
        }))
      );
    }

    const results = await Promise.all(ops);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      sendJson(res, 500, { ok: false, error: failed.error.message });
      return;
    }

    sendJson(res, 201, {
      ok: true,
      recorded_events: eventRows.length,
      recorded_vitals: vitalRows.length,
      skipped_for_privacy: skippedForPrivacy,
    });
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to record telemetry.',
    });
  }
}

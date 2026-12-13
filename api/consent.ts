import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { extractGuardPayload, verifyPublicFormGuard } from './_lib/antiAbuse';
import {
  applyCors,
  checkRateLimit,
  getAdminSupabase,
  getClientIp,
  parseBody,
  sendJson,
} from './_lib/supabase';

const cookieConsentSchema = z.object({
  type: z.literal('cookie_consent').default('cookie_consent'),
  anonymous_id: z.string().trim().min(4).max(128),
  categories: z.object({
    necessary: z.boolean().default(true),
    preferences: z.boolean().optional(),
    analytics: z.boolean().default(false),
    external_media: z.boolean().optional(),
    marketing: z.boolean().optional(),
    receipt_id: z.string().trim().max(128).optional(),
    gpc_detected: z.boolean().optional(),
  }),
  receipt_id: z.string().trim().max(128).optional(),
  gpc_detected: z.boolean().optional(),
  policy_version: z.string().trim().min(1).max(32).default('2026-12-v2'),
});

const accessibilityFeedbackSchema = z.object({
  type: z.literal('accessibility_feedback'),
  page_url: z.string().trim().min(1).max(500),
  message: z.string().trim().min(5).max(3000),
  contact: z.string().trim().max(200).optional().nullable(),
  assistive_tech: z.string().trim().max(200).optional().nullable(),
});

const consentRequestSchema = z.union([
  accessibilityFeedbackSchema,
  cookieConsentSchema,
]);

function hashUserAgent(ua: string): string {
  return crypto.createHash('sha256').update(ua || 'unknown').digest('hex');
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
  const limit = checkRateLimit(`consent:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many requests. Please wait before submitting again.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  const parsed = parseBody(req, consentRequestSchema);
  if (!parsed.ok) {
    sendJson(res, parsed.status ?? 400, { ok: false, error: parsed.error, issues: parsed.issues });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;

  try {
    if (parsed.data.type === 'accessibility_feedback') {
      const rawBody =
        typeof req.body === 'string'
          ? (JSON.parse(req.body || '{}') as Record<string, unknown>)
          : ((req.body ?? {}) as Record<string, unknown>);
      const guard = await verifyPublicFormGuard(
        req,
        extractGuardPayload('accessibility_feedback', rawBody)
      );
      if (!guard.ok) {
        if (guard.retryAfterSeconds) {
          res.setHeader('Retry-After', String(guard.retryAfterSeconds));
        }
        sendJson(res, guard.status, {
          ok: false,
          code: guard.code,
          error: guard.error,
        });
        return;
      }

      const { data, error } = await untyped
        .from('accessibility_feedback')
        .insert({
          page_url: parsed.data.page_url,
          message: parsed.data.message,
          contact: parsed.data.contact?.trim() || null,
          assistive_tech: parsed.data.assistive_tech?.trim() || null,
        })
        .select('id, created_at')
        .single();

      if (error) {
        sendJson(res, 500, { ok: false, error: error.message });
        return;
      }

      sendJson(res, 201, {
        ok: true,
        type: 'accessibility_feedback',
        id: data?.id,
        created_at: data?.created_at,
        message: 'Accessibility feedback recorded. Thank you for helping us improve access.',
      });
      return;
    }

    const uaHash = hashUserAgent(String(req.headers['user-agent'] ?? ''));
    const rawCats = parsed.data.categories;
    const externalMedia = Boolean(rawCats.external_media ?? rawCats.marketing ?? false);
    const receiptId = rawCats.receipt_id ?? parsed.data.receipt_id;
    const gpcDetected = Boolean(rawCats.gpc_detected ?? parsed.data.gpc_detected ?? false);
    const persistedCategories = {
      necessary: true,
      preferences: Boolean(rawCats.preferences ?? false),
      analytics: Boolean(rawCats.analytics),
      external_media: externalMedia,
      marketing: Boolean(rawCats.marketing ?? externalMedia),
      ...(receiptId ? { receipt_id: receiptId } : {}),
      gpc_detected: gpcDetected,
    };

    const { data, error } = await untyped
      .from('cookie_consents')
      .insert({
        anonymous_id: parsed.data.anonymous_id,
        categories: persistedCategories,
        policy_version: parsed.data.policy_version,
        user_agent_hash: uaHash,
      })
      .select('id, policy_version, categories, created_at')
      .single();

    if (error) {
      sendJson(res, 500, { ok: false, error: error.message });
      return;
    }

    sendJson(res, 201, {
      ok: true,
      type: 'cookie_consent',
      id: data?.id,
      policy_version: data?.policy_version,
      categories: data?.categories ?? persistedCategories,
      created_at: data?.created_at,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to record consent or feedback.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

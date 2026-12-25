import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest } from '@vercel/node';
import type { Database, Json } from '../../src/lib/database.types';
import { getAdminSupabase, getClientIp } from './supabase';

export type AntiAbuseSettings = Database['public']['Tables']['email_anti_abuse_settings']['Row'];
export type CaptchaMode = 'turnstile' | 'svg_math';

export interface PublicFormGuardInput {
  form_type: string;
  honeypot?: string | null;
  started_at?: number | string | null;
  captcha_mode?: CaptchaMode | null;
  turnstile_token?: string | null;
  challenge_id?: string | null;
  challenge_answer?: string | number | null;
}

export interface CaptchaRuntimeInfo {
  mode: CaptchaMode;
  turnstileSecretConfigured: boolean;
  turnstileSiteKey: string | null;
}

export interface IssuedSvgMathChallenge {
  challenge_id: string;
  svg_data_uri: string;
  prompt: string;
  expires_in_seconds: number;
}

export type PublicFormGuardResult =
  | {
      ok: true;
      ipHash: string;
      settings: AntiAbuseSettings;
      captchaMode: CaptchaMode;
    }
  | {
      ok: false;
      status: number;
      code:
        | 'honeypot_triggered'
        | 'timing_too_fast'
        | 'rate_limited'
        | 'captcha_failed';
      error: string;
      retryAfterSeconds?: number;
    };

export type OutboundEmailGuardResult =
  | {
      allowed: true;
      todayCount: number;
      dailyCap: number;
      settings: AntiAbuseSettings;
    }
  | {
      allowed: false;
      code:
        | 'master_switch_blocked'
        | 'unverified_reply_blocked'
        | 'daily_cap_blocked';
      reason: string;
    };

const FAIL_CLOSED_SETTINGS: AntiAbuseSettings = {
  id: 1,
  outbound_email_enabled: false,
  disable_unverified_external_replies: true,
  require_captcha_public_forms: true,
  turnstile_site_key: null,
  rate_limit_max_submissions: 5,
  rate_limit_window_minutes: 15,
  min_form_fill_ms: 2500,
  daily_outbound_email_cap: 250,
  internal_alert_recipients: [],
  updated_at: new Date(0).toISOString(),
};

function getHmacSecret(): string {
  return (
    process.env.ANTI_ABUSE_HMAC_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    'tsl-sustainability-anti-abuse-fallback-key'
  );
}

export function hmacHash(scope: string, value: string): string {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`${scope}:${value}`)
    .digest('hex');
}

export function hashClientIp(ip: string): string {
  return hmacHash('ip', (ip || 'unknown').trim().toLowerCase());
}

export function extractEmailDomain(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0 || atIdx >= trimmed.length - 1) return null;
  return trimmed.slice(atIdx + 1);
}

/**
 * Loads `email_anti_abuse_settings` (id = 1) with strict FAIL-CLOSED semantics:
 * if PostgreSQL cannot be reached or the row is missing, outbound email is
 * automatically blocked (`outbound_email_enabled: false`), unverified external
 * replies stay disabled, and CAPTCHA stays mandatory.
 */
export async function loadAntiAbuseSettings(): Promise<{
  settings: AntiAbuseSettings;
  failedClosed: boolean;
}> {
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from('email_anti_abuse_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return { settings: { ...FAIL_CLOSED_SETTINGS }, failedClosed: true };
    }
    return { settings: data, failedClosed: false };
  } catch {
    return { settings: { ...FAIL_CLOSED_SETTINGS }, failedClosed: true };
  }
}

export function resolveCaptchaRuntime(settings: AntiAbuseSettings): CaptchaRuntimeInfo {
  const turnstileSecretConfigured = Boolean((process.env.TURNSTILE_SECRET_KEY || '').trim());
  const turnstileSiteKey =
    (
      process.env.TURNSTILE_SITE_KEY ||
      process.env.VITE_TURNSTILE_SITE_KEY ||
      settings.turnstile_site_key ||
      ''
    ).trim() || null;

  const mode: CaptchaMode =
    turnstileSecretConfigured && Boolean(turnstileSiteKey) ? 'turnstile' : 'svg_math';

  return {
    mode,
    turnstileSecretConfigured,
    turnstileSiteKey,
  };
}

export async function logAntiAbuseEvent(params: {
  eventType: string;
  formType?: string | null;
  ipHash?: string | null;
  recipientDomain?: string | null;
  providerKey?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const supabase = getAdminSupabase();
    await supabase.from('email_anti_abuse_logs').insert({
      event_type: params.eventType,
      form_type: params.formType ?? null,
      ip_hash: params.ipHash ?? null,
      recipient_domain: params.recipientDomain ?? null,
      provider_key: params.providerKey ?? null,
      details: (params.details ?? {}) as Json,
    });
  } catch {
    // Non-fatal so audit logging does not obscure security decisions.
  }
}

function buildMathChallengeSvg(expression: string): string {
  const chars = expression.split('');
  const startX = 22;
  const stepX = Math.floor(176 / Math.max(chars.length, 1));
  const noiseLines: string[] = [];

  for (let i = 0; i < 5; i += 1) {
    const x1 = crypto.randomInt(4, 50);
    const y1 = crypto.randomInt(6, 58);
    const x2 = crypto.randomInt(170, 216);
    const y2 = crypto.randomInt(6, 58);
    const stroke = i % 2 === 0 ? '#94a3b8' : '#cbd5e1';
    noiseLines.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.2" opacity="0.55" />`
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 14; i += 1) {
    const cx = crypto.randomInt(8, 212);
    const cy = crypto.randomInt(8, 56);
    dots.push(`<circle cx="${cx}" cy="${cy}" r="1.4" fill="#64748b" opacity="0.35" />`);
  }

  const glyphs = chars
    .map((ch, idx) => {
      const x = startX + idx * stepX + crypto.randomInt(-2, 3);
      const y = 41 + crypto.randomInt(-4, 5);
      const rot = crypto.randomInt(-9, 10);
      const color = ch === '+' || ch === '-' || ch === '=' || ch === '?' ? '#0C6460' : '#0f172a';
      return `<text x="${x}" y="${y}" fill="${color}" font-family="ui-monospace,Consolas,monospace" font-size="25" font-weight="700" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="64" viewBox="0 0 220 64" role="img" aria-label="Security arithmetic challenge">',
    '<rect width="220" height="64" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" />',
    ...noiseLines,
    ...dots,
    glyphs,
    '</svg>',
  ].join('');

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export async function issueSvgMathChallenge(
  req: VercelRequest
): Promise<IssuedSvgMathChallenge> {
  const useSubtraction = crypto.randomInt(0, 2) === 1;
  let a = crypto.randomInt(4, 19);
  let b = crypto.randomInt(2, 13);
  if (useSubtraction && b >= a) {
    a = b + crypto.randomInt(2, 11);
  }
  const answer = useSubtraction ? a - b : a + b;
  const expression = `${a} ${useSubtraction ? '-' : '+'} ${b} = ?`;

  const challengeToken = crypto.randomBytes(18).toString('base64url');
  const tokenHash = hmacHash('captcha_token', challengeToken);
  const answerHash = hmacHash('captcha_answer', String(answer));
  const ipHash = hashClientIp(getClientIp(req));
  const ttlSeconds = 300;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  const supabase = getAdminSupabase();
  const { error } = await supabase.from('captcha_challenges').insert({
    token_hash: tokenHash,
    answer_hash: answerHash,
    ip_hash: ipHash,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Unable to issue security challenge: ${error.message}`);
  }

  // Best-effort cleanup of expired challenges older than 1 hour
  const staleCutoff = new Date(Date.now() - 3600_000).toISOString();
  try {
    await supabase.from('captcha_challenges').delete().lt('expires_at', staleCutoff);
  } catch {
    // non-fatal
  }

  return {
    challenge_id: challengeToken,
    svg_data_uri: buildMathChallengeSvg(expression),
    prompt: 'Enter the numeric result shown in the security image.',
    expires_in_seconds: ttlSeconds,
  };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyTurnstileToken(token: string, ip: string): Promise<boolean> {
  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret || !token.trim()) return false;

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token.trim());
  if (ip && ip !== 'unknown') form.set('remoteip', ip);

  try {
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!resp.ok) return false;
    const data = (await resp.json().catch(() => ({}))) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

async function verifySvgMathChallenge(
  challengeId: string,
  answerRaw: string | number
): Promise<{ valid: boolean; reason: string }> {
  const token = challengeId.trim();
  const normalizedAnswer = String(answerRaw).trim();
  if (!token || !/^-?\d{1,4}$/.test(normalizedAnswer)) {
    return { valid: false, reason: 'missing_or_malformed_answer' };
  }

  const tokenHash = hmacHash('captcha_token', token);
  const nowIso = new Date().toISOString();
  const supabase = getAdminSupabase();

  // Atomically claim single-use challenge to prevent replay/race attacks
  const { data: claimed, error } = await supabase
    .from('captcha_challenges')
    .update({ used_at: nowIso })
    .eq('token_hash', tokenHash)
    .is('used_at', null)
    .gt('expires_at', nowIso)
    .select('id, answer_hash')
    .maybeSingle();

  if (error || !claimed) {
    return { valid: false, reason: 'invalid_expired_or_replayed_challenge' };
  }

  const expectedHash = hmacHash('captcha_answer', normalizedAnswer);
  if (!timingSafeHexEqual(claimed.answer_hash, expectedHash)) {
    return { valid: false, reason: 'incorrect_answer' };
  }

  return { valid: true, reason: 'verified' };
}

function parseStartedAtMs(value: number | string | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value.trim());
    if (Number.isFinite(asNum)) {
      return asNum > 1e12 ? asNum : asNum * 1000;
    }
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

/**
 * Full public-form anti-abuse enforcement pipeline:
 *  1. Honeypot check
 *  2. Minimum human fill-time check
 *  3. Persistent PostgreSQL IP + form_type rate limit
 *  4. Mandatory CAPTCHA verification (Turnstile if configured, else single-use SVG math)
 */
export async function verifyPublicFormGuard(
  req: VercelRequest,
  input: PublicFormGuardInput
): Promise<PublicFormGuardResult> {
  const { settings } = await loadAntiAbuseSettings();
  const runtime = resolveCaptchaRuntime(settings);
  const clientIp = getClientIp(req);
  const ipHash = hashClientIp(clientIp);
  const formType = input.form_type;

  // 1. Honeypot trap
  if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
    await logAntiAbuseEvent({
      eventType: 'honeypot_triggered',
      formType,
      ipHash,
      details: { honeypot_length: input.honeypot.trim().length },
    });
    return {
      ok: false,
      status: 400,
      code: 'honeypot_triggered',
      error: 'Submission blocked by automated anti-spam verification.',
    };
  }

  // 2. Minimum form fill timing
  if (settings.min_form_fill_ms > 0) {
    const startedMs = parseStartedAtMs(input.started_at);
    const elapsedMs = startedMs !== null ? Date.now() - startedMs : -1;
    if (startedMs === null || elapsedMs < settings.min_form_fill_ms || elapsedMs > 24 * 3600_000) {
      await logAntiAbuseEvent({
        eventType: 'timing_too_fast',
        formType,
        ipHash,
        details: { elapsed_ms: elapsedMs, min_required_ms: settings.min_form_fill_ms },
      });
      return {
        ok: false,
        status: 400,
        code: 'timing_too_fast',
        error: 'Form submitted too quickly. Please review your details and try again.',
      };
    }
  }

  // 3. Persistent PostgreSQL rate limit (`form_rate_limits`)
  const supabase = getAdminSupabase();
  const windowMinutes = Math.max(1, settings.rate_limit_window_minutes);
  const maxSubmissions = Math.max(1, settings.rate_limit_max_submissions);
  const windowStartIso = new Date(Date.now() - windowMinutes * 60_000).toISOString();

  const { count, error: rlErr } = await supabase
    .from('form_rate_limits')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .eq('form_type', formType)
    .gte('created_at', windowStartIso);

  if (rlErr || (count ?? 0) >= maxSubmissions) {
    await logAntiAbuseEvent({
      eventType: 'rate_limited',
      formType,
      ipHash,
      details: {
        recent_count: count ?? null,
        max_submissions: maxSubmissions,
        window_minutes: windowMinutes,
        db_error: rlErr?.message ?? null,
      },
    });
    return {
      ok: false,
      status: 429,
      code: 'rate_limited',
      retryAfterSeconds: windowMinutes * 60,
      error: `Too many submissions received. Please wait ${windowMinutes} minute(s) before trying again.`,
    };
  }

  // 4. Mandatory CAPTCHA verification
  if (settings.require_captcha_public_forms) {
    if (runtime.mode === 'turnstile') {
      const token = (input.turnstile_token || '').trim();
      const verified = await verifyTurnstileToken(token, clientIp);
      if (!verified) {
        await logAntiAbuseEvent({
          eventType: 'captcha_failed',
          formType,
          ipHash,
          details: { mode: 'turnstile', has_token: Boolean(token) },
        });
        return {
          ok: false,
          status: 400,
          code: 'captcha_failed',
          error: 'Security verification failed. Please complete the Cloudflare Turnstile check and try again.',
        };
      }
    } else {
      const challengeId = (input.challenge_id || '').trim();
      const challengeAnswer = input.challenge_answer ?? '';
      const result = await verifySvgMathChallenge(challengeId, challengeAnswer);
      if (!result.valid) {
        await logAntiAbuseEvent({
          eventType: 'captcha_failed',
          formType,
          ipHash,
          details: { mode: 'svg_math', reason: result.reason },
        });
        return {
          ok: false,
          status: 400,
          code: 'captcha_failed',
          error: 'Security answer was incorrect or expired. Please refresh the challenge and try again.',
        };
      }
    }
  }

  // 5. Record persistent rate-limit hit, prune stale rows (>24h) & audit allowed submission
  await supabase.from('form_rate_limits').insert({
    ip_hash: ipHash,
    form_type: formType,
  });

  try {
    const staleRlCutoff = new Date(Date.now() - 24 * 3600_000).toISOString();
    await supabase.from('form_rate_limits').delete().lt('created_at', staleRlCutoff);
  } catch {
    // non-fatal cleanup
  }

  await logAntiAbuseEvent({
    eventType: 'submission_allowed',
    formType,
    ipHash,
    details: { captcha_mode: runtime.mode, captcha_enforced: settings.require_captcha_public_forms },
  });

  return {
    ok: true,
    ipHash,
    settings,
    captchaMode: runtime.mode,
  };
}

/**
 * Persistent PostgreSQL rate-limit check & recorder for non-browser machine endpoints
 * (e.g. public MCP `submit_inquiry`) using `form_rate_limits`.
 */
export async function enforcePersistentRateLimit(
  req: VercelRequest,
  formType: string
): Promise<
  | { allowed: true; ipHash: string }
  | { allowed: false; retryAfterSeconds: number; error: string }
> {
  const { settings } = await loadAntiAbuseSettings();
  const ipHash = hashClientIp(getClientIp(req));
  const supabase = getAdminSupabase();
  const windowMinutes = Math.max(1, settings.rate_limit_window_minutes);
  const maxSubmissions = Math.max(1, settings.rate_limit_max_submissions);
  const windowStartIso = new Date(Date.now() - windowMinutes * 60_000).toISOString();

  const { count, error: rlErr } = await supabase
    .from('form_rate_limits')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .eq('form_type', formType)
    .gte('created_at', windowStartIso);

  if (rlErr || (count ?? 0) >= maxSubmissions) {
    await logAntiAbuseEvent({
      eventType: 'rate_limited',
      formType,
      ipHash,
      details: {
        recent_count: count ?? null,
        max_submissions: maxSubmissions,
        window_minutes: windowMinutes,
        db_error: rlErr?.message ?? null,
      },
    });
    return {
      allowed: false,
      retryAfterSeconds: windowMinutes * 60,
      error: `Rate limit exceeded for ${formType}. Please wait ${windowMinutes} minute(s) before trying again.`,
    };
  }

  await supabase.from('form_rate_limits').insert({
    ip_hash: ipHash,
    form_type: formType,
  });

  try {
    const staleRlCutoff = new Date(Date.now() - 24 * 3600_000).toISOString();
    await supabase.from('form_rate_limits').delete().lt('created_at', staleRlCutoff);
  } catch {
    // non-fatal cleanup
  }

  return { allowed: true, ipHash };
}

export async function getTodayOutboundEmailCount(): Promise<{
  count: number;
  error: boolean;
}> {
  try {
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const supabase = getAdminSupabase();
    const { count, error } = await supabase
      .from('email_anti_abuse_logs')
      .select('id', { count: 'exact', head: true })
      .eq('event_type', 'outbound_email_allowed')
      .gte('created_at', startOfUtcDay.toISOString());

    if (error) return { count: 0, error: true };
    return { count: count ?? 0, error: false };
  } catch {
    return { count: 0, error: true };
  }
}

/**
 * Central fail-closed outbound email enforcement gate.
 * MUST be invoked before ANY outbound SMTP / REST email dispatch.
 */
export async function assertOutboundEmailAllowed(params: {
  isAdminAction: boolean;
  isVerifiedPaidTransaction: boolean;
  recipientEmail: string;
  providerKey: string;
  formType?: string | null;
  context?: string;
}): Promise<OutboundEmailGuardResult> {
  const { settings, failedClosed } = await loadAntiAbuseSettings();
  const recipientDomain = extractEmailDomain(params.recipientEmail);

  // 1. Fail-closed / Master Outbound Email Kill Switch
  if (failedClosed || !settings.outbound_email_enabled) {
    await logAntiAbuseEvent({
      eventType: 'master_switch_blocked',
      formType: params.formType ?? null,
      recipientDomain,
      providerKey: params.providerKey,
      details: {
        failed_closed: failedClosed,
        is_admin_action: params.isAdminAction,
        is_verified_paid_transaction: params.isVerifiedPaidTransaction,
        context: params.context ?? null,
      },
    });
    return {
      allowed: false,
      code: 'master_switch_blocked',
      reason: failedClosed
        ? 'Outbound email blocked (fail-closed: anti-abuse configuration unavailable).'
        : 'Outbound email dispatch is currently paused via the Admin Master Kill Switch.',
    };
  }

  // 2. Strictly prohibit automated replies to unverified external form submitters
  if (
    settings.disable_unverified_external_replies &&
    !params.isAdminAction &&
    !params.isVerifiedPaidTransaction
  ) {
    await logAntiAbuseEvent({
      eventType: 'unverified_reply_blocked',
      formType: params.formType ?? null,
      recipientDomain,
      providerKey: params.providerKey,
      details: {
        context: params.context ?? null,
      },
    });
    return {
      allowed: false,
      code: 'unverified_reply_blocked',
      reason:
        'Automated email replies to unconfirmed external submitters are disabled. External confirmations only dispatch after confirmed payment or authenticated staff action.',
    };
  }

  // 3. Enforce daily outbound email cap (fail-closed on query error)
  const { count: todayCount, error: countErr } = await getTodayOutboundEmailCount();
  if (countErr || todayCount >= settings.daily_outbound_email_cap) {
    await logAntiAbuseEvent({
      eventType: 'daily_cap_blocked',
      formType: params.formType ?? null,
      recipientDomain,
      providerKey: params.providerKey,
      details: {
        today_count: todayCount,
        daily_cap: settings.daily_outbound_email_cap,
        count_error: countErr,
        context: params.context ?? null,
      },
    });
    return {
      allowed: false,
      code: 'daily_cap_blocked',
      reason: countErr
        ? 'Outbound email blocked (fail-closed: unable to verify daily email volume).'
        : `Daily outbound email cap (${settings.daily_outbound_email_cap}) reached.`,
    };
  }

  // Record allowed outbound email dispatch
  await logAntiAbuseEvent({
    eventType: 'outbound_email_allowed',
    formType: params.formType ?? null,
    recipientDomain,
    providerKey: params.providerKey,
    details: {
      is_admin_action: params.isAdminAction,
      is_verified_paid_transaction: params.isVerifiedPaidTransaction,
      context: params.context ?? null,
    },
  });

  return {
    allowed: true,
    todayCount: todayCount + 1,
    dailyCap: settings.daily_outbound_email_cap,
    settings,
  };
}

/**
 * Helper used by `api/public-submit.ts` to read untyped guard fields whether
 * submitted flat at the root of the request payload or inside `payload.guard`.
 */
export function extractGuardPayload(
  formType: string,
  body: Record<string, unknown>
): PublicFormGuardInput {
  const nested =
    body.guard && typeof body.guard === 'object' && !Array.isArray(body.guard)
      ? (body.guard as Record<string, unknown>)
      : {};

  const pick = (key: string): unknown =>
    nested[key] !== undefined ? nested[key] : body[key];

  const honeypotRaw = pick('honeypot') ?? pick('company_website_url');
  const captchaModeRaw = pick('captcha_mode');
  const captchaMode: CaptchaMode | null =
    captchaModeRaw === 'turnstile' || captchaModeRaw === 'svg_math'
      ? captchaModeRaw
      : null;

  return {
    form_type: formType,
    honeypot: typeof honeypotRaw === 'string' ? honeypotRaw : '',
    started_at:
      typeof pick('started_at') === 'number' || typeof pick('started_at') === 'string'
        ? (pick('started_at') as number | string)
        : null,
    captcha_mode: captchaMode,
    turnstile_token:
      typeof pick('turnstile_token') === 'string' ? (pick('turnstile_token') as string) : null,
    challenge_id:
      typeof pick('challenge_id') === 'string' ? (pick('challenge_id') as string) : null,
    challenge_answer:
      typeof pick('challenge_answer') === 'string' ||
      typeof pick('challenge_answer') === 'number'
        ? (pick('challenge_answer') as string | number)
        : null,
  };
}

/**
 * Convenience helper to purge test rate-limit rows if needed via untyped client.
 */
export function getUntypedAdminSupabase(): SupabaseClient {
  return getAdminSupabase() as unknown as SupabaseClient;
}

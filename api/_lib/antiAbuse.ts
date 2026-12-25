import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest } from '@vercel/node';
import type {
  AuditLogSeverity,
  Database,
  Json,
  SmsDispatchStatus,
} from '../../src/lib/database.types';
import {
  DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS,
  extractCountryPrefix,
  isValidTurnstileSecretKey,
  isValidTurnstileSiteKey,
  maskPhoneNumber,
  normalizePaymentSmsSecuritySettings,
  type PaymentSmsSecuritySettings,
  type TurnstileEnforcementMode,
} from '../../src/lib/paymentSecurity';
import { dispatchOpsAlert } from './opsAlerts';
import { maskSecretPreview, readVaultSecrets } from './secretVault';
import { getAdminSupabase, getClientIp, getSiteUrl, logAuditEvent } from './supabase';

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

export interface CaptchaRuntimeAsyncInfo extends CaptchaRuntimeInfo {
  turnstileSecretSource: 'env' | 'vault' | 'none';
  turnstileSecretMasked: string | null;
  turnstileSecretValue: string;
  turnstileEnforcementMode: TurnstileEnforcementMode;
  turnstileSiteKeyValid: boolean;
  turnstileSecretKeyValid: boolean;
  turnstileReadyAfterTransfer: boolean;
}

export type OutboundSmsBlockCode =
  | 'master_switch_blocked'
  | 'unpaid_external_blocked'
  | 'opted_out_blocked'
  | 'country_prefix_blocked'
  | 'segment_cap_blocked'
  | 'recipient_velocity_blocked'
  | 'daily_cap_blocked'
  | 'invalid_phone';

export type OutboundSmsGuardResult =
  | {
      allowed: true;
      normalizedDigits: string;
      countryPrefix: string;
      segments: number;
      encoding: 'GSM-7' | 'UCS-2';
      todayCount: number;
      dailyCap: number;
      settings: PaymentSmsSecuritySettings;
    }
  | {
      allowed: false;
      code: OutboundSmsBlockCode;
      reason: string;
      segments: number;
      encoding: 'GSM-7' | 'UCS-2';
    };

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

const FAIL_CLOSED_PAYMENT_SMS_SETTINGS: PaymentSmsSecuritySettings = {
  ...DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS,
  outbound_sms_enabled: false,
  payments_kill_switch: false,
  enforce_key_mode_parity: true,
  require_webhook_secret_for_live: true,
  blocked_ip_hashes: [],
  blocked_email_domains: [],
  sms_allowed_country_prefixes: ['233'],
};

/**
 * Loads singleton `public.payment_sms_security_settings` (`id = 1`) with fail-closed
 * security defaults (`outbound_sms_enabled: false`, strict key-mode parity ON).
 */
export async function loadPaymentSmsSecuritySettings(): Promise<{
  settings: PaymentSmsSecuritySettings;
  failedClosed: boolean;
}> {
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from('payment_sms_security_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return {
        settings: {
          ...FAIL_CLOSED_PAYMENT_SMS_SETTINGS,
          blocked_ip_hashes: [],
          blocked_email_domains: [],
          sms_allowed_country_prefixes: ['233'],
        },
        failedClosed: true,
      };
    }

    return {
      settings: normalizePaymentSmsSecuritySettings(data),
      failedClosed: false,
    };
  } catch {
    return {
      settings: {
        ...FAIL_CLOSED_PAYMENT_SMS_SETTINGS,
        blocked_ip_hashes: [],
        blocked_email_domains: [],
        sms_allowed_country_prefixes: ['233'],
      },
      failedClosed: true,
    };
  }
}

/**
 * Async CAPTCHA runtime resolver supporting BOTH `TURNSTILE_SECRET_KEY` env var
 * AND AES-256-GCM encrypted Admin Vault (`turnstile_security`), while respecting
 * `payment_sms_security_settings.turnstile_enforcement_mode` (`deferred_svg_only`
 * keeps SVG arithmetic active even when Turnstile keys are staged prior to DNS cutover).
 */
export async function resolveCaptchaRuntimeAsync(
  settings: AntiAbuseSettings
): Promise<CaptchaRuntimeAsyncInfo> {
  const envSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  let secretValue = envSecret;
  let secretSource: 'env' | 'vault' | 'none' = envSecret ? 'env' : 'none';

  const [{ settings: secSettings }, vaultSecrets] = await Promise.all([
    loadPaymentSmsSecuritySettings(),
    envSecret ? Promise.resolve({} as Record<string, string>) : readVaultSecrets('turnstile_security').catch(() => ({} as Record<string, string>)),
  ]);

  if (!secretValue && vaultSecrets.secret_key) {
    secretValue = vaultSecrets.secret_key.trim();
    if (secretValue) secretSource = 'vault';
  }

  const turnstileSiteKey =
    (
      process.env.TURNSTILE_SITE_KEY ||
      process.env.VITE_TURNSTILE_SITE_KEY ||
      settings.turnstile_site_key ||
      ''
    ).trim() || null;

  const turnstileSecretConfigured = Boolean(secretValue);
  const turnstileSiteKeyValid = Boolean(turnstileSiteKey && isValidTurnstileSiteKey(turnstileSiteKey));
  const turnstileSecretKeyValid = Boolean(secretValue && isValidTurnstileSecretKey(secretValue));
  const turnstileEnforcementMode: TurnstileEnforcementMode = secSettings.turnstile_enforcement_mode;
  const turnstileReadyAfterTransfer = turnstileSiteKeyValid && turnstileSecretKeyValid;

  const mode: CaptchaMode =
    turnstileEnforcementMode === 'auto_when_configured' &&
    turnstileSecretConfigured &&
    Boolean(turnstileSiteKey)
      ? 'turnstile'
      : 'svg_math';

  return {
    mode,
    turnstileSecretConfigured,
    turnstileSiteKey,
    turnstileSecretSource: secretSource,
    turnstileSecretMasked: secretValue ? maskSecretPreview(secretValue) : null,
    turnstileSecretValue: secretValue,
    turnstileEnforcementMode,
    turnstileSiteKeyValid,
    turnstileSecretKeyValid,
    turnstileReadyAfterTransfer,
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

async function verifyTurnstileToken(
  token: string,
  ip: string,
  secretOverride?: string
): Promise<boolean> {
  const secret = (secretOverride || process.env.TURNSTILE_SECRET_KEY || '').trim();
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
  const runtime = await resolveCaptchaRuntimeAsync(settings);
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
      const passed = await verifyTurnstileToken(token, clientIp, runtime.turnstileSecretValue);
      if (!passed) {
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
          error: 'Security check failed. Please complete the Cloudflare Turnstile check and try again.',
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

/* ----------------------------------------------------------------------------
 * SMS Anti-Pumping Guard, Immutable SMS Dispatch Logs & Payment Fraud Ledger
 * ---------------------------------------------------------------------------- */

const SMS_GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
const SMS_GSM7_EXT = new Set('^{}\\[~]|€');

export function computeSmsSegments(text: string): {
  segments: number;
  encoding: 'GSM-7' | 'UCS-2';
} {
  let isGsm7 = true;
  let septets = 0;
  for (const ch of text || '') {
    if (SMS_GSM7_BASIC.has(ch)) septets += 1;
    else if (SMS_GSM7_EXT.has(ch)) septets += 2;
    else {
      isGsm7 = false;
      break;
    }
  }
  if (isGsm7) {
    if (septets === 0) return { segments: 1, encoding: 'GSM-7' };
    return {
      segments: septets <= 160 ? 1 : Math.ceil(septets / 153),
      encoding: 'GSM-7',
    };
  }
  const len = (text || '').length;
  return {
    segments: len <= 70 ? 1 : Math.ceil(len / 67),
    encoding: 'UCS-2',
  };
}

export function normalizeSmsPhoneDigits(raw: string, defaultCountryCode = '233'): string {
  let digits = (raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00') && digits.length > 6) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 10) {
    digits = `${defaultCountryCode}${digits.slice(1)}`;
  }
  return digits;
}

export async function getTodayOutboundSmsCounts(): Promise<{
  sentCount: number;
  blockedCount: number;
  error: boolean;
}> {
  try {
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const iso = startOfUtcDay.toISOString();
    const supabase = getAdminSupabase();

    const [sentRes, blockedRes] = await Promise.all([
      supabase
        .from('sms_dispatch_logs')
        .select('id', { count: 'exact', head: true })
        .in('status', ['sent', 'test'])
        .gte('created_at', iso),
      supabase
        .from('sms_dispatch_logs')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'blocked')
        .gte('created_at', iso),
    ]);

    if (sentRes.error || blockedRes.error) {
      return { sentCount: 0, blockedCount: 0, error: true };
    }
    return {
      sentCount: sentRes.count ?? 0,
      blockedCount: blockedRes.count ?? 0,
      error: false,
    };
  } catch {
    return { sentCount: 0, blockedCount: 0, error: true };
  }
}

export async function recordSmsDispatchLog(params: {
  providerKey: string;
  recipientPhone: string;
  normalizedDigits?: string;
  countryPrefix?: string | null;
  context: string;
  status: SmsDispatchStatus;
  blockCode?: string | null;
  segments?: number;
  encoding?: string;
  providerMessageId?: string | null;
  errorMessage?: string | null;
  actorId?: string | null;
  actorEmail?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const digits = params.normalizedDigits || normalizeSmsPhoneDigits(params.recipientPhone);
    const phoneHash = hmacHash('phone', digits || params.recipientPhone.trim());
    const masked = maskPhoneNumber(params.recipientPhone);
    const supabase = getAdminSupabase();

    await supabase.from('sms_dispatch_logs').insert({
      provider_key: params.providerKey || 'none',
      recipient_phone_masked: masked,
      recipient_phone_hash: phoneHash,
      country_prefix: params.countryPrefix ?? null,
      context: params.context || 'general',
      status: params.status,
      block_code: params.blockCode ?? null,
      segments: Math.max(1, Math.round(params.segments ?? 1)),
      encoding: params.encoding || 'GSM-7',
      provider_message_id: params.providerMessageId ?? null,
      error_message: params.errorMessage ?? null,
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail ?? null,
      metadata: (params.metadata ?? {}) as Json,
    });
  } catch {
    // Non-fatal so logging never masks a security decision.
  }
}

async function isPhoneOptedOutOfSms(normalizedDigits: string): Promise<boolean> {
  try {
    const supabase = getAdminSupabase();
    const candidates = new Set<string>([normalizedDigits, `+${normalizedDigits}`]);
    if (normalizedDigits.startsWith('233') && normalizedDigits.length === 12) {
      candidates.add(`0${normalizedDigits.slice(3)}`);
    }
    const last9 = normalizedDigits.slice(-9);
    const { data } = await supabase
      .from('contacts')
      .select('phone, sms_opt_in')
      .eq('sms_opt_in', false)
      .ilike('phone', `%${last9}`)
      .limit(20);

    for (const row of data ?? []) {
      const rowDigits = normalizeSmsPhoneDigits(row.phone || '');
      if (rowDigits && (rowDigits === normalizedDigits || candidates.has(rowDigits))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Central fail-closed SMS Anti-Pumping & Toll-Fraud Guard.
 * Enforces:
 *  1. Master SMS Kill Switch (`outbound_sms_enabled`, fail-closed)
 *  2. Unpaid external SMS block (`sms_block_unpaid_external`)
 *  3. Opt-out check on `contacts.sms_opt_in = false` for non-transactional SMS
 *  4. Country prefix allowlist (`sms_allowed_country_prefixes`, default Ghana `233`)
 *  5. Segment cap (`sms_max_segments_per_message`)
 *  6. Per-recipient hourly velocity cap (`sms_max_per_recipient_hour`)
 *  7. Daily outbound SMS cap (`daily_outbound_sms_cap`)
 */
export async function assertOutboundSmsAllowed(params: {
  isAdminAction: boolean;
  isVerifiedPaidTransaction: boolean;
  recipientPhone: string;
  providerKey: string;
  message: string;
  context: string;
  actorId?: string | null;
  actorEmail?: string | null;
  skipOptOutCheck?: boolean;
}): Promise<OutboundSmsGuardResult> {
  const { settings, failedClosed } = await loadPaymentSmsSecuritySettings();
  const { segments, encoding } = computeSmsSegments(params.message || '');
  const normalizedDigits = normalizeSmsPhoneDigits(params.recipientPhone);

  const blockAndLog = async (
    code: OutboundSmsBlockCode,
    reason: string,
    countryPrefix: string | null = null
  ): Promise<OutboundSmsGuardResult> => {
    await recordSmsDispatchLog({
      providerKey: params.providerKey,
      recipientPhone: params.recipientPhone,
      normalizedDigits,
      countryPrefix,
      context: params.context,
      status: 'blocked',
      blockCode: code,
      segments,
      encoding,
      errorMessage: reason,
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? null,
      metadata: {
        is_admin_action: params.isAdminAction,
        is_paid_transaction: params.isVerifiedPaidTransaction,
      },
    });
    return { allowed: false, code, reason, segments, encoding };
  };

  if (!normalizedDigits || normalizedDigits.length < 7) {
    return blockAndLog('invalid_phone', 'Invalid recipient phone number format.');
  }

  const prefixCheck = extractCountryPrefix(
    normalizedDigits,
    settings.sms_allowed_country_prefixes
  );

  // 1. Master SMS Kill Switch (fail-closed)
  if (failedClosed || !settings.outbound_sms_enabled) {
    return blockAndLog(
      'master_switch_blocked',
      failedClosed
        ? 'Outbound SMS blocked (fail-closed: SMS security settings unavailable).'
        : 'Outbound SMS dispatch is currently paused via the Admin Master SMS Kill Switch.',
      prefixCheck.prefix || null
    );
  }

  // 2. Unpaid external SMS protection
  if (
    settings.sms_block_unpaid_external &&
    !params.isAdminAction &&
    !params.isVerifiedPaidTransaction
  ) {
    return blockAndLog(
      'unpaid_external_blocked',
      'Automated SMS to external recipients requires a confirmed payment or authenticated staff action.',
      prefixCheck.prefix || null
    );
  }

  // 3. Opt-out check for non-transactional messages
  if (!params.isVerifiedPaidTransaction && !params.skipOptOutCheck) {
    const optedOut = await isPhoneOptedOutOfSms(normalizedDigits);
    if (optedOut) {
      return blockAndLog(
        'opted_out_blocked',
        'Recipient has opted out of SMS communications under Act 843.',
        prefixCheck.prefix || null
      );
    }
  }

  // 4. Country calling code prefix allowlist (anti-SMS pumping / toll fraud)
  if (!prefixCheck.matched) {
    return blockAndLog(
      'country_prefix_blocked',
      `Destination country prefix (+${prefixCheck.prefix || '?'}) is blocked by SMS Anti-Pumping policy. Allowed prefixes: ${settings.sms_allowed_country_prefixes.map((p) => `+${p}`).join(', ')}.`,
      prefixCheck.prefix || null
    );
  }

  // 5. Message segment ceiling
  if (segments > settings.sms_max_segments_per_message) {
    return blockAndLog(
      'segment_cap_blocked',
      `SMS requires ${segments} ${encoding} segment(s), exceeding the configured maximum of ${settings.sms_max_segments_per_message} segment(s).`,
      prefixCheck.prefix
    );
  }

  // 6. Per-recipient hourly velocity cap
  const phoneHash = hmacHash('phone', normalizedDigits);
  const oneHourAgoIso = new Date(Date.now() - 3600_000).toISOString();
  try {
    const supabase = getAdminSupabase();
    const { count: hourlyCount, error: hrErr } = await supabase
      .from('sms_dispatch_logs')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_phone_hash', phoneHash)
      .in('status', ['sent', 'test'])
      .gte('created_at', oneHourAgoIso);

    if (hrErr || (hourlyCount ?? 0) >= settings.sms_max_per_recipient_hour) {
      return blockAndLog(
        'recipient_velocity_blocked',
        hrErr
          ? 'Outbound SMS blocked (fail-closed: unable to check per-recipient hourly velocity).'
          : `Per-recipient hourly SMS limit (${settings.sms_max_per_recipient_hour}/hour) reached for this phone number.`,
        prefixCheck.prefix
      );
    }
  } catch {
    return blockAndLog(
      'recipient_velocity_blocked',
      'Outbound SMS blocked (fail-closed: unable to check per-recipient hourly velocity).',
      prefixCheck.prefix
    );
  }

  // 7. Daily outbound SMS volume cap
  const todayStats = await getTodayOutboundSmsCounts();
  if (todayStats.error || todayStats.sentCount >= settings.daily_outbound_sms_cap) {
    return blockAndLog(
      'daily_cap_blocked',
      todayStats.error
        ? 'Outbound SMS blocked (fail-closed: unable to confirm daily outbound SMS volume).'
        : `Daily outbound SMS cap (${settings.daily_outbound_sms_cap}) reached.`,
      prefixCheck.prefix
    );
  }

  return {
    allowed: true,
    normalizedDigits,
    countryPrefix: prefixCheck.prefix,
    segments,
    encoding,
    todayCount: todayStats.sentCount,
    dailyCap: settings.daily_outbound_sms_cap,
    settings,
  };
}

/**
 * Records an append-only immutable payment fraud / security event in
 * `public.payment_fraud_events`, mirrors high/critical incidents to the
 * hash-chained `audit_logs`, and dispatches real-time Ops Alerts on high/critical severity.
 */
export async function logPaymentFraudEvent(params: {
  eventType: string;
  severity?: AuditLogSeverity;
  providerKey?: string | null;
  reference?: string | null;
  registrationId?: string | null;
  ipHash?: string | null;
  riskScore?: number;
  details?: Record<string, unknown>;
  req?: VercelRequest;
  actorId?: string | null;
  actorEmail?: string | null;
}): Promise<void> {
  const severity: AuditLogSeverity = params.severity ?? 'warning';
  const riskScore = Math.min(100, Math.max(0, Math.round(params.riskScore ?? 0)));
  const ipHash =
    params.ipHash ?? (params.req ? hashClientIp(getClientIp(params.req)) : null);

  try {
    const supabase = getAdminSupabase();
    await supabase.from('payment_fraud_events').insert({
      event_type: params.eventType,
      severity,
      provider_key: params.providerKey ?? null,
      reference: params.reference ?? null,
      registration_id: params.registrationId ?? null,
      ip_hash: ipHash,
      risk_score: riskScore,
      details: (params.details ?? {}) as Json,
    });

    await logAuditEvent({
      req: params.req,
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? null,
      action: `payment.fraud.${params.eventType}`,
      entityType: 'payment_fraud_events',
      entityId: params.reference ?? params.registrationId ?? null,
      summary: `Payment security event [${severity.toUpperCase()}]: ${params.eventType}${params.providerKey ? ` (${params.providerKey})` : ''}${params.reference ? ` ref=${params.reference}` : ''}`,
      category: 'fraud',
      severity,
      ipHash,
      metadata: {
        event_type: params.eventType,
        provider_key: params.providerKey ?? null,
        reference: params.reference ?? null,
        risk_score: riskScore,
        ...(params.details ?? {}),
      },
    });

    if (severity === 'high' || severity === 'critical') {
      await dispatchOpsAlert(supabase, 'webhook_signature_failed', {
        title: `Payment Security Alert: ${params.eventType.replace(/_/g, ' ')}`,
        summary: `Severity ${severity.toUpperCase()} payment security event detected${params.providerKey ? ` on ${params.providerKey.toUpperCase()}` : ''}${params.reference ? ` (Ref: ${params.reference})` : ''}.`,
        severity: severity === 'critical' ? 'critical' : 'warning',
        fields: {
          EventType: params.eventType,
          Provider: (params.providerKey || 'n/a').toUpperCase(),
          Reference: params.reference || 'n/a',
          RiskScore: `${riskScore}/100`,
        },
        url: `${getSiteUrl()}/admin/settings`,
      });
    }
  } catch {
    // Non-fatal
  }
}

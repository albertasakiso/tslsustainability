import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database.types';

function getOtpHmacSecret(): string {
  const secret = (
    process.env.ALUMNI_OTP_HMAC_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!secret) {
    throw new Error('Server configuration missing: SUPABASE_SECRET_KEY must be set.');
  }
  return secret;
}

export function hashAlumniOtp(email: string, otpCode: string): string {
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`alumni_otp:v1:${email.trim().toLowerCase()}:${otpCode.trim()}`)
    .digest('hex');
}

export function hashAlumniSessionToken(sessionToken: string): string {
  return crypto
    .createHash('sha256')
    .update(`alumni_session:v1:${sessionToken.trim()}`)
    .digest('hex');
}

export function generateAlumniSessionToken(): string {
  return `al_${crypto.randomBytes(32).toString('hex')}`;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function verifyAlumniSessionToken(
  supabase: SupabaseClient<Database>,
  token: string | null | undefined
): Promise<{ valid: true; sessionId: string; email: string } | { valid: false }> {
  const clean = (token || '').trim();
  if (!clean || !clean.startsWith('al_') || clean.length < 24) {
    return { valid: false };
  }

  const tokenHash = hashAlumniSessionToken(clean);
  const nowIso = new Date().toISOString();

  const { data: session, error } = await supabase
    .from('alumni_otp_sessions')
    .select('id, email, session_expires_at, revoked_at')
    .eq('session_token_hash', tokenHash)
    .is('revoked_at', null)
    .gt('session_expires_at', nowIso)
    .maybeSingle();

  if (error || !session || !session.email) {
    return { valid: false };
  }

  return {
    valid: true,
    sessionId: session.id,
    email: session.email.trim().toLowerCase(),
  };
}

/**
 * Extracts a numeric CPD credit/hour value from strings such as
 * "12 CPD Hours", "8 ICAG CPD Credits", "16", or numeric values.
 */
export function parseCpdCredits(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 10) / 10;
  }
  if (typeof raw === 'string') {
    const match = /(\d+(?:\.\d+)?)/.exec(raw.trim());
    if (match) {
      const val = Number(match[1]);
      if (Number.isFinite(val) && val > 0 && val <= 500) {
        return Math.round(val * 10) / 10;
      }
    }
  }
  return 0;
}

/**
 * Validates that an uploaded PO document URL belongs strictly to this project's
 * Supabase Storage `tsl-media` bucket (prevents SSRF / arbitrary external links).
 */
export function isAllowedTslMediaUrl(candidate: string | null | undefined): boolean {
  if (!candidate || !candidate.trim()) return true;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'https:') return false;
    const supabaseUrl = (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      'https://wkrgdrzqiwspcmsaodcm.supabase.co'
    ).trim();
    const expectedOrigin = new URL(supabaseUrl).origin;
    if (parsed.origin !== expectedOrigin) return false;
    return parsed.pathname.startsWith('/storage/v1/object/public/tsl-media/');
  } catch {
    return false;
  }
}

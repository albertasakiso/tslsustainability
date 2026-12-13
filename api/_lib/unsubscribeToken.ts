import crypto from 'node:crypto';

export interface UnsubscribeTokenPayload {
  email?: string | null;
  phone?: string | null;
  contactId?: string | null;
  iat: number;
}

export const UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS = 90 * 24 * 60 * 60; // 90 days

function getSigningSecret(): string {
  const secret = (
    process.env.UNSUBSCRIBE_HMAC_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!secret) {
    throw new Error(
      'Server configuration missing: UNSUBSCRIBE_HMAC_SECRET or SUPABASE_SECRET_KEY must be set.'
    );
  }
  return secret;
}

function signSegment(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`unsub:v1:${encodedPayload}`)
    .digest('base64url');
}

export function createUnsubscribeToken(input: {
  email?: string | null;
  phone?: string | null;
  contactId?: string | null;
}): string {
  const payload: UnsubscribeTokenPayload = {
    ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
    ...(input.phone ? { phone: input.phone.trim() } : {}),
    ...(input.contactId ? { contactId: input.contactId.trim() } : {}),
    iat: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signSegment(encoded);
  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string
): { valid: true; payload: UnsubscribeTokenPayload } | { valid: false; error: string } {
  const trimmed = (token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= trimmed.length - 1) {
    return { valid: false, error: 'Invalid opt-out token format.' };
  }

  const encoded = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  const expectedSig = signSegment(encoded);

  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false, error: 'Opt-out link signature verification failed.' };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<UnsubscribeTokenPayload>;

    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Malformed opt-out token payload.' };
    }
    if (!parsed.email && !parsed.phone && !parsed.contactId) {
      return { valid: false, error: 'Opt-out token contains no recipient identifier.' };
    }

    const iat = typeof parsed.iat === 'number' && Number.isFinite(parsed.iat) ? parsed.iat : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    if (iat <= 0 || iat > nowSec + 300) {
      return { valid: false, error: 'Opt-out token has an invalid issuance timestamp.' };
    }
    if (nowSec - iat > UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS) {
      return {
        valid: false,
        error: 'This opt-out link has expired (links remain valid for 90 days). Use the self-service form below to update your preferences immediately.',
      };
    }

    return {
      valid: true,
      payload: {
        email: typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : null,
        phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : null,
        contactId: typeof parsed.contactId === 'string' ? parsed.contactId.trim() : null,
        iat,
      },
    };
  } catch {
    return { valid: false, error: 'Unable to decode opt-out token.' };
  }
}

export function maskEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.indexOf('@');
  if (at <= 0) return null;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.length < 4) return '***';
  return `***${digits.slice(-4)}`;
}

export function hashOptOutIdentifier(identifier: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`optout_id:${identifier.trim().toLowerCase()}`)
    .digest('hex');
}

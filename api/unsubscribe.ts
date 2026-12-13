import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  extractEmailDomain,
  extractGuardPayload,
  logAntiAbuseEvent,
  verifyPublicFormGuard,
} from './_lib/antiAbuse';
import {
  applyCors,
  assertBodyWithinLimit,
  getAdminSupabase,
  getQueryParam,
  sendJson,
} from './_lib/supabase';
import {
  hashOptOutIdentifier,
  maskEmail,
  maskPhone,
  verifyUnsubscribeToken,
} from './_lib/unsubscribeToken';

const channelSchema = z.enum(['email', 'sms', 'both']);
const actionSchema = z.enum(['opt_out', 'opt_in']);

const selfServiceSchema = z.object({
  identifier: z.string().trim().min(4, 'Enter a valid email address or phone number.').max(200),
  channel: channelSchema.default('both'),
  action: actionSchema.default('opt_out'),
});

const signedPostSchema = z.object({
  token: z.string().trim().min(10).optional(),
  channel: channelSchema.optional(),
  action: actionSchema.optional(),
});

function parseFlexibleBody(req: VercelRequest): {
  data: Record<string, unknown>;
  isOneClickHeader: boolean;
} {
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  const raw = req.body;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { data: {}, isOneClickHeader: false };
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      trimmed.includes('List-Unsubscribe=')
    ) {
      const params = new URLSearchParams(trimmed);
      const out: Record<string, unknown> = {};
      for (const [k, v] of params.entries()) out[k] = v;
      const isOneClick =
        String(out['List-Unsubscribe'] ?? '').toLowerCase() === 'one-click';
      return { data: out, isOneClickHeader: isOneClick };
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { data: parsed as Record<string, unknown>, isOneClickHeader: false };
      }
    } catch {
      return { data: {}, isOneClickHeader: false };
    }
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const isOneClick =
      String(obj['List-Unsubscribe'] ?? '').toLowerCase() === 'one-click';
    return { data: obj, isOneClickHeader: isOneClick };
  }

  return { data: {}, isOneClickHeader: false };
}

function normalizePhoneVariants(raw: string): string[] {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return [];
  const digits = cleaned.replace(/\D/g, '');
  const variants = new Set<string>([raw.trim(), cleaned, digits]);
  if (digits.startsWith('0') && digits.length === 10) {
    variants.add(`+233${digits.slice(1)}`);
    variants.add(`233${digits.slice(1)}`);
  } else if (digits.startsWith('233') && digits.length === 12) {
    variants.add(`+${digits}`);
    variants.add(`0${digits.slice(3)}`);
  }
  return [...variants].filter(Boolean);
}

async function applyPreferenceUpdate(params: {
  email?: string | null;
  phone?: string | null;
  contactId?: string | null;
  channel: 'email' | 'sms' | 'both';
  action: 'opt_out' | 'opt_in';
  source: 'one_click_header' | 'signed_link' | 'self_service_form' | 'admin';
}): Promise<{
  contactId: string | null;
  emailOptIn: boolean;
  smsOptIn: boolean;
  maskedEmail: string | null;
  maskedPhone: string | null;
  updatedContacts: number;
}> {
  const supabase = getAdminSupabase();
  const nextVal = params.action === 'opt_in';

  const contactPatch: { email_opt_in?: boolean; sms_opt_in?: boolean } = {};
  const regPatch: { marketing_opt_in?: boolean; sms_opt_in?: boolean } = {};

  if (params.channel === 'email' || params.channel === 'both') {
    contactPatch.email_opt_in = nextVal;
    regPatch.marketing_opt_in = nextVal;
  }
  if (params.channel === 'sms' || params.channel === 'both') {
    contactPatch.sms_opt_in = nextVal;
    regPatch.sms_opt_in = nextVal;
  }

  let matchedContact: {
    id: string;
    email: string | null;
    phone: string | null;
    email_opt_in: boolean;
    sms_opt_in: boolean;
  } | null = null;
  let updatedContacts = 0;

  if (params.contactId) {
    const { data } = await supabase
      .from('contacts')
      .update(contactPatch)
      .eq('id', params.contactId)
      .select('id, email, phone, email_opt_in, sms_opt_in')
      .maybeSingle();
    if (data) {
      matchedContact = data;
      updatedContacts += 1;
    }
  }

  const targetEmail = (params.email || matchedContact?.email || '').trim().toLowerCase() || null;
  const targetPhone = (params.phone || matchedContact?.phone || '').trim() || null;

  if (targetEmail) {
    const { data } = await supabase
      .from('contacts')
      .update(contactPatch)
      .ilike('email', targetEmail)
      .select('id, email, phone, email_opt_in, sms_opt_in');
    if (data && data.length > 0) {
      matchedContact = matchedContact ?? data[0];
      updatedContacts = Math.max(updatedContacts, data.length);
    }

    await supabase
      .from('event_registrations')
      .update(regPatch)
      .ilike('primary_contact_email', targetEmail);
  }

  if (targetPhone) {
    const variants = normalizePhoneVariants(targetPhone);
    if (variants.length > 0) {
      const { data } = await supabase
        .from('contacts')
        .update(contactPatch)
        .in('phone', variants)
        .select('id, email, phone, email_opt_in, sms_opt_in');
      if (data && data.length > 0) {
        matchedContact = matchedContact ?? data[0];
        updatedContacts = Math.max(updatedContacts, data.length);
      }

      await supabase
        .from('event_registrations')
        .update(regPatch)
        .in('primary_contact_phone', variants);
    }
  }

  const identifierForHash = targetEmail || targetPhone || params.contactId || 'unknown';
  const identifierHash = hashOptOutIdentifier(identifierForHash);

  await supabase.from('opt_out_logs').insert({
    channel: params.channel,
    action: params.action,
    contact_id: matchedContact?.id ?? null,
    identifier_hash: identifierHash,
    source: params.source,
  });

  await logAntiAbuseEvent({
    eventType: params.action === 'opt_out' ? 'opt_out_recorded' : 'opt_in_recorded',
    formType: params.source,
    recipientDomain: extractEmailDomain(targetEmail),
    details: {
      channel: params.channel,
      action: params.action,
      source: params.source,
      updated_contacts: updatedContacts,
    },
  });

  const finalEmailOptIn =
    matchedContact?.email_opt_in ??
    (params.channel === 'email' || params.channel === 'both' ? nextVal : true);
  const finalSmsOptIn =
    matchedContact?.sms_opt_in ??
    (params.channel === 'sms' || params.channel === 'both' ? nextVal : true);

  return {
    contactId: matchedContact?.id ?? null,
    emailOptIn: finalEmailOptIn,
    smsOptIn: finalSmsOptIn,
    maskedEmail: maskEmail(targetEmail),
    maskedPhone: maskPhone(targetPhone),
    updatedContacts,
  };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const queryToken = getQueryParam(req, 'token');

  // 1. GET /api/unsubscribe?token=... -> inspect signed recipient preferences
  if (req.method === 'GET') {
    if (!queryToken) {
      sendJson(res, 400, { ok: false, error: 'Missing signed opt-out token.' });
      return;
    }

    const verified = verifyUnsubscribeToken(queryToken);
    if (!verified.valid) {
      sendJson(res, 400, { ok: false, error: verified.error });
      return;
    }

    const { email, phone, contactId } = verified.payload;
    const supabase = getAdminSupabase();

    let contact: {
      id: string;
      email: string | null;
      phone: string | null;
      email_opt_in: boolean;
      sms_opt_in: boolean;
    } | null = null;

    if (contactId) {
      const { data } = await supabase
        .from('contacts')
        .select('id, email, phone, email_opt_in, sms_opt_in')
        .eq('id', contactId)
        .maybeSingle();
      contact = data;
    }
    if (!contact && email) {
      const { data } = await supabase
        .from('contacts')
        .select('id, email, phone, email_opt_in, sms_opt_in')
        .ilike('email', email)
        .maybeSingle();
      contact = data;
    }

    sendJson(res, 200, {
      ok: true,
      masked_email: maskEmail(contact?.email ?? email),
      masked_phone: maskPhone(contact?.phone ?? phone),
      email_opt_in: contact?.email_opt_in ?? true,
      sms_opt_in: contact?.sms_opt_in ?? true,
    });
    return;
  }

  // 2. POST /api/unsubscribe
  const sizeCheck = assertBodyWithinLimit(req);
  if (!sizeCheck.ok) {
    sendJson(res, 413, { ok: false, error: sizeCheck.error });
    return;
  }

  try {
    const { data: body, isOneClickHeader } = parseFlexibleBody(req);
    const token =
      queryToken || (typeof body.token === 'string' ? body.token.trim() : '');

    // Path A: Signed Token (RFC 8058 One-Click Header OR Signed Web Link) — zero login/CAPTCHA
    if (token) {
      const verified = verifyUnsubscribeToken(token);
      if (!verified.valid) {
        sendJson(res, 400, { ok: false, error: verified.error });
        return;
      }

      const parsed = signedPostSchema.safeParse({
        token,
        channel: body.channel,
        action: body.action,
      });
      const channel: 'email' | 'sms' | 'both' =
        (parsed.success ? parsed.data.channel : undefined) ??
        (isOneClickHeader ? 'email' : 'both');
      const action: 'opt_out' | 'opt_in' =
        (parsed.success ? parsed.data.action : undefined) ?? 'opt_out';
      const source = isOneClickHeader ? 'one_click_header' : 'signed_link';

      const result = await applyPreferenceUpdate({
        email: verified.payload.email,
        phone: verified.payload.phone,
        contactId: verified.payload.contactId,
        channel,
        action,
        source,
      });

      sendJson(res, 200, {
        ok: true,
        channel,
        action,
        source,
        masked_email: result.maskedEmail,
        masked_phone: result.maskedPhone,
        email_opt_in: result.emailOptIn,
        sms_opt_in: result.smsOptIn,
        message:
          action === 'opt_out'
            ? 'Your communication preference has been updated. You will no longer receive messages on the selected channel.'
            : 'Your communication preference has been updated to re-subscribe on the selected channel.',
      });
      return;
    }

    // Path B: Direct Self-Service Form (e.g. from SMS or Footer) — guarded by PublicFormGuard
    const parsedSelf = selfServiceSchema.safeParse(body);
    if (!parsedSelf.success) {
      sendJson(res, 400, {
        ok: false,
        error: parsedSelf.error.issues[0]?.message || 'Invalid opt-out request.',
        issues: parsedSelf.error.issues,
      });
      return;
    }

    const guard = await verifyPublicFormGuard(
      req,
      extractGuardPayload('unsubscribe_self_service', body)
    );
    if (!guard.ok) {
      if (guard.retryAfterSeconds) {
        res.setHeader('Retry-After', String(guard.retryAfterSeconds));
      }
      sendJson(res, guard.status, {
        ok: false,
        code: guard.code,
        error: guard.error,
        ...(guard.retryAfterSeconds ? { retry_after_seconds: guard.retryAfterSeconds } : {}),
      });
      return;
    }

    const identifier = parsedSelf.data.identifier.trim();
    const isEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(identifier);
    const isPhone = /^\+?[\d\s()-]{7,20}$/.test(identifier);

    if (!isEmail && !isPhone) {
      sendJson(res, 400, {
        ok: false,
        error: 'Please enter a valid email address or telephone number (e.g. +233...).',
      });
      return;
    }

    await applyPreferenceUpdate({
      email: isEmail ? identifier.toLowerCase() : null,
      phone: isPhone ? identifier : null,
      channel: parsedSelf.data.channel,
      action: parsedSelf.data.action,
      source: 'self_service_form',
    });

    // Non-enumerating confirmation (never discloses whether the email/phone was in our CRM)
    sendJson(res, 200, {
      ok: true,
      channel: parsedSelf.data.channel,
      action: parsedSelf.data.action,
      source: 'self_service_form',
      message:
        parsedSelf.data.action === 'opt_out'
          ? 'Your opt-out request has been processed immediately. If matching records exist in our directory, they have been unsubscribed.'
          : 'Your communication preference update has been recorded.',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to process communication preference update.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

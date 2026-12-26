import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { PaymentChallengeType } from '../src/lib/database.types';
import {
  PAYMENT_CHALLENGE_TYPES,
  PAYMENT_CHALLENGE_TYPE_LABELS,
} from '../src/lib/financePolicy';
import {
  generateAlumniSessionToken,
  hashAlumniOtp,
  hashAlumniSessionToken,
  parseCpdCredits,
  timingSafeEqualHex,
  verifyAlumniSessionToken,
} from './_lib/alumniAuth';
import {
  enforcePersistentRateLimit,
  extractGuardPayload,
  hashClientIp,
  verifyPublicFormGuard,
} from './_lib/antiAbuse';
import {
  enrichReceiptForUi,
  ensureInvoiceForRegistration,
  ensureReceiptForRegistrationOrInvoice,
  loadInvoiceFinancialRecords,
  loadInvoiceSiteSummary,
  resolveRegistrationForCodeAndEmail,
} from './_lib/invoiceHelpers';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import { generateOfficialCertificatePdf } from './_lib/pdfGenerator';
import {
  applyCors,
  assertBodyWithinLimit,
  checkRateLimit,
  escapeHtml,
  escapeLikeExact,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  getSiteUrl,
  sendJson,
} from './_lib/supabase';
import { notifyInternalAlert, sendGuardedSystemEmail } from './notifications';

const challengeTypeEnum = z.enum(
  PAYMENT_CHALLENGE_TYPES as unknown as [PaymentChallengeType, ...PaymentChallengeType[]]
);

const lookupSchema = z
  .object({
    action: z.literal('lookup'),
    registration_code: z.string().trim().min(4, 'Enter your registration, ticket, invoice, or receipt code.').max(80).optional(),
    code: z.string().trim().min(4, 'Enter your registration, ticket, invoice, or receipt code.').max(80).optional(),
    email: z.string().trim().email('Enter the email address used during registration.').max(200),
  })
  .refine((v) => Boolean(v.registration_code || v.code), {
    message: 'Enter your registration, ticket, invoice, or receipt code.',
  });

const validatePromoSchema = z.object({
  action: z.literal('validate_promo'),
  code: z.string().trim().min(2, 'Enter a promo or voucher code.').max(64),
  event_id: z.string().uuid().optional().nullable(),
  delegate_count: z.number().int().min(1).max(500).optional().default(1),
});

const submitFeedbackSchema = z.object({
  action: z.literal('submit_feedback'),
  registration_code: z.string().trim().min(4).max(80),
  email: z.string().trim().email().max(200),
  event_id: z.string().uuid(),
  nps_score: z.number().int().min(0).max(10),
  content_rating: z.number().int().min(1).max(5),
  facilitator_rating: z.number().int().min(1).max(5),
  logistics_rating: z.number().int().min(1).max(5),
  key_takeaways: z.string().trim().max(3000).optional().nullable(),
  improvement_suggestions: z.string().trim().max(3000).optional().nullable(),
  allow_testimonial_quote: z.boolean().optional().default(false),
});

const reportChallengeSchema = z.object({
  action: z.literal('report_challenge'),
  challenge_type: challengeTypeEnum,
  reporter_name: z.string().trim().min(2, 'Enter your full name.').max(160),
  reporter_email: z.string().trim().email('Enter a valid email address.').max(200),
  reporter_phone: z.string().trim().max(40).optional().nullable(),
  registration_code: z.string().trim().max(80).optional().nullable(),
  event_id: z.string().uuid().optional().nullable(),
  payment_provider: z.string().trim().max(64).optional().nullable(),
  transaction_reference: z.string().trim().max(160).optional().nullable(),
  amount_claimed: z.number().min(0).max(100_000_000).default(0),
  currency: z.string().trim().min(3).max(8).default('GHS'),
  deducted_at: z.string().trim().max(64).optional().nullable(),
  description: z.string().trim().min(10, 'Describe what happened with your payment (at least 10 characters).').max(4000),
  evidence_url: z.string().trim().max(600).optional().nullable(),
  policy_acknowledged: z.literal(true, {
    error: 'Please review and acknowledge the TSL Refund & Payment Dispute Policy before submitting.',
  }),
});

const joinWaitlistSchema = z.object({
  action: z.literal('join_waitlist'),
  event_id: z.string().uuid('Select a valid event.'),
  full_name: z.string().trim().min(2, 'Enter your full name.').max(160),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  organization: z.string().trim().max(180).optional().nullable(),
  seats_requested: z.number().int().min(1).max(50).optional().default(1),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const requestAlumniOtpSchema = z.object({
  action: z.literal('request_alumni_otp'),
  email: z.string().trim().email('Enter a valid email address.').max(200),
});

const verifyAlumniOtpSchema = z
  .object({
    action: z.literal('verify_alumni_otp'),
    email: z.string().trim().email('Enter your email address.').max(200),
    otp_code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.').optional(),
    code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.').optional(),
  })
  .refine((v) => Boolean(v.otp_code || v.code), {
    message: 'Enter the 6-digit verification code.',
  });

const getAlumniTranscriptSchema = z.object({
  action: z.literal('get_alumni_transcript'),
  session_token: z.string().trim().min(16).max(200).optional(),
});

const signOutAlumniSchema = z.object({
  action: z.literal('sign_out_alumni'),
  session_token: z.string().trim().min(16).max(200).optional(),
});

export interface ValidatedPromoCodeResult {
  valid: boolean;
  reason?: string;
  promo?: {
    id: string;
    code: string;
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    description: string | null;
    min_delegates: number;
    max_uses: number | null;
    uses_count: number;
  };
}

/**
 * Shared server-side promo code validator used by `/api/my-pass`, `/api/public-submit`,
 * and `/api/payments`.
 */
export async function validatePromoCodeRecord(params: {
  code: string;
  event_id?: string | null;
  delegate_count?: number;
}): Promise<ValidatedPromoCodeResult> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, reason: 'Enter a promo or voucher code.' };
  }

  const supabase = getAdminSupabase();
  const { data: promo, error } = await supabase
    .from('promo_codes')
    .select('*')
    .ilike('code', escapeLikeExact(cleanCode))
    .maybeSingle();

  if (error || !promo) {
    return { valid: false, reason: 'Promo code not recognized. Please verify the spelling.' };
  }

  if (!promo.is_active) {
    return { valid: false, reason: 'This promo code is currently inactive.' };
  }

  const nowMs = Date.now();
  if (promo.valid_from && Date.parse(promo.valid_from) > nowMs) {
    return { valid: false, reason: 'This promo code is not yet valid.' };
  }
  if (promo.valid_until && Date.parse(promo.valid_until) < nowMs) {
    return { valid: false, reason: 'This promo code has expired.' };
  }

  if (promo.max_uses != null && promo.uses_count >= promo.max_uses) {
    return { valid: false, reason: 'This promo code has reached its redemption limit.' };
  }

  const delegates = Math.max(1, params.delegate_count ?? 1);
  if (delegates < promo.min_delegates) {
    return {
      valid: false,
      reason: `This voucher requires at least ${promo.min_delegates} delegate seat(s).`,
    };
  }

  if (promo.event_id && params.event_id && promo.event_id !== params.event_id) {
    return { valid: false, reason: 'This promo code does not apply to the selected event.' };
  }

  return {
    valid: true,
    promo: {
      id: promo.id,
      code: promo.code,
      discount_type: promo.discount_type,
      discount_value: Number(promo.discount_value) || 0,
      description: promo.description,
      min_delegates: promo.min_delegates,
      max_uses: promo.max_uses,
      uses_count: promo.uses_count,
    },
  };
}

/**
 * Atomically applies a validated promo code to an unpaid `event_registrations` row
 * and increments `promo_codes.uses_count` safely (avoiding double-discounts).
 */
export async function applyPromoCodeToRegistration(params: {
  registrationId: string;
  promoCode: string;
}): Promise<{
  applied: boolean;
  reason?: string;
  promo_code?: string;
  promo_discount_amount?: number;
  discount_amount?: number;
  total_amount?: number;
}> {
  const supabase = getAdminSupabase();
  const { data: reg, error: regErr } = await supabase
    .from('event_registrations')
    .select(
      'id, event_id, participant_count, unit_price, discount_amount, total_amount, promo_code, promo_discount_amount, payment_status'
    )
    .eq('id', params.registrationId)
    .maybeSingle();

  if (regErr || !reg) {
    return { applied: false, reason: 'Registration not found.' };
  }

  // Already applied on this registration -> idempotent no-op
  if (reg.promo_code && reg.promo_code.trim().toUpperCase() === params.promoCode.trim().toUpperCase()) {
    return {
      applied: true,
      promo_code: reg.promo_code,
      promo_discount_amount: Number(reg.promo_discount_amount ?? 0),
      discount_amount: Number(reg.discount_amount ?? 0),
      total_amount: Number(reg.total_amount ?? 0),
    };
  }

  if (reg.promo_code) {
    return { applied: false, reason: 'A promo code has already been applied to this registration.' };
  }

  if (reg.payment_status === 'paid' || reg.payment_status === 'waived') {
    return { applied: false, reason: 'Cannot apply a promo code to an already settled registration.' };
  }

  const check = await validatePromoCodeRecord({
    code: params.promoCode,
    event_id: reg.event_id,
    delegate_count: reg.participant_count,
  });

  if (!check.valid || !check.promo) {
    return { applied: false, reason: check.reason || 'Invalid promo code.' };
  }

  const currentTotal = Math.max(0, Number(reg.total_amount ?? 0));
  if (currentTotal <= 0) {
    return { applied: false, reason: 'Registration total is already zero.' };
  }

  const rawDiscount =
    check.promo.discount_type === 'percent'
      ? (currentTotal * check.promo.discount_value) / 100
      : check.promo.discount_value;
  const promoDiscount = Math.min(
    currentTotal,
    Math.round((Math.max(0, rawDiscount) + Number.EPSILON) * 100) / 100
  );

  // Optimistic atomic uses_count increment respecting max_uses
  let incQuery = supabase
    .from('promo_codes')
    .update({ uses_count: check.promo.uses_count + 1 })
    .eq('id', check.promo.id)
    .eq('uses_count', check.promo.uses_count);
  if (check.promo.max_uses != null) {
    incQuery = incQuery.lt('uses_count', check.promo.max_uses);
  }
  const { data: claimedPromo, error: incErr } = await incQuery.select('id').maybeSingle();
  if (incErr || !claimedPromo) {
    return { applied: false, reason: 'Promo code redemption limit was just reached. Please try again.' };
  }

  const nextDiscountAmount = Math.round(
    (Number(reg.discount_amount ?? 0) + promoDiscount + Number.EPSILON) * 100
  ) / 100;
  const nextTotalAmount = Math.round(
    (Math.max(0, currentTotal - promoDiscount) + Number.EPSILON) * 100
  ) / 100;

  const { error: updErr } = await supabase
    .from('event_registrations')
    .update({
      promo_code: check.promo.code,
      promo_discount_amount: promoDiscount,
      discount_amount: nextDiscountAmount,
      total_amount: nextTotalAmount,
      ...(nextTotalAmount <= 0
        ? { payment_status: 'waived', status: 'confirmed', payment_provider: 'free_registration' }
        : {}),
    })
    .eq('id', reg.id);

  if (updErr) {
    // Best-effort rollback of uses_count
    await supabase
      .from('promo_codes')
      .update({ uses_count: check.promo.uses_count })
      .eq('id', check.promo.id);
    return { applied: false, reason: updErr.message };
  }

  return {
    applied: true,
    promo_code: check.promo.code,
    promo_discount_amount: promoDiscount,
    discount_amount: nextDiscountAmount,
    total_amount: nextTotalAmount,
  };
}

function parseRawBody(req: VercelRequest): Record<string, unknown> | null {
  let raw: unknown = req.body;
  if (typeof raw === 'string') {
    try {
      raw = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

async function resolveRegistrationForEmail(
  code: string,
  email: string
) {
  const resolved = await resolveRegistrationForCodeAndEmail(code, email);
  if (!resolved) return null;

  const supabase = getAdminSupabase();
  const [{ data: reg, error }, { data: attendees }] = await Promise.all([
    supabase
      .from('event_registrations')
      .select(
        '*, events(id, slug, title, subtitle, category, delivery_mode, start_date, end_date, timezone, location_name, location_address, virtual_meeting_url, cover_image_url, status, require_payment, require_feedback_for_certificate)'
      )
      .eq('id', resolved.registration.id)
      .maybeSingle(),
    supabase
      .from('registration_attendees')
      .select('*')
      .eq('registration_id', resolved.registration.id)
      .order('created_at', { ascending: true }),
  ]);

  if (error || !reg) return null;

  return {
    reg,
    attendees: attendees ?? [],
    matched_by: resolved.matched_by,
  };
}

async function handleLookup(
  req: VercelRequest,
  payload: z.infer<typeof lookupSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`mypass_lookup:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many pass lookup requests. Please wait a minute and try again.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  const lookupCode = (payload.code || payload.registration_code || '').trim();
  const matched = await resolveRegistrationForEmail(lookupCode, payload.email);
  if (!matched) {
    sendJson(res, 404, {
      ok: false,
      error: 'No registration matched that reference code and email address. Check your confirmation details or submit a Payment Challenge below.',
    });
    return;
  }

  const { reg, attendees, matched_by } = matched;
  const supabase = getAdminSupabase();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const eventInfo = Array.isArray(reg.events) ? reg.events[0] : reg.events;
  const attendeeIds = attendees.map((a) => a.id);

  const [
    attendanceRes,
    certsRes,
    feedbackRes,
    challengesRes,
    site,
    ensuredInvoice,
  ] = await Promise.all([
    attendeeIds.length > 0
      ? supabase
          .from('attendance_logs')
          .select('attendee_id, session_label, action, recorded_at')
          .in('attendee_id', attendeeIds)
          .eq('action', 'check_in')
          .order('recorded_at', { ascending: true })
      : Promise.resolve({ data: [] }),
    attendeeIds.length > 0
      ? supabase
          .from('issued_certificates')
          .select(
            'id, certificate_code, attendee_id, recipient_name, recipient_email, organization, program_title, completion_date, issue_date, status, rendered_metadata'
          )
          .in('attendee_id', attendeeIds)
          .eq('status', 'valid')
          .order('issue_date', { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from('event_feedback_surveys')
      .select('id, nps_score, content_rating, facilitator_rating, logistics_rating, submitted_at')
      .eq('event_id', reg.event_id)
      .ilike('respondent_email', escapeLikeExact(normalizedEmail))
      .maybeSingle(),
    supabase
      .from('payment_challenges')
      .select(
        'id, case_number, challenge_type, status, priority, amount_claimed, currency, resolution_notes, resolved_at, created_at, credit_note_id'
      )
      .or(`registration_id.eq.${reg.id},registration_code.eq.${reg.registration_code}`)
      .order('created_at', { ascending: false })
      .limit(20),
    loadInvoiceSiteSummary(),
    Number(reg.total_amount ?? 0) > 0 || eventInfo?.require_payment !== false
      ? ensureInvoiceForRegistration(reg.id).catch(() => null)
      : Promise.resolve(null),
  ]);

  // Build checked_in_sessions[] per attendee
  const sessionsByAttendee = new Map<string, string[]>();
  for (const log of attendanceRes.data ?? []) {
    const arr = sessionsByAttendee.get(log.attendee_id) ?? [];
    if (log.session_label && !arr.includes(log.session_label)) {
      arr.push(log.session_label);
    }
    sessionsByAttendee.set(log.attendee_id, arr);
  }

  const enrichedAttendees = attendees.map((a) => ({
    ...a,
    checked_in_sessions: sessionsByAttendee.get(a.id) ?? [],
  }));

  const feedbackSubmitted = Boolean(feedbackRes.data);
  const requireFeedback = Boolean(eventInfo?.require_feedback_for_certificate);
  const rawCerts = certsRes.data ?? [];
  const certificatesGatedByFeedback = requireFeedback && !feedbackSubmitted && rawCerts.length > 0;
  const visibleCertificates = certificatesGatedByFeedback ? [] : rawCerts;

  let publicInvoice: Record<string, unknown> | null = null;
  if (ensuredInvoice) {
    const financial = await loadInvoiceFinancialRecords(ensuredInvoice.invoice.id, {
      publicSanitized: true,
    });
    const { created_by: _omit, ...rest } = ensuredInvoice.invoice;
    publicInvoice = {
      ...rest,
      registration_code: reg.registration_code,
      event_title: eventInfo?.title ?? null,
      event_location: eventInfo?.location_name ?? null,
      payments: financial.payments,
      credit_notes: financial.credit_notes,
      org_tin: site.org_tin,
      refund_policy_summary: site.refund_policy.policy_summary,
      fx_usd_rate: site.fx_usd_rate,
    };
  }

  let publicReceipt: Record<string, unknown> | null = null;
  if (reg.payment_status === 'paid' || reg.payment_status === 'waived') {
    try {
      const ensuredReceipt = await ensureReceiptForRegistrationOrInvoice({
        registrationId: reg.id,
        invoiceId: ensuredInvoice?.invoice.id ?? null,
      });
      if (ensuredReceipt) {
        publicReceipt = enrichReceiptForUi(ensuredReceipt.receipt, {
          invoiceNumber: ensuredInvoice?.invoice.invoice_number ?? null,
          registrationCode: reg.registration_code,
          event: eventInfo
            ? {
                id: eventInfo.id,
                slug: eventInfo.slug,
                title: eventInfo.title,
                start_date: eventInfo.start_date,
                end_date: eventInfo.end_date,
                location_name: eventInfo.location_name,
                delivery_mode: eventInfo.delivery_mode,
              }
            : null,
          site,
          publicSanitized: true,
        }) as unknown as Record<string, unknown>;
      }
    } catch {
      // Non-fatal: pass lookup still succeeds even if receipt generation fails
    }
  }

  const { events: _evNested, ...cleanReg } = reg;

  sendJson(res, 200, {
    ok: true,
    matched_by,
    registration: cleanReg,
    event: eventInfo ?? null,
    attendees: enrichedAttendees,
    invoice: publicInvoice,
    receipt: publicReceipt,
    site,
    certificates: visibleCertificates,
    certificates_gated_by_feedback: certificatesGatedByFeedback,
    certificates_available_count: rawCerts.length,
    feedback_submitted: feedbackSubmitted,
    feedback: feedbackRes.data ?? null,
    payment_challenges: (challengesRes.data ?? []).map((c) => ({
      ...c,
      amount_claimed: Number(c.amount_claimed) || 0,
    })),
    refund_policy: site.refund_policy,
  });
}

async function handleValidatePromo(
  req: VercelRequest,
  payload: z.infer<typeof validatePromoSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`mypass_promo:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      valid: false,
      reason: 'Too many voucher checks. Please wait a moment.',
    });
    return;
  }

  const result = await validatePromoCodeRecord({
    code: payload.code,
    event_id: payload.event_id,
    delegate_count: payload.delegate_count,
  });

  if (!result.valid || !result.promo) {
    sendJson(res, 200, {
      ok: true,
      valid: false,
      reason: result.reason || 'Invalid promo code.',
    });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    valid: true,
    code: result.promo.code,
    discount_type: result.promo.discount_type,
    discount_value: result.promo.discount_value,
    description: result.promo.description,
    min_delegates: result.promo.min_delegates,
  });
}

async function handleSubmitFeedback(
  req: VercelRequest,
  payload: z.infer<typeof submitFeedbackSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`mypass_feedback:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a minute.' });
    return;
  }

  const matched = await resolveRegistrationForEmail(payload.registration_code, payload.email);
  if (!matched || matched.reg.event_id !== payload.event_id) {
    sendJson(res, 404, {
      ok: false,
      error: 'Registration code and email did not match this event.',
    });
    return;
  }

  const supabase = getAdminSupabase();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const matchingAttendee =
    matched.attendees.find((a) => a.email && a.email.trim().toLowerCase() === normalizedEmail) ??
    matched.attendees[0] ??
    null;

  const { data: existingSurvey } = await supabase
    .from('event_feedback_surveys')
    .select('id')
    .eq('event_id', payload.event_id)
    .ilike('respondent_email', escapeLikeExact(normalizedEmail))
    .maybeSingle();

  const rowValues = {
    event_id: payload.event_id,
    registration_id: matched.reg.id,
    attendee_id: matchingAttendee?.id ?? null,
    respondent_name: matchingAttendee?.full_name || matched.reg.primary_contact_name,
    respondent_email: normalizedEmail,
    nps_score: payload.nps_score,
    content_rating: payload.content_rating,
    facilitator_rating: payload.facilitator_rating,
    logistics_rating: payload.logistics_rating,
    key_takeaways: payload.key_takeaways?.trim() || null,
    improvement_suggestions: payload.improvement_suggestions?.trim() || null,
    allow_testimonial_quote: payload.allow_testimonial_quote,
    submitted_at: new Date().toISOString(),
  };

  const { data: saved, error } = existingSurvey
    ? await supabase
        .from('event_feedback_surveys')
        .update(rowValues)
        .eq('id', existingSurvey.id)
        .select('*')
        .single()
    : await supabase.from('event_feedback_surveys').insert(rowValues).select('*').single();

  if (error || !saved) {
    sendJson(res, 500, { ok: false, error: error?.message || 'Unable to save course evaluation.' });
    return;
  }

  sendJson(res, existingSurvey ? 200 : 201, {
    ok: true,
    feedback: saved,
    certificates_unlocked: true,
    message: 'Thank you for submitting your evaluation. Your feedback has been recorded.',
  });
}

async function handleReportChallenge(
  req: VercelRequest,
  rawBody: Record<string, unknown>,
  payload: z.infer<typeof reportChallengeSchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const normalizedEmail = payload.reporter_email.trim().toLowerCase();
  const normalizedCode = payload.registration_code?.trim().toUpperCase() || null;

  // Check whether reporter authenticated with a genuine registration_code + email match
  let matchedReg: { id: string; event_id: string } | null = null;
  if (normalizedCode) {
    const matched = await resolveRegistrationForEmail(normalizedCode, normalizedEmail);
    if (matched) {
      matchedReg = { id: matched.reg.id, event_id: matched.reg.event_id };
    }
  }

  if (matchedReg) {
    // Registered delegate path: enforce persistent IP rate limit (no CAPTCHA friction required)
    const rl = await enforcePersistentRateLimit(req, 'payment_challenge');
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendJson(res, 429, { ok: false, code: 'rate_limited', error: rl.error });
      return;
    }
  } else {
    // Unregistered / interrupted payer path: enforce full CAPTCHA + honeypot + fill-time + rate-limit guard
    const guardInput = extractGuardPayload('payment_challenge', rawBody);
    const guard = await verifyPublicFormGuard(req, guardInput);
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
  }

  let registrationId = matchedReg?.id ?? null;
  let eventId = matchedReg?.event_id ?? payload.event_id ?? null;
  let invoiceId: string | null = null;

  // Try matching via transaction_reference if not yet linked to a registration
  if (!registrationId && payload.transaction_reference?.trim()) {
    const { data: tx } = await supabase
      .from('payment_transactions')
      .select('registration_id')
      .eq('external_reference', payload.transaction_reference.trim())
      .limit(1)
      .maybeSingle();
    if (tx?.registration_id) {
      registrationId = tx.registration_id;
    }
  }

  if (registrationId) {
    const [regRow, invRow] = await Promise.all([
      !eventId
        ? supabase.from('event_registrations').select('event_id').eq('id', registrationId).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('invoices')
        .select('id')
        .eq('registration_id', registrationId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (!eventId && regRow.data?.event_id) eventId = regRow.data.event_id;
    if (invRow.data?.id) invoiceId = invRow.data.id;
  }

  const priority = PAYMENT_CHALLENGE_TYPE_LABELS[payload.challenge_type].defaultPriority;
  const amountClaimed = Math.round((payload.amount_claimed + Number.EPSILON) * 100) / 100;

  const { data: inserted, error } = await supabase
    .from('payment_challenges')
    .insert({
      registration_id: registrationId,
      invoice_id: invoiceId,
      event_id: eventId,
      challenge_type: payload.challenge_type,
      reporter_name: payload.reporter_name,
      reporter_email: normalizedEmail,
      reporter_phone: payload.reporter_phone?.trim() || null,
      registration_code: normalizedCode,
      payment_provider: payload.payment_provider?.trim() || null,
      transaction_reference: payload.transaction_reference?.trim() || null,
      amount_claimed: amountClaimed,
      currency: payload.currency.toUpperCase(),
      deducted_at:
        payload.deducted_at && !Number.isNaN(Date.parse(payload.deducted_at))
          ? new Date(payload.deducted_at).toISOString()
          : null,
      description: payload.description,
      evidence_url: payload.evidence_url?.trim() || null,
      policy_acknowledged: true,
      status: 'open',
      priority,
    })
    .select('*')
    .single();

  if (error || !inserted) {
    sendJson(res, 500, { ok: false, error: error?.message || 'Unable to log payment challenge.' });
    return;
  }

  // Notify Finance & Admin alert recipients (email + real-time Slack/Teams/WhatsApp)
  await Promise.allSettled([
    notifyInternalAlert(supabase, {
      category: 'payment_challenge',
      severity: priority === 'urgent' ? 'urgent' : 'warning',
      dedupeKey: `challenge:${inserted.id}`,
      subject: `New Payment Challenge ${inserted.case_number} (${PAYMENT_CHALLENGE_TYPE_LABELS[payload.challenge_type].shortLabel})`,
      summary: `${payload.reporter_name} (${normalizedEmail}) submitted a ${PAYMENT_CHALLENGE_TYPE_LABELS[payload.challenge_type].label} claim for ${inserted.currency} ${amountClaimed.toFixed(2)}.`,
      details: {
        case_number: inserted.case_number,
        challenge_type: inserted.challenge_type,
        priority: inserted.priority,
        registration_code: inserted.registration_code ?? 'Unlinked',
        payment_provider: inserted.payment_provider ?? 'Unspecified',
        transaction_reference: inserted.transaction_reference ?? 'None provided',
        amount_claimed: `${inserted.currency} ${amountClaimed.toFixed(2)}`,
      },
    }),
    dispatchOpsAlert(supabase, 'payment_challenge_created', {
      title: `New Payment Challenge ${inserted.case_number}`,
      summary: `${payload.reporter_name} (${normalizedEmail}) logged ${PAYMENT_CHALLENGE_TYPE_LABELS[payload.challenge_type].label} for ${inserted.currency} ${amountClaimed.toFixed(2)}.`,
      severity: priority === 'urgent' ? 'critical' : 'warning',
      fields: {
        CaseNumber: inserted.case_number,
        Type: inserted.challenge_type,
        Priority: inserted.priority,
        Registration: inserted.registration_code ?? 'Unlinked',
        Amount: `${inserted.currency} ${amountClaimed.toFixed(2)}`,
      },
      url: `${getSiteUrl()}/admin/finance`,
    }),
  ]);

  sendJson(res, 201, {
    ok: true,
    case_number: inserted.case_number,
    challenge: {
      id: inserted.id,
      case_number: inserted.case_number,
      challenge_type: inserted.challenge_type,
      status: inserted.status,
      priority: inserted.priority,
      amount_claimed: Number(inserted.amount_claimed) || 0,
      currency: inserted.currency,
      created_at: inserted.created_at,
    },
    message: `Payment Challenge ${inserted.case_number} has been logged with TSL Finance Desk.`,
  });
}

async function handleJoinWaitlist(
  req: VercelRequest,
  rawBody: Record<string, unknown>,
  payload: z.infer<typeof joinWaitlistSchema>,
  res: VercelResponse
): Promise<void> {
  const guardInput = extractGuardPayload('waitlist', rawBody);
  const guard = await verifyPublicFormGuard(req, guardInput);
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

  const supabase = getAdminSupabase();
  const { data: ev } = await supabase
    .from('events')
    .select('id, title')
    .eq('id', payload.event_id)
    .maybeSingle();

  if (!ev) {
    sendJson(res, 404, { ok: false, error: 'Selected event was not found.' });
    return;
  }

  const { data: inserted, error } = await supabase
    .from('event_waitlist')
    .insert({
      event_id: payload.event_id,
      full_name: payload.full_name,
      email: payload.email.trim().toLowerCase(),
      phone: payload.phone?.trim() || null,
      organization: payload.organization?.trim() || null,
      seats_requested: payload.seats_requested,
      status: 'waiting',
      notes: payload.notes?.trim() || null,
    })
    .select('id, event_id, full_name, email, seats_requested, status, created_at')
    .single();

  if (error || !inserted) {
    sendJson(res, 500, { ok: false, error: error?.message || 'Unable to join event waitlist.' });
    return;
  }

  sendJson(res, 201, {
    ok: true,
    waitlist_id: inserted.id,
    waitlist: inserted,
    event_title: ev.title,
    message: `You have been added to the priority waitlist for ${ev.title}.`,
  });
}

async function handleDownloadCertificatePdf(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`cert_pdf:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Too many certificate PDF requests. Please retry shortly.' });
    return;
  }

  const code = (
    getQueryParam(req, 'code') ||
    getQueryParam(req, 'certificate_code') ||
    ''
  ).trim();
  const inlineMode = getQueryParam(req, 'inline') === '1' || getQueryParam(req, 'inline') === 'true';

  if (!code || code.length < 4) {
    sendJson(res, 400, { ok: false, error: 'Provide a valid certificate code.' });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: cert, error } = await supabase
    .from('issued_certificates')
    .select(
      'id, certificate_code, template_id, recipient_name, organization, program_title, completion_date, issue_date, valid_until, template_snapshot, status, rendered_metadata'
    )
    .ilike('certificate_code', escapeLikeExact(code))
    .maybeSingle();

  if (error || !cert || cert.status !== 'valid') {
    sendJson(res, 404, {
      ok: false,
      error: 'No active certificate matched that serial code.',
    });
    return;
  }

  const hasFrozenSnapshot =
    Boolean(cert.template_snapshot) &&
    typeof cert.template_snapshot === 'object' &&
    !Array.isArray(cert.template_snapshot) &&
    Object.keys(cert.template_snapshot as Record<string, unknown>).length > 0;

  const tplSelect =
    'orientation, title_text, subtitle_text, body_template, footer_note, cpd_hours_label, seal_text, signatories, serial_prefix, accreditation_code, validity_years, font_pairing, stamp_mode, stamp_image_url, watermark_enabled, watermark_image_url, watermark_opacity, partner_branding_config';

  const [tplRes, siteRes] = await Promise.all([
    hasFrozenSnapshot
      ? Promise.resolve({ data: null })
      : cert.template_id
        ? supabase.from('certificate_templates').select(tplSelect).eq('id', cert.template_id).maybeSingle()
        : supabase
            .from('certificate_templates')
            .select(tplSelect)
            .eq('is_default', true)
            .limit(1)
            .maybeSingle(),
    supabase
      .from('site_settings')
      .select('org_name, address')
      .eq('singleton_key', 'default')
      .maybeSingle(),
  ]);

  const pdfBytes = await generateOfficialCertificatePdf({
    certificate: cert,
    template: tplRes.data ?? null,
    site: siteRes.data ?? null,
    siteUrl: getSiteUrl(),
  });

  const safeCode = cert.certificate_code.replace(/[^a-zA-Z0-9._-]/g, '-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${inlineMode ? 'inline' : 'attachment'}; filename="TSL-Certificate-${safeCode}.pdf"`
  );
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(Buffer.from(pdfBytes));
}

async function handleRequestAlumniOtp(
  req: VercelRequest,
  rawBody: Record<string, unknown>,
  payload: z.infer<typeof requestAlumniOtpSchema>,
  res: VercelResponse
): Promise<void> {
  // Enforce full PublicFormGuard (CAPTCHA + honeypot + fill-time + persistent IP rate limit)
  const guardInput = extractGuardPayload('alumni_otp', rawBody);
  const guard = await verifyPublicFormGuard(req, guardInput);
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

  const supabase = getAdminSupabase();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const safePattern = escapeLikeExact(normalizedEmail);
  const genericMsg =
    'If this email address matches a TSL Academy registration or certificate record, a 6-digit sign-in code has been sent. Codes remain valid for 10 minutes.';

  // Check whether this email exists in event_registrations, registration_attendees, or issued_certificates
  const [regRes, attRes, certRes] = await Promise.all([
    supabase
      .from('event_registrations')
      .select('id, primary_contact_name')
      .ilike('primary_contact_email', safePattern)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('registration_attendees')
      .select('id, full_name')
      .ilike('email', safePattern)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('issued_certificates')
      .select('id, recipient_name')
      .ilike('recipient_email', safePattern)
      .eq('status', 'valid')
      .limit(1)
      .maybeSingle(),
  ]);

  const foundRecord = regRes.data || attRes.data || certRes.data;
  if (!foundRecord) {
    // Anti-enumeration + zero outbound email spam to unknown addresses
    sendJson(res, 200, {
      ok: true,
      expires_in_seconds: 600,
      message: genericMsg,
    });
    return;
  }

  const recipientName =
    regRes.data?.primary_contact_name ||
    attRes.data?.full_name ||
    certRes.data?.recipient_name ||
    'TSL Academy Delegate';

  // Generate 6-digit single-use OTP (10-minute TTL)
  const otpCode = String(crypto.randomInt(100000, 999999));
  const otpHash = hashAlumniOtp(normalizedEmail, otpCode);
  const expiresAtIso = new Date(Date.now() + 10 * 60_000).toISOString();
  const ipHash = hashClientIp(getClientIp(req));

  // Revoke any unverified earlier codes for this email cleanly
  await supabase
    .from('alumni_otp_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('email', normalizedEmail)
    .is('verified_at', null)
    .is('revoked_at', null);

  const { error: insErr } = await supabase.from('alumni_otp_sessions').insert({
    email: normalizedEmail,
    otp_hash: otpHash,
    attempts: 0,
    otp_expires_at: expiresAtIso,
    ip_hash: ipHash,
  });

  if (insErr) {
    sendJson(res, 500, { ok: false, error: 'Unable to issue sign-in code right now.' });
    return;
  }

  const siteUrl = getSiteUrl();
  const subject = `Your TSL Academy Alumni Portal Code: ${otpCode}`;
  const text = [
    `Hello ${recipientName},`,
    '',
    `Your single-use 6-digit sign-in code for the TSL Academy Alumni CPD & Materials Portal is: ${otpCode}`,
    '',
    'This code expires in 10 minutes and can be used once. If you did not request access, you may safely disregard this email.',
    '',
    `Portal: ${siteUrl}/my-pass?tab=alumni`,
    'TSL Sustainability & TSL Academy',
  ].join('\n');

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;line-height:1.6">
      <div style="background:#024526;color:#ffffff;padding:20px 24px;border-radius:8px 8px 0 0">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0">TSL Academy Alumni Portal</div>
        <h1 style="margin:6px 0 0;font-size:19px">Your 6-Digit Sign-In Code</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:0;padding:22px 24px;border-radius:0 0 8px 8px">
        <p>Hello <strong>${escapeHtml(recipientName)}</strong>,</p>
        <p>Enter the single-use code below to access your multi-year ICAG/CPD transcript, official certificates, tax invoices, and private course materials vault:</p>
        <div style="margin:18px 0;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;font-family:monospace;font-size:30px;font-weight:700;letter-spacing:0.25em;color:#024526">${escapeHtml(otpCode)}</div>
        <p style="font-size:13px;color:#475569">This code expires in <strong>10 minutes</strong>. If you did not request this code, no action is needed.</p>
      </div>
    </div>`;

  await sendGuardedSystemEmail({
    to: normalizedEmail,
    toName: recipientName,
    subject,
    html,
    text,
    context: `alumni_otp:${normalizedEmail}`,
    isAdminAction: false,
    isVerifiedPaidTransaction: true,
  });

  sendJson(res, 200, {
    ok: true,
    expires_in_seconds: 600,
    message: genericMsg,
  });
}

async function handleVerifyAlumniOtp(
  req: VercelRequest,
  payload: z.infer<typeof verifyAlumniOtpSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`alumni_otp_verify:${ip}`, 15, 15 * 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many code attempts. Please wait a few minutes before retrying.',
    });
    return;
  }

  const supabase = getAdminSupabase();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const submittedCode = (payload.otp_code || payload.code || '').trim();
  const nowIso = new Date().toISOString();

  const { data: session, error } = await supabase
    .from('alumni_otp_sessions')
    .select('*')
    .eq('email', normalizedEmail)
    .is('verified_at', null)
    .is('revoked_at', null)
    .gt('otp_expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !session) {
    sendJson(res, 401, {
      ok: false,
      error: 'Invalid or expired sign-in code. Please request a fresh 6-digit code.',
    });
    return;
  }

  if (session.attempts >= 5) {
    await supabase
      .from('alumni_otp_sessions')
      .update({ revoked_at: nowIso })
      .eq('id', session.id);
    sendJson(res, 401, {
      ok: false,
      error: 'Maximum attempts reached for this code. Please request a new code.',
    });
    return;
  }

  const expectedHash = hashAlumniOtp(normalizedEmail, submittedCode);
  if (!timingSafeEqualHex(expectedHash, session.otp_hash)) {
    const nextAttempts = session.attempts + 1;
    await supabase
      .from('alumni_otp_sessions')
      .update({
        attempts: nextAttempts,
        ...(nextAttempts >= 5 ? { revoked_at: nowIso } : {}),
      })
      .eq('id', session.id);

    sendJson(res, 401, {
      ok: false,
      error:
        nextAttempts >= 5
          ? 'Code invalidated after 5 failed attempts. Please request a new code.'
          : `Incorrect 6-digit code (${5 - nextAttempts} attempt(s) remaining).`,
    });
    return;
  }

  const sessionToken = generateAlumniSessionToken();
  const sessionTokenHash = hashAlumniSessionToken(sessionToken);
  const sessionExpiresAt = new Date(Date.now() + 24 * 60 * 60_000).toISOString();

  const { error: updErr } = await supabase
    .from('alumni_otp_sessions')
    .update({
      session_token_hash: sessionTokenHash,
      verified_at: nowIso,
      session_expires_at: sessionExpiresAt,
    })
    .eq('id', session.id);

  if (updErr) {
    sendJson(res, 500, { ok: false, error: 'Unable to activate alumni session.' });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    session_token: sessionToken,
    expires_at: sessionExpiresAt,
    email: normalizedEmail,
  });
}

async function handleGetAlumniTranscript(
  req: VercelRequest,
  payload: z.infer<typeof getAlumniTranscriptSchema>,
  res: VercelResponse
): Promise<void> {
  const token =
    payload.session_token ||
    (typeof req.headers['x-alumni-token'] === 'string' ? req.headers['x-alumni-token'].trim() : '');

  const supabase = getAdminSupabase();
  const auth = await verifyAlumniSessionToken(supabase, token);
  if (!auth.valid) {
    sendJson(res, 401, {
      ok: false,
      error: 'Your alumni session has expired or is invalid. Please sign in with a fresh 6-digit code.',
    });
    return;
  }

  const email = auth.email;
  const safePattern = escapeLikeExact(email);

  const [primaryRegsRes, attendeeRowsRes, certsRes, directInvoicesRes] = await Promise.all([
    supabase
      .from('event_registrations')
      .select(
        'id, registration_code, event_id, primary_contact_name, organization, participant_count, total_amount, currency, payment_status, status, created_at'
      )
      .ilike('primary_contact_email', safePattern)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('registration_attendees')
      .select('id, registration_id, event_id, full_name, organization, checked_in, checked_in_at')
      .ilike('email', safePattern)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('issued_certificates')
      .select(
        'id, certificate_code, event_id, program_id, recipient_name, organization, program_title, completion_date, issue_date, valid_until, status, rendered_metadata'
      )
      .ilike('recipient_email', safePattern)
      .eq('status', 'valid')
      .order('issue_date', { ascending: false })
      .limit(100),
    supabase
      .from('invoices')
      .select(
        'id, invoice_number, registration_id, event_id, bill_to_name, bill_to_organization, currency, total_amount, amount_paid, status, po_number, payment_terms, po_approval_status, due_date, issued_at, paid_at'
      )
      .ilike('bill_to_email', safePattern)
      .order('issued_at', { ascending: false })
      .limit(100),
  ]);

  const primaryRegs = primaryRegsRes.data ?? [];
  const attendeeRows = attendeeRowsRes.data ?? [];
  const certs = certsRes.data ?? [];

  const regIdSet = new Set<string>(primaryRegs.map((r) => r.id));
  const missingRegIds = attendeeRows
    .map((a) => a.registration_id)
    .filter((id) => id && !regIdSet.has(id));

  let allRegs = [...primaryRegs];
  if (missingRegIds.length > 0) {
    const { data: extraRegs } = await supabase
      .from('event_registrations')
      .select(
        'id, registration_code, event_id, primary_contact_name, organization, participant_count, total_amount, currency, payment_status, status, created_at'
      )
      .in('id', Array.from(new Set(missingRegIds)));
    if (extraRegs) {
      allRegs = [...allRegs, ...extraRegs];
      for (const r of extraRegs) regIdSet.add(r.id);
    }
  }

  type AlumniInvoiceItem = NonNullable<typeof directInvoicesRes.data>[number];
  const invoiceMap = new Map<string, AlumniInvoiceItem>();
  for (const inv of directInvoicesRes.data ?? []) {
    invoiceMap.set(inv.id, inv);
  }
  if (regIdSet.size > 0) {
    const { data: regInvoices } = await supabase
      .from('invoices')
      .select(
        'id, invoice_number, registration_id, event_id, bill_to_name, bill_to_organization, currency, total_amount, amount_paid, status, po_number, payment_terms, po_approval_status, due_date, issued_at, paid_at'
      )
      .in('registration_id', Array.from(regIdSet));
    for (const inv of regInvoices ?? []) {
      invoiceMap.set(inv.id, inv);
    }
  }

  const eventIds = Array.from(
    new Set(
      [
        ...allRegs.map((r) => r.event_id),
        ...certs.map((c) => c.event_id),
        ...Array.from(invoiceMap.values()).map((i) => i.event_id),
      ].filter((id): id is string => Boolean(id))
    )
  );

  const eventsRes =
    eventIds.length > 0
      ? await supabase
          .from('events')
          .select('id, slug, title, program_id, start_date, end_date, location_name, delivery_mode')
          .in('id', eventIds)
      : { data: [] };

  const eventMap = new Map((eventsRes.data ?? []).map((ev) => [ev.id, ev]));

  const programIds = Array.from(
    new Set(
      [
        ...(eventsRes.data ?? []).map((ev) => ev.program_id),
        ...certs.map((c) => c.program_id),
      ].filter((id): id is string => Boolean(id))
    )
  );

  const programsRes =
    programIds.length > 0
      ? await supabase
          .from('academy_programs')
          .select('id, slug, code, title, cpd_credits, duration_label')
          .in('id', programIds)
      : { data: [] };

  const programMap = new Map((programsRes.data ?? []).map((p) => [p.id, p]));

  const eligibleEventIds = new Set<string>();
  const eligibleProgramIds = new Set<string>();

  for (const reg of allRegs) {
    const eligible =
      reg.status === 'confirmed' ||
      reg.status === 'attended' ||
      reg.payment_status === 'paid' ||
      reg.payment_status === 'waived';
    if (!eligible) continue;
    eligibleEventIds.add(reg.event_id);
    const ev = eventMap.get(reg.event_id);
    if (ev?.program_id) eligibleProgramIds.add(ev.program_id);
  }
  for (const cert of certs) {
    if (cert.event_id) eligibleEventIds.add(cert.event_id);
    if (cert.program_id) eligibleProgramIds.add(cert.program_id);
  }

  const materialFilters: string[] = [];
  if (eligibleProgramIds.size > 0) {
    materialFilters.push(`program_id.in.(${Array.from(eligibleProgramIds).join(',')})`);
  }
  if (eligibleEventIds.size > 0) {
    materialFilters.push(`event_id.in.(${Array.from(eligibleEventIds).join(',')})`);
  }

  const rawMaterials =
    materialFilters.length > 0
      ? (
          await supabase
            .from('course_materials')
            .select('*')
            .eq('is_published', true)
            .or(materialFilters.join(','))
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: false })
        ).data ?? []
      : [];

  // Fresh 5-minute (300s) signed Storage URLs from private `tsl-course-materials` bucket
  const courseMaterials = await Promise.all(
    rawMaterials.map(async (m) => {
      let signedUrl: string | null = null;
      if (m.storage_path) {
        const bucket = m.storage_bucket || 'tsl-course-materials';
        const { data: signed } = await supabase.storage
          .from(bucket)
          .createSignedUrl(m.storage_path, 300, {
            download: m.file_name || undefined,
          });
        signedUrl = signed?.signedUrl ?? null;
      }
      const ev = m.event_id ? eventMap.get(m.event_id) : null;
      const prog = m.program_id ? programMap.get(m.program_id) : null;
      return {
        id: m.id,
        title: m.title,
        description: m.description,
        material_type: m.material_type,
        file_name: m.file_name,
        file_size_bytes: m.file_size_bytes,
        mime_type: m.mime_type,
        program_id: m.program_id,
        program_title: prog?.title ?? null,
        event_id: m.event_id,
        event_title: ev?.title ?? null,
        external_url: m.external_url,
        signed_url: signedUrl,
        expires_in_seconds: signedUrl ? 300 : null,
      };
    })
  );

  const transcriptRows: {
    id: string;
    year: number;
    program_title: string;
    event_title: string | null;
    completion_date: string;
    cpd_credits: number;
    cpd_label: string;
    certificate_code: string | null;
    status: string;
    certificate_pdf_url: string | null;
  }[] = [];

  const certEventIdsCovered = new Set<string>();
  for (const cert of certs) {
    if (cert.event_id) certEventIdsCovered.add(cert.event_id);
    const ev = cert.event_id ? eventMap.get(cert.event_id) : null;
    const prog =
      (cert.program_id ? programMap.get(cert.program_id) : null) ??
      (ev?.program_id ? programMap.get(ev.program_id) : null);
    const meta =
      cert.rendered_metadata &&
      typeof cert.rendered_metadata === 'object' &&
      !Array.isArray(cert.rendered_metadata)
        ? (cert.rendered_metadata as Record<string, unknown>)
        : {};
    const cpdRaw = meta.cpd_hours || prog?.cpd_credits || '';
    const credits = parseCpdCredits(cpdRaw);
    const dateStr = cert.completion_date || cert.issue_date;
    const year = new Date(dateStr).getUTCFullYear() || new Date().getUTCFullYear();

    transcriptRows.push({
      id: cert.id,
      year,
      program_title: cert.program_title,
      event_title: ev?.title ?? null,
      completion_date: dateStr,
      cpd_credits: credits,
      cpd_label:
        typeof cpdRaw === 'string' && cpdRaw.trim()
          ? cpdRaw.trim()
          : credits > 0
            ? `${credits} CPD Hours`
            : 'Executive Attendance',
      certificate_code: cert.certificate_code,
      status: 'Certified',
      certificate_pdf_url: `/api/my-pass?action=download_certificate_pdf&code=${encodeURIComponent(cert.certificate_code)}`,
    });
  }

  for (const reg of allRegs) {
    if (certEventIdsCovered.has(reg.event_id) || reg.status === 'cancelled') continue;
    const ev = eventMap.get(reg.event_id);
    if (!ev) continue;
    const prog = ev.program_id ? programMap.get(ev.program_id) : null;
    const dateStr = ev.end_date || ev.start_date || reg.created_at;
    const year = new Date(dateStr).getUTCFullYear() || new Date().getUTCFullYear();
    const isAttended = reg.status === 'attended';
    const credits = isAttended ? parseCpdCredits(prog?.cpd_credits) : 0;

    transcriptRows.push({
      id: reg.id,
      year,
      program_title: prog?.title || ev.title,
      event_title: ev.title,
      completion_date: dateStr.slice(0, 10),
      cpd_credits: credits,
      cpd_label: prog?.cpd_credits || (credits > 0 ? `${credits} CPD Hours` : 'Enrolled'),
      certificate_code: null,
      status: isAttended ? 'Completed' : reg.status === 'confirmed' ? 'Confirmed' : 'Pending',
      certificate_pdf_url: null,
    });
  }

  transcriptRows.sort((a, b) => b.completion_date.localeCompare(a.completion_date));
  const totalCpdCredits =
    Math.round(transcriptRows.reduce((acc, r) => acc + r.cpd_credits, 0) * 10) / 10;

  const fullName =
    certs[0]?.recipient_name ||
    attendeeRows[0]?.full_name ||
    allRegs[0]?.primary_contact_name ||
    email;
  const organization =
    certs[0]?.organization ||
    attendeeRows[0]?.organization ||
    allRegs[0]?.organization ||
    null;

  const encodedToken = encodeURIComponent(token);

  sendJson(res, 200, {
    ok: true,
    email,
    full_name: fullName,
    organization,
    total_cpd_credits: totalCpdCredits,
    programs_completed_count: transcriptRows.filter(
      (r) => r.status === 'Certified' || r.status === 'Completed'
    ).length,
    transcript_rows: transcriptRows,
    certificates: certs.map((c) => ({
      ...c,
      pdf_url: `/api/my-pass?action=download_certificate_pdf&code=${encodeURIComponent(c.certificate_code)}`,
      verify_url: `/verify/${encodeURIComponent(c.certificate_code)}`,
    })),
    invoices: Array.from(invoiceMap.values())
      .sort((a, b) => b.issued_at.localeCompare(a.issued_at))
      .map((inv) => ({
        ...inv,
        total_amount: Number(inv.total_amount) || 0,
        amount_paid: Number(inv.amount_paid) || 0,
        event_title: inv.event_id ? eventMap.get(inv.event_id)?.title ?? null : null,
        pdf_url: `/api/invoices?action=download_pdf&id=${encodeURIComponent(inv.id)}&alumni_token=${encodedToken}`,
      })),
    course_materials: courseMaterials,
  });
}

async function handleSignOutAlumni(
  req: VercelRequest,
  payload: z.infer<typeof signOutAlumniSchema>,
  res: VercelResponse
): Promise<void> {
  const token =
    payload.session_token ||
    (typeof req.headers['x-alumni-token'] === 'string' ? req.headers['x-alumni-token'].trim() : '');

  if (token) {
    const supabase = getAdminSupabase();
    const tokenHash = hashAlumniSessionToken(token);
    await supabase
      .from('alumni_otp_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('session_token_hash', tokenHash);
  }

  sendJson(res, 200, { ok: true, signed_out: true });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (
    applyCors(req, res, {
      methods: 'GET, POST, OPTIONS',
      headers: 'Content-Type, Accept, Authorization, X-Alumni-Token',
    })
  ) {
    return;
  }

  if (req.method === 'GET') {
    const action = getQueryParam(req, 'action');
    if (action === 'download_certificate_pdf') {
      try {
        await handleDownloadCertificatePdf(req, res);
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to generate certificate PDF.',
        });
      }
      return;
    }
    sendJson(res, 400, {
      ok: false,
      error: 'Unsupported GET action. Use ?action=download_certificate_pdf&code=<serial>.',
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const sizeCheck = assertBodyWithinLimit(req);
  if (!sizeCheck.ok) {
    sendJson(res, 413, { ok: false, error: sizeCheck.error });
    return;
  }

  const rawBody = parseRawBody(req);
  if (!rawBody) {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
    return;
  }

  const action = typeof rawBody.action === 'string' ? rawBody.action.trim() : '';

  try {
    switch (action) {
      case 'lookup': {
        const parsed = lookupSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid lookup request.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleLookup(req, parsed.data, res);
        return;
      }
      case 'validate_promo': {
        const parsed = validatePromoSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            valid: false,
            reason: parsed.error.issues[0]?.message || 'Invalid promo validation request.',
          });
          return;
        }
        await handleValidatePromo(req, parsed.data, res);
        return;
      }
      case 'submit_feedback': {
        const parsed = submitFeedbackSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid evaluation submission.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleSubmitFeedback(req, parsed.data, res);
        return;
      }
      case 'report_challenge': {
        const parsed = reportChallengeSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            code: 'validation_failed',
            error: parsed.error.issues[0]?.message || 'Please complete all required challenge fields.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleReportChallenge(req, rawBody, parsed.data, res);
        return;
      }
      case 'join_waitlist': {
        const parsed = joinWaitlistSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            code: 'validation_failed',
            error: parsed.error.issues[0]?.message || 'Please complete all required waitlist fields.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleJoinWaitlist(req, rawBody, parsed.data, res);
        return;
      }
      case 'request_alumni_otp': {
        const parsed = requestAlumniOtpSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            code: 'validation_failed',
            error: parsed.error.issues[0]?.message || 'Enter a valid email address.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleRequestAlumniOtp(req, rawBody, parsed.data, res);
        return;
      }
      case 'verify_alumni_otp': {
        const parsed = verifyAlumniOtpSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            code: 'validation_failed',
            error: parsed.error.issues[0]?.message || 'Enter your email and 6-digit code.',
            issues: parsed.error.issues,
          });
          return;
        }
        await handleVerifyAlumniOtp(req, parsed.data, res);
        return;
      }
      case 'get_alumni_transcript': {
        const parsed = getAlumniTranscriptSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid alumni session request.',
          });
          return;
        }
        await handleGetAlumniTranscript(req, parsed.data, res);
        return;
      }
      case 'sign_out_alumni': {
        const parsed = signOutAlumniSchema.safeParse(rawBody);
        if (!parsed.success) {
          sendJson(res, 400, { ok: false, error: 'Invalid sign-out request.' });
          return;
        }
        await handleSignOutAlumni(req, parsed.data, res);
        return;
      }
      default:
        sendJson(res, 400, {
          ok: false,
          error:
            'Unsupported action. Expected one of: lookup, validate_promo, submit_feedback, report_challenge, join_waitlist, request_alumni_otp, verify_alumni_otp, get_alumni_transcript, sign_out_alumni.',
        });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Delegate portal service error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

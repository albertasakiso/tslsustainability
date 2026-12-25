import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { PaymentChallengeType } from '../src/lib/database.types';
import {
  PAYMENT_CHALLENGE_TYPES,
  PAYMENT_CHALLENGE_TYPE_LABELS,
} from '../src/lib/financePolicy';
import {
  enforcePersistentRateLimit,
  extractGuardPayload,
  verifyPublicFormGuard,
} from './_lib/antiAbuse';
import {
  ensureInvoiceForRegistration,
  loadInvoiceFinancialRecords,
  loadInvoiceSiteSummary,
} from './_lib/invoiceHelpers';
import {
  applyCors,
  assertBodyWithinLimit,
  checkRateLimit,
  escapeLikeExact,
  getAdminSupabase,
  getClientIp,
  sendJson,
} from './_lib/supabase';
import { notifyInternalAlert } from './notifications';

const challengeTypeEnum = z.enum(
  PAYMENT_CHALLENGE_TYPES as unknown as [PaymentChallengeType, ...PaymentChallengeType[]]
);

const lookupSchema = z.object({
  action: z.literal('lookup'),
  registration_code: z.string().trim().min(4, 'Enter your registration code.').max(80),
  email: z.string().trim().email('Enter the email address used during registration.').max(200),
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
  registrationCode: string,
  email: string
) {
  const supabase = getAdminSupabase();
  const normalizedCode = registrationCode.trim().toUpperCase();
  const normalizedEmail = email.trim().toLowerCase();

  const { data: reg, error } = await supabase
    .from('event_registrations')
    .select(
      '*, events(id, slug, title, subtitle, category, delivery_mode, start_date, end_date, timezone, location_name, location_address, virtual_meeting_url, cover_image_url, status, require_payment, require_feedback_for_certificate)'
    )
    .eq('registration_code', normalizedCode)
    .maybeSingle();

  if (error || !reg) return null;

  const { data: attendees } = await supabase
    .from('registration_attendees')
    .select('*')
    .eq('registration_id', reg.id)
    .order('created_at', { ascending: true });

  const attList = attendees ?? [];
  const matchesPrimary = reg.primary_contact_email.trim().toLowerCase() === normalizedEmail;
  const matchesAttendee = attList.some(
    (a) => a.email && a.email.trim().toLowerCase() === normalizedEmail
  );

  if (!matchesPrimary && !matchesAttendee) return null;

  return { reg, attendees: attList };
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

  const matched = await resolveRegistrationForEmail(payload.registration_code, payload.email);
  if (!matched) {
    sendJson(res, 404, {
      ok: false,
      error: 'No registration matched that code and email address. Check your confirmation details or submit a Payment Challenge below.',
    });
    return;
  }

  const { reg, attendees } = matched;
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

  const { events: _evNested, ...cleanReg } = reg;

  sendJson(res, 200, {
    ok: true,
    registration: cleanReg,
    event: eventInfo ?? null,
    attendees: enrichedAttendees,
    invoice: publicInvoice,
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

  // Notify Finance & Admin alert recipients (rate-limited & fail-closed guarded)
  await notifyInternalAlert(supabase, {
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
  });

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

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'POST, OPTIONS' })) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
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
      default:
        sendJson(res, 400, {
          ok: false,
          error:
            'Unsupported action. Expected one of: lookup, validate_promo, submit_feedback, report_challenge, join_waitlist.',
        });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Delegate portal service error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

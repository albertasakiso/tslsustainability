import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type {
  CreditNotePolicyTier,
  Database,
  Json,
  PaymentChallengePriority,
  PaymentChallengeStatus,
  PaymentChallengeType,
} from '../src/lib/database.types';
import {
  CREDIT_NOTE_POLICY_TIERS,
  DEFAULT_FX_USD_RATE,
  PAYMENT_CHALLENGE_STATUSES,
  PAYMENT_CHALLENGE_TYPES,
  PAYMENT_CHALLENGE_TYPE_LABELS,
  parseRefundPolicyConfig,
  parseTaxConfig,
} from '../src/lib/financePolicy';
import {
  ensureInvoiceForRegistration,
  normalizeInvoiceRecord,
} from './_lib/invoiceHelpers';
import {
  applyCors,
  asStringRecord,
  checkRateLimit,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAnyPermissionRequest,
} from './_lib/supabase';
import { dispatchVerifiedPaymentConfirmation } from './notifications';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const challengeTypeEnum = z.enum(
  PAYMENT_CHALLENGE_TYPES as unknown as [PaymentChallengeType, ...PaymentChallengeType[]]
);
const challengeStatusEnum = z.enum(
  PAYMENT_CHALLENGE_STATUSES as unknown as [PaymentChallengeStatus, ...PaymentChallengeStatus[]]
);
const challengePriorityEnum = z.enum(['normal', 'high', 'urgent']);
const policyTierEnum = z.enum(
  CREDIT_NOTE_POLICY_TIERS as unknown as [CreditNotePolicyTier, ...CreditNotePolicyTier[]]
);

const publicPolicySchema = z.object({
  action: z.literal('public_policy'),
});

const lookupChallengeStatusSchema = z.object({
  action: z.literal('lookup_challenge_status'),
  case_number: z.string().trim().min(4).max(60),
  email: z.string().trim().email().max(200),
});

const dashboardSchema = z.object({
  action: z.literal('dashboard'),
  from: z.string().trim().max(40).optional().nullable(),
  to: z.string().trim().max(40).optional().nullable(),
});

const recordInstallmentSchema = z.object({
  action: z.literal('record_installment'),
  invoice_id: z.string().uuid(),
  amount: z.number().positive('Installment amount must be greater than zero.').max(100_000_000),
  payment_method: z.string().trim().min(2).max(64),
  reference: z.string().trim().max(160).optional().nullable(),
  received_at: z.string().trim().max(64).optional().nullable(),
  notes: z.string().trim().max(1500).optional().nullable(),
});

const issueCreditNoteSchema = z.object({
  action: z.literal('issue_credit_note'),
  invoice_id: z.string().uuid(),
  amount: z.number().positive('Credit note amount must be greater than zero.').max(100_000_000),
  reason: z.string().trim().min(3, 'Provide a clear reason for the credit note.').max(1500),
  policy_tier: policyTierEnum.default('full_refund'),
  refund_method: z.string().trim().min(2).max(64).default('bank_transfer'),
  challenge_id: z.string().uuid().optional().nullable(),
  trigger_paystack_refund: z.boolean().optional().default(false),
  notes: z.string().trim().max(1500).optional().nullable(),
});

const createChallengeStaffSchema = z.object({
  action: z.literal('create_challenge_staff'),
  challenge_type: challengeTypeEnum,
  reporter_name: z.string().trim().min(2).max(160),
  reporter_email: z.string().trim().email().max(200),
  reporter_phone: z.string().trim().max(40).optional().nullable(),
  registration_code: z.string().trim().max(80).optional().nullable(),
  registration_id: z.string().uuid().optional().nullable(),
  invoice_id: z.string().uuid().optional().nullable(),
  event_id: z.string().uuid().optional().nullable(),
  payment_provider: z.string().trim().max(64).optional().nullable(),
  transaction_reference: z.string().trim().max(160).optional().nullable(),
  amount_claimed: z.number().min(0).max(100_000_000).default(0),
  currency: z.string().trim().min(3).max(8).default('GHS'),
  deducted_at: z.string().trim().max(64).optional().nullable(),
  description: z.string().trim().min(5).max(4000),
  evidence_url: z.string().trim().max(600).optional().nullable(),
  priority: challengePriorityEnum.optional(),
  assigned_to: z.string().uuid().optional().nullable(),
});

const updateChallengeSchema = z.object({
  action: z.literal('update_challenge'),
  id: z.string().uuid(),
  status: challengeStatusEnum.optional(),
  priority: challengePriorityEnum.optional(),
  resolution_notes: z.string().trim().max(4000).optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),
  reconcile_as_paid: z.boolean().optional().default(false),
});

const updateFinancePolicySchema = z.object({
  action: z.literal('update_finance_policy'),
  org_tin: z.string().trim().max(80).optional().nullable(),
  tax_config: z.record(z.string(), z.unknown()).optional(),
  refund_policy_config: z.record(z.string(), z.unknown()).optional(),
  fx_usd_rate: z.number().positive('FX USD rate must be positive.').max(10000).optional(),
});

const financeRequestSchema = z.discriminatedUnion('action', [
  publicPolicySchema,
  lookupChallengeStatusSchema,
  dashboardSchema,
  recordInstallmentSchema,
  issueCreditNoteSchema,
  createChallengeStaffSchema,
  updateChallengeSchema,
  updateFinancePolicySchema,
]);

const TERMINAL_CHALLENGE_STATUSES = new Set<PaymentChallengeStatus>([
  'reconciled_paid',
  'refunded',
  'rejected',
  'closed',
]);

async function handlePublicPolicy(res: VercelResponse): Promise<void> {
  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from('site_settings')
    .select('org_tin, tax_config, refund_policy_config, fx_usd_rate, company_profile_pdf_url')
    .eq('singleton_key', 'default')
    .maybeSingle();

  if (error) {
    sendJson(res, 500, { ok: false, error: 'Unable to load public finance policy.' });
    return;
  }

  const fxRaw = Number(data?.fx_usd_rate);
  const fxUsdRate = Number.isFinite(fxRaw) && fxRaw > 0 ? fxRaw : DEFAULT_FX_USD_RATE;

  sendJson(
    res,
    200,
    {
      ok: true,
      refund_policy: parseRefundPolicyConfig(data?.refund_policy_config),
      tax_config: parseTaxConfig(data?.tax_config),
      org_tin: data?.org_tin?.trim() || null,
      fx_usd_rate: fxUsdRate,
      company_profile_pdf_url: data?.company_profile_pdf_url?.trim() || null,
    },
    'public, max-age=120, stale-while-revalidate=300'
  );
}

async function handleLookupChallengeStatus(
  req: VercelRequest,
  payload: z.infer<typeof lookupChallengeStatusSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`finance_challenge_lookup:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many case lookup attempts. Please wait a minute and try again.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  const supabase = getAdminSupabase();
  const normalizedCase = payload.case_number.trim().toUpperCase();
  const normalizedEmail = payload.email.trim().toLowerCase();

  const { data: challenge, error } = await supabase
    .from('payment_challenges')
    .select(
      'id, case_number, challenge_type, status, priority, amount_claimed, currency, resolution_notes, resolved_at, created_at, updated_at, reporter_email, credit_note_id, registration_code'
    )
    .eq('case_number', normalizedCase)
    .maybeSingle();

  if (
    error ||
    !challenge ||
    challenge.reporter_email.trim().toLowerCase() !== normalizedEmail
  ) {
    sendJson(res, 404, {
      ok: false,
      error: 'No payment challenge case matched that case number and email address.',
    });
    return;
  }

  let creditNoteNumber: string | null = null;
  if (challenge.credit_note_id) {
    const { data: cn } = await supabase
      .from('credit_notes')
      .select('credit_note_number')
      .eq('id', challenge.credit_note_id)
      .maybeSingle();
    creditNoteNumber = cn?.credit_note_number ?? null;
  }

  sendJson(res, 200, {
    ok: true,
    challenge: {
      case_number: challenge.case_number,
      status: challenge.status,
      challenge_type: challenge.challenge_type,
      priority: challenge.priority,
      amount_claimed: Number(challenge.amount_claimed) || 0,
      currency: challenge.currency,
      registration_code: challenge.registration_code,
      resolution_notes: challenge.resolution_notes,
      resolved_at: challenge.resolved_at,
      created_at: challenge.created_at,
      updated_at: challenge.updated_at,
      credit_note_number: creditNoteNumber,
    },
  });
}

async function handleDashboard(
  req: VercelRequest,
  payload: z.infer<typeof dashboardSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.view', 'finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const fromIso =
    payload.from && !Number.isNaN(Date.parse(payload.from))
      ? new Date(payload.from).toISOString()
      : null;
  const toIso =
    payload.to && !Number.isNaN(Date.parse(payload.to))
      ? new Date(
          payload.to.length === 10 ? `${payload.to}T23:59:59.999Z` : payload.to
        ).toISOString()
      : null;

  let invQuery = untyped
    .from('invoices')
    .select(
      '*, events(id, slug, title, start_date), event_registrations(id, registration_code, payment_status, participant_count)'
    )
    .order('issued_at', { ascending: false })
    .limit(500);
  if (fromIso) invQuery = invQuery.gte('issued_at', fromIso);
  if (toIso) invQuery = invQuery.lte('issued_at', toIso);

  let payQuery = supabase
    .from('invoice_payments')
    .select('*')
    .order('received_at', { ascending: false })
    .limit(500);
  if (fromIso) payQuery = payQuery.gte('received_at', fromIso);
  if (toIso) payQuery = payQuery.lte('received_at', toIso);

  let cnQuery = supabase
    .from('credit_notes')
    .select('*')
    .order('issued_at', { ascending: false })
    .limit(500);
  if (fromIso) cnQuery = cnQuery.gte('issued_at', fromIso);
  if (toIso) cnQuery = cnQuery.lte('issued_at', toIso);

  let chalQuery = untyped
    .from('payment_challenges')
    .select(
      '*, events(id, title, slug, start_date), invoices(id, invoice_number, total_amount, amount_paid, currency, status)'
    )
    .order('created_at', { ascending: false })
    .limit(500);
  if (fromIso) chalQuery = chalQuery.gte('created_at', fromIso);
  if (toIso) chalQuery = chalQuery.lte('created_at', toIso);

  const [invRes, payRes, cnRes, chalRes, whRes, settingsRes] = await Promise.all([
    invQuery,
    payQuery,
    cnQuery,
    chalQuery,
    supabase
      .from('payment_webhook_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('site_settings')
      .select('org_tin, tax_config, refund_policy_config, fx_usd_rate')
      .eq('singleton_key', 'default')
      .maybeSingle(),
  ]);

  if (invRes.error) {
    sendJson(res, 500, { ok: false, error: invRes.error.message });
    return;
  }

  const invoices = (invRes.data ?? []).map((row) => {
    const rec = row as Record<string, unknown>;
    return {
      ...normalizeInvoiceRecord(rec),
      event: Array.isArray(rec.events) ? rec.events[0] ?? null : rec.events ?? null,
      registration: Array.isArray(rec.event_registrations)
        ? rec.event_registrations[0] ?? null
        : rec.event_registrations ?? null,
    };
  });

  const payments = (payRes.data ?? []).map((p) => ({
    ...p,
    amount: Number(p.amount) || 0,
  }));

  const creditNotes = (cnRes.data ?? []).map((cn) => ({
    ...cn,
    amount: Number(cn.amount) || 0,
  }));

  const challenges = (chalRes.data ?? []).map((row) => {
    const rec = row as Record<string, unknown>;
    return {
      ...rec,
      status: String(rec.status ?? 'open') as PaymentChallengeStatus,
      amount_claimed: Number(rec.amount_claimed) || 0,
      event: Array.isArray(rec.events) ? rec.events[0] ?? null : rec.events ?? null,
      invoice: Array.isArray(rec.invoices) ? rec.invoices[0] ?? null : rec.invoices ?? null,
    };
  });

  let totalBilled = 0;
  let totalCollected = 0;
  let countPaid = 0;
  let countPartiallyPaid = 0;
  let countOverdue = 0;

  for (const inv of invoices) {
    if (inv.status === 'void' || inv.status === 'draft') continue;
    totalBilled += inv.total_amount;
    totalCollected += inv.amount_paid;
    if (inv.status === 'paid') countPaid += 1;
    else if (inv.status === 'partially_paid') countPartiallyPaid += 1;
    else if (inv.status === 'overdue') countOverdue += 1;
  }

  const totalRefunded = creditNotes
    .filter((cn) => cn.status === 'issued' || cn.status === 'refunded')
    .reduce((acc, cn) => acc + cn.amount, 0);

  const countOpenChallenges = challenges.filter(
    (c) => !TERMINAL_CHALLENGE_STATUSES.has(String(c.status) as PaymentChallengeStatus)
  ).length;

  const fxRaw = Number(settingsRes.data?.fx_usd_rate);
  const fxUsdRate = Number.isFinite(fxRaw) && fxRaw > 0 ? fxRaw : DEFAULT_FX_USD_RATE;

  sendJson(res, 200, {
    ok: true,
    summary: {
      total_billed: round2(totalBilled),
      total_collected: round2(totalCollected),
      total_outstanding: round2(Math.max(0, totalBilled - totalCollected)),
      total_refunded: round2(totalRefunded),
      count_invoices: invoices.length,
      count_paid: countPaid,
      count_partially_paid: countPartiallyPaid,
      count_overdue: countOverdue,
      count_open_challenges: countOpenChallenges,
      count_credit_notes: creditNotes.length,
    },
    invoices,
    payments,
    credit_notes: creditNotes,
    challenges,
    webhook_events: whRes.data ?? [],
    tax_config: parseTaxConfig(settingsRes.data?.tax_config),
    org_tin: settingsRes.data?.org_tin?.trim() || null,
    refund_policy_config: parseRefundPolicyConfig(settingsRes.data?.refund_policy_config),
    fx_usd_rate: fxUsdRate,
  });
}

async function handleRecordInstallment(
  req: VercelRequest,
  payload: z.infer<typeof recordInstallmentSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const { data: invRaw, error: invErr } = await untyped
    .from('invoices')
    .select('*')
    .eq('id', payload.invoice_id)
    .maybeSingle();

  if (invErr || !invRaw) {
    sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
    return;
  }

  const invoice = normalizeInvoiceRecord(invRaw as Record<string, unknown>);
  if (invoice.status === 'void') {
    sendJson(res, 400, { ok: false, error: 'Cannot record an installment on a void invoice.' });
    return;
  }

  const { data: priorPayments } = await supabase
    .from('invoice_payments')
    .select('amount')
    .eq('invoice_id', invoice.id);

  const priorCount = (priorPayments ?? []).length;
  const priorSum = (priorPayments ?? []).reduce((acc, row) => acc + (Number(row.amount) || 0), 0);
  const receivedAt =
    payload.received_at && !Number.isNaN(Date.parse(payload.received_at))
      ? new Date(payload.received_at).toISOString()
      : new Date().toISOString();

  const { data: insertedPayment, error: payErr } = await supabase
    .from('invoice_payments')
    .insert({
      invoice_id: invoice.id,
      registration_id: invoice.registration_id,
      amount: round2(payload.amount),
      currency: invoice.currency,
      payment_method: payload.payment_method,
      reference: payload.reference?.trim() || null,
      received_at: receivedAt,
      recorded_by: auth.user.id,
      notes: payload.notes?.trim() || null,
    })
    .select('*')
    .single();

  if (payErr || !insertedPayment) {
    sendJson(res, 500, { ok: false, error: payErr?.message || 'Unable to record installment.' });
    return;
  }

  // Recompute cumulative amount_paid preserving any legacy pre-ledger paid balance
  const basePaid = priorCount > 0 ? priorSum : invoice.amount_paid;
  const cumulativePaid = round2(basePaid + payload.amount);
  const isFullyPaid = cumulativePaid + 0.01 >= invoice.total_amount;
  const nextStatus = isFullyPaid ? 'paid' : 'partially_paid';
  const nowIso = new Date().toISOString();

  const { data: updatedInvRaw, error: updErr } = await untyped
    .from('invoices')
    .update({
      amount_paid: cumulativePaid,
      status: nextStatus,
      paid_at: isFullyPaid ? invoice.paid_at || nowIso : invoice.paid_at,
      payment_method: payload.payment_method,
      ...(payload.reference?.trim() ? { payment_reference: payload.reference.trim() } : {}),
    })
    .eq('id', invoice.id)
    .select('*')
    .single();

  if (updErr || !updatedInvRaw) {
    sendJson(res, 500, { ok: false, error: updErr?.message || 'Unable to update invoice totals.' });
    return;
  }

  const updatedInvoice = normalizeInvoiceRecord(updatedInvRaw as Record<string, unknown>);
  let confirmation: { attempted: boolean; emailSent: boolean; smsSent: boolean; detail: string } | null =
    null;

  if (invoice.registration_id) {
    if (isFullyPaid) {
      await supabase
        .from('event_registrations')
        .update({
          payment_status: 'paid',
          status: 'confirmed',
          payment_provider: payload.payment_method,
          ...(payload.reference?.trim() ? { payment_reference: payload.reference.trim() } : {}),
        })
        .eq('id', invoice.registration_id);

      confirmation = await dispatchVerifiedPaymentConfirmation(invoice.registration_id);
    } else {
      await supabase
        .from('event_registrations')
        .update({
          payment_status: 'partially_paid',
          payment_provider: payload.payment_method,
        })
        .eq('id', invoice.registration_id)
        .neq('payment_status', 'paid');
    }
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'finance.installment_recorded',
    entityType: 'invoices',
    entityId: invoice.id,
    summary: `Recorded ${invoice.currency} ${round2(payload.amount).toFixed(2)} installment (${payload.payment_method}) on ${invoice.invoice_number} -> ${nextStatus}`,
    metadata: {
      invoice_number: invoice.invoice_number,
      payment_id: insertedPayment.id,
      amount: round2(payload.amount),
      cumulative_paid: cumulativePaid,
      total_amount: invoice.total_amount,
      next_status: nextStatus,
      reference: payload.reference ?? null,
    },
  });

  sendJson(res, 201, {
    ok: true,
    payment: { ...insertedPayment, amount: Number(insertedPayment.amount) || 0 },
    invoice: updatedInvoice,
    confirmation,
  });
}

async function handleIssueCreditNote(
  req: VercelRequest,
  payload: z.infer<typeof issueCreditNoteSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const { data: invRaw, error: invErr } = await untyped
    .from('invoices')
    .select('*')
    .eq('id', payload.invoice_id)
    .maybeSingle();

  if (invErr || !invRaw) {
    sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
    return;
  }

  const invoice = normalizeInvoiceRecord(invRaw as Record<string, unknown>);
  const refundAmount = round2(payload.amount);

  if (refundAmount > Math.max(invoice.total_amount, invoice.amount_paid) + 0.01) {
    sendJson(res, 400, {
      ok: false,
      error: `Credit note amount (${invoice.currency} ${refundAmount.toFixed(2)}) exceeds the invoice total (${invoice.currency} ${invoice.total_amount.toFixed(2)}).`,
    });
    return;
  }

  let gatewayRefund: {
    attempted: boolean;
    succeeded: boolean;
    gateway_refund_ref: string | null;
    message: string;
  } = {
    attempted: false,
    succeeded: false,
    gateway_refund_ref: null,
    message: 'Manual / offline refund settlement selected.',
  };

  if (payload.trigger_paystack_refund) {
    const [{ data: paystackProvider }, { data: paystackTx }] = await Promise.all([
      supabase
        .from('payment_providers')
        .select('secret_config')
        .eq('provider_key', 'paystack')
        .maybeSingle(),
      invoice.registration_id
        ? supabase
            .from('payment_transactions')
            .select('external_reference, status')
            .eq('registration_id', invoice.registration_id)
            .eq('provider_key', 'paystack')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const sec = asStringRecord(paystackProvider?.secret_config);
    const paystackSecret = (sec.secret_key || process.env.PAYSTACK_SECRET_KEY || '').trim();
    const txRef =
      paystackTx?.external_reference ||
      (invoice.payment_method === 'paystack' ? invoice.payment_reference : null);

    if (!paystackSecret) {
      gatewayRefund = {
        attempted: false,
        succeeded: false,
        gateway_refund_ref: null,
        message: 'Paystack secret key is not configured; recorded credit note for manual settlement.',
      };
    } else if (!txRef) {
      gatewayRefund = {
        attempted: false,
        succeeded: false,
        gateway_refund_ref: null,
        message: 'No Paystack transaction reference linked to this invoice; recorded manual refund.',
      };
    } else {
      gatewayRefund.attempted = true;
      try {
        const resp = await fetch('https://api.paystack.co/refund', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            transaction: txRef,
            amount: Math.round(refundAmount * 100),
            currency: invoice.currency,
            merchant_note: payload.reason.slice(0, 250),
          }),
        });
        const body = (await resp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { id?: number | string; transaction?: { reference?: string }; status?: string };
        };
        if (resp.ok && body.status) {
          gatewayRefund = {
            attempted: true,
            succeeded: true,
            gateway_refund_ref: body.data?.id ? `PSK-REF-${body.data.id}` : txRef,
            message: body.message || 'Paystack refund initiated successfully.',
          };
        } else {
          gatewayRefund = {
            attempted: true,
            succeeded: false,
            gateway_refund_ref: null,
            message:
              body.message ||
              `Paystack refund API returned HTTP ${resp.status}; credit note issued for manual follow-up.`,
          };
        }
      } catch (err) {
        gatewayRefund = {
          attempted: true,
          succeeded: false,
          gateway_refund_ref: null,
          message:
            err instanceof Error
              ? `Paystack refund network error (${err.message}); credit note issued for manual follow-up.`
              : 'Paystack refund could not be reached; credit note issued for manual follow-up.',
        };
      }
    }
  }

  const nowIso = new Date().toISOString();
  const cnStatus =
    gatewayRefund.succeeded || !payload.trigger_paystack_refund ? 'refunded' : 'issued';

  const { data: creditNote, error: cnErr } = await supabase
    .from('credit_notes')
    .insert({
      invoice_id: invoice.id,
      registration_id: invoice.registration_id,
      amount: refundAmount,
      currency: invoice.currency,
      reason: payload.reason,
      policy_tier: payload.policy_tier,
      refund_method: payload.refund_method,
      gateway_refund_ref: gatewayRefund.gateway_refund_ref,
      status: cnStatus,
      issued_by: auth.user.id,
      issued_at: nowIso,
      refunded_at: cnStatus === 'refunded' ? nowIso : null,
      notes: payload.notes?.trim() || gatewayRefund.message,
    })
    .select('*')
    .single();

  if (cnErr || !creditNote) {
    sendJson(res, 500, { ok: false, error: cnErr?.message || 'Unable to issue credit note.' });
    return;
  }

  // Sum all non-void credit notes on this invoice to determine full vs partial refund
  const { data: allCns } = await supabase
    .from('credit_notes')
    .select('amount, status')
    .eq('invoice_id', invoice.id)
    .neq('status', 'void');

  const totalCredited = round2(
    (allCns ?? []).reduce((acc, row) => acc + (Number(row.amount) || 0), 0)
  );
  const isFullRefund = totalCredited + 0.01 >= invoice.total_amount;
  const remainingPaid = round2(Math.max(0, invoice.amount_paid - refundAmount));
  const refundNoteLine = `[Credit Note ${creditNote.credit_note_number}: -${invoice.currency} ${refundAmount.toFixed(2)} (${payload.policy_tier}) on ${nowIso.slice(0, 10)}]`;
  const nextNotes = [invoice.notes, refundNoteLine].filter(Boolean).join('\n');

  const { data: updatedInvRaw } = await untyped
    .from('invoices')
    .update({
      amount_paid: remainingPaid,
      status: isFullRefund ? 'void' : invoice.status,
      notes: nextNotes,
    })
    .eq('id', invoice.id)
    .select('*')
    .single();

  if (isFullRefund && invoice.registration_id) {
    await supabase
      .from('event_registrations')
      .update({ payment_status: 'refunded' })
      .eq('id', invoice.registration_id);
  }

  if (payload.challenge_id) {
    await supabase
      .from('payment_challenges')
      .update({
        status: 'refunded',
        credit_note_id: creditNote.id,
        resolved_at: nowIso,
        resolution_notes:
          payload.notes?.trim() ||
          `Resolved via Credit Note ${creditNote.credit_note_number} (${invoice.currency} ${refundAmount.toFixed(2)}). ${gatewayRefund.message}`,
      })
      .eq('id', payload.challenge_id);
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'finance.credit_note_issued',
    entityType: 'credit_notes',
    entityId: creditNote.id,
    summary: `Issued Credit Note ${creditNote.credit_note_number} (${invoice.currency} ${refundAmount.toFixed(2)}) against ${invoice.invoice_number}`,
    metadata: {
      credit_note_number: creditNote.credit_note_number,
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      policy_tier: payload.policy_tier,
      refund_method: payload.refund_method,
      challenge_id: payload.challenge_id ?? null,
      gateway_refund: gatewayRefund,
      is_full_refund: isFullRefund,
    },
  });

  sendJson(res, 201, {
    ok: true,
    credit_note: { ...creditNote, amount: Number(creditNote.amount) || 0 },
    invoice: updatedInvRaw
      ? normalizeInvoiceRecord(updatedInvRaw as Record<string, unknown>)
      : invoice,
    gateway_refund: gatewayRefund,
  });
}

async function handleCreateChallengeStaff(
  req: VercelRequest,
  payload: z.infer<typeof createChallengeStaffSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  let registrationId = payload.registration_id ?? null;
  let invoiceId = payload.invoice_id ?? null;
  let eventId = payload.event_id ?? null;

  if (!registrationId && payload.registration_code?.trim()) {
    const { data: reg } = await supabase
      .from('event_registrations')
      .select('id, event_id')
      .eq('registration_code', payload.registration_code.trim().toUpperCase())
      .maybeSingle();
    if (reg) {
      registrationId = reg.id;
      if (!eventId) eventId = reg.event_id;
    }
  }

  if (!invoiceId && registrationId) {
    const { data: inv } = await supabase
      .from('invoices')
      .select('id, event_id')
      .eq('registration_id', registrationId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (inv) {
      invoiceId = inv.id;
      if (!eventId) eventId = inv.event_id;
    }
  }

  const priority: PaymentChallengePriority =
    payload.priority ?? PAYMENT_CHALLENGE_TYPE_LABELS[payload.challenge_type].defaultPriority;

  const { data: inserted, error } = await supabase
    .from('payment_challenges')
    .insert({
      registration_id: registrationId,
      invoice_id: invoiceId,
      event_id: eventId,
      challenge_type: payload.challenge_type,
      reporter_name: payload.reporter_name,
      reporter_email: payload.reporter_email.toLowerCase(),
      reporter_phone: payload.reporter_phone?.trim() || null,
      registration_code: payload.registration_code?.trim().toUpperCase() || null,
      payment_provider: payload.payment_provider?.trim() || null,
      transaction_reference: payload.transaction_reference?.trim() || null,
      amount_claimed: round2(payload.amount_claimed),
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
      assigned_to: payload.assigned_to ?? auth.user.id,
    })
    .select('*')
    .single();

  if (error || !inserted) {
    sendJson(res, 500, { ok: false, error: error?.message || 'Unable to log payment challenge.' });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'finance.challenge_created_staff',
    entityType: 'payment_challenges',
    entityId: inserted.id,
    summary: `Staff logged payment challenge ${inserted.case_number} (${inserted.challenge_type}) for ${inserted.reporter_name}`,
    metadata: {
      case_number: inserted.case_number,
      challenge_type: inserted.challenge_type,
      amount_claimed: inserted.amount_claimed,
      currency: inserted.currency,
      priority: inserted.priority,
    },
  });

  sendJson(res, 201, {
    ok: true,
    case_number: inserted.case_number,
    challenge: { ...inserted, amount_claimed: Number(inserted.amount_claimed) || 0 },
  });
}

async function handleUpdateChallenge(
  req: VercelRequest,
  payload: z.infer<typeof updateChallengeSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const { data: existing, error: loadErr } = await supabase
    .from('payment_challenges')
    .select('*')
    .eq('id', payload.id)
    .maybeSingle();

  if (loadErr || !existing) {
    sendJson(res, 404, { ok: false, error: 'Payment challenge case not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextStatus: PaymentChallengeStatus = payload.reconcile_as_paid
    ? 'reconciled_paid'
    : payload.status ?? existing.status;

  let resolvedRegId = existing.registration_id;
  if (!resolvedRegId && existing.registration_code) {
    const { data: regMatch } = await supabase
      .from('event_registrations')
      .select('id')
      .eq('registration_code', existing.registration_code.trim().toUpperCase())
      .maybeSingle();
    if (regMatch) resolvedRegId = regMatch.id;
  }

  let reconciled: {
    registration_id: string | null;
    invoice_id: string | null;
    invoice_number: string | null;
    confirmation_dispatched: boolean;
  } | null = null;

  let linkedInvoiceId = existing.invoice_id;

  if (payload.reconcile_as_paid && resolvedRegId) {
    const payMethod = existing.payment_provider || 'bank_transfer';
    const payRef = existing.transaction_reference || existing.case_number;

    await supabase
      .from('event_registrations')
      .update({
        payment_status: 'paid',
        status: 'confirmed',
        payment_provider: payMethod,
        payment_reference: payRef,
      })
      .eq('id', resolvedRegId);

    const ensured = await ensureInvoiceForRegistration(resolvedRegId, {
      createdBy: auth.user.id,
    });
    linkedInvoiceId = ensured.invoice.id;

    // Ensure invoice is marked paid and has a matching reconciliation entry in invoice_payments
    const { data: priorPays } = await supabase
      .from('invoice_payments')
      .select('amount, reference')
      .eq('invoice_id', ensured.invoice.id);

    const priorSum = (priorPays ?? []).reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    const remainingToRecord = round2(
      Math.max(0, ensured.invoice.total_amount - priorSum)
    );
    const alreadyRecordedRef = (priorPays ?? []).some(
      (r) => r.reference && r.reference === payRef
    );

    if (remainingToRecord > 0 && !alreadyRecordedRef) {
      await supabase.from('invoice_payments').insert({
        invoice_id: ensured.invoice.id,
        registration_id: resolvedRegId,
        amount: remainingToRecord,
        currency: ensured.invoice.currency,
        payment_method: payMethod,
        reference: payRef,
        received_at: existing.deducted_at || nowIso,
        recorded_by: auth.user.id,
        notes: `Reconciled via Payment Challenge ${existing.case_number}`,
      });
    }

    await untyped
      .from('invoices')
      .update({
        status: 'paid',
        amount_paid: ensured.invoice.total_amount,
        paid_at: ensured.invoice.paid_at || nowIso,
        payment_method: payMethod,
        payment_reference: payRef,
      })
      .eq('id', ensured.invoice.id);

    const conf = await dispatchVerifiedPaymentConfirmation(resolvedRegId);

    reconciled = {
      registration_id: resolvedRegId,
      invoice_id: ensured.invoice.id,
      invoice_number: ensured.invoice.invoice_number,
      confirmation_dispatched: conf.emailSent,
    };
  }

  const patch: Database['public']['Tables']['payment_challenges']['Update'] = {
    status: nextStatus,
    ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
    ...(payload.assigned_to !== undefined ? { assigned_to: payload.assigned_to } : {}),
    ...(resolvedRegId ? { registration_id: resolvedRegId } : {}),
    ...(linkedInvoiceId ? { invoice_id: linkedInvoiceId } : {}),
  };

  if (payload.resolution_notes !== undefined) {
    patch.resolution_notes = payload.resolution_notes;
  } else if (payload.reconcile_as_paid && !existing.resolution_notes) {
    patch.resolution_notes = `Payment reconciled and registration confirmed by ${auth.user.full_name} on ${nowIso.slice(0, 10)}.`;
  }

  if (TERMINAL_CHALLENGE_STATUSES.has(nextStatus)) {
    patch.resolved_at = existing.resolved_at || nowIso;
  } else if (payload.status && !TERMINAL_CHALLENGE_STATUSES.has(payload.status)) {
    patch.resolved_at = null;
  }

  const { data: updated, error: updErr } = await supabase
    .from('payment_challenges')
    .update(patch)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updErr || !updated) {
    sendJson(res, 500, { ok: false, error: updErr?.message || 'Unable to update payment challenge.' });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: payload.reconcile_as_paid
      ? 'finance.challenge_reconciled_paid'
      : 'finance.challenge_updated',
    entityType: 'payment_challenges',
    entityId: updated.id,
    summary: `Updated challenge ${updated.case_number} (${existing.status} -> ${updated.status})${payload.reconcile_as_paid ? ' & reconciled registration as paid' : ''}`,
    metadata: {
      case_number: updated.case_number,
      previous_status: existing.status,
      next_status: updated.status,
      reconciled,
    },
  });

  sendJson(res, 200, {
    ok: true,
    challenge: { ...updated, amount_claimed: Number(updated.amount_claimed) || 0 },
    reconciled,
  });
}

async function handleUpdateFinancePolicy(
  req: VercelRequest,
  payload: z.infer<typeof updateFinancePolicySchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const patch: Database['public']['Tables']['site_settings']['Update'] = {};

  if (payload.org_tin !== undefined) {
    patch.org_tin = payload.org_tin?.trim() || null;
  }
  if (payload.tax_config !== undefined) {
    patch.tax_config = parseTaxConfig(payload.tax_config) as unknown as Json;
  }
  if (payload.refund_policy_config !== undefined) {
    patch.refund_policy_config = parseRefundPolicyConfig(
      payload.refund_policy_config
    ) as unknown as Json;
  }
  if (payload.fx_usd_rate !== undefined) {
    patch.fx_usd_rate = Number(payload.fx_usd_rate.toFixed(4));
  }

  if (Object.keys(patch).length === 0) {
    sendJson(res, 400, { ok: false, error: 'No finance policy fields provided to update.' });
    return;
  }

  const { data: updated, error } = await supabase
    .from('site_settings')
    .update(patch)
    .eq('singleton_key', 'default')
    .select('org_tin, tax_config, refund_policy_config, fx_usd_rate')
    .single();

  if (error || !updated) {
    sendJson(res, 500, {
      ok: false,
      error: error?.message || 'Unable to save finance policy settings.',
    });
    return;
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'finance.policy_updated',
    entityType: 'site_settings',
    entityId: 'default',
    summary: `Updated finance policy settings (${Object.keys(patch).join(', ')})`,
    metadata: { changed_fields: Object.keys(patch) },
  });

  sendJson(res, 200, {
    ok: true,
    org_tin: updated.org_tin?.trim() || null,
    tax_config: parseTaxConfig(updated.tax_config),
    refund_policy_config: parseRefundPolicyConfig(updated.refund_policy_config),
    fx_usd_rate: Number(updated.fx_usd_rate) || DEFAULT_FX_USD_RATE,
  });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'public_policy';
      if (action === 'public_policy') {
        await handlePublicPolicy(res);
        return;
      }
      if (action === 'dashboard') {
        await handleDashboard(
          req,
          {
            action: 'dashboard',
            from: getQueryParam(req, 'from') || undefined,
            to: getQueryParam(req, 'to') || undefined,
          },
          res
        );
        return;
      }
      sendJson(res, 400, { ok: false, error: `Unsupported GET action: ${action}` });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
      return;
    }

    const parsed = parseBody(req, financeRequestSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }

    switch (parsed.data.action) {
      case 'public_policy':
        await handlePublicPolicy(res);
        return;
      case 'lookup_challenge_status':
        await handleLookupChallengeStatus(req, parsed.data, res);
        return;
      case 'dashboard':
        await handleDashboard(req, parsed.data, res);
        return;
      case 'record_installment':
        await handleRecordInstallment(req, parsed.data, res);
        return;
      case 'issue_credit_note':
        await handleIssueCreditNote(req, parsed.data, res);
        return;
      case 'create_challenge_staff':
        await handleCreateChallengeStaff(req, parsed.data, res);
        return;
      case 'update_challenge':
        await handleUpdateChallenge(req, parsed.data, res);
        return;
      case 'update_finance_policy':
        await handleUpdateFinancePolicy(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Finance API error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

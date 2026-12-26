import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { verifyAlumniSessionToken } from './_lib/alumniAuth';
import {
  enrichReceiptForUi,
  ensureInvoiceForRegistration,
  ensureReceiptForRegistrationOrInvoice,
  issueManualOfficialReceipt,
  loadInvoiceFinancialRecords,
  loadInvoiceSiteSummary,
  normalizeInvoiceRecord,
  normalizeReceiptRecord,
  resolveRegistrationForCodeAndEmail,
  type EnrichedReceiptRecord,
  type InvoiceCreditNoteRecord,
  type InvoiceEventSummary,
  type InvoicePaymentRecord,
  type InvoiceRecord,
  type InvoiceSiteSummary,
  type PaymentReceiptRecord,
  type PaymentReceiptSource,
} from './_lib/invoiceHelpers';
import {
  generateOfficialInvoicePdf,
  generateOfficialReceiptPdf,
} from './_lib/pdfGenerator';
import {
  applyCors,
  checkRateLimit,
  escapeLikeExact,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAnyPermissionRequest,
} from './_lib/supabase';

const INVOICE_STATUS_VALUES = [
  'draft',
  'issued',
  'paid',
  'partially_paid',
  'overdue',
  'void',
] as const;

const RECEIPT_SOURCE_VALUES = [
  'gateway',
  'bank_transfer',
  'mobile_money',
  'manual_support',
  'cash',
  'cheque',
  'waived',
] as const;

const listInvoicesSchema = z.object({
  action: z.literal('list'),
  status: z.enum([...INVOICE_STATUS_VALUES, 'all']).optional(),
  event_id: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.number().int().min(1).max(500).default(1),
  page_size: z.number().int().min(1).max(100).default(25),
});

const getInvoiceSchema = z
  .object({
    action: z.literal('get'),
    invoice_id: z.string().uuid().optional(),
    invoice_number: z.string().trim().min(3).max(80).optional(),
    registration_id: z.string().uuid().optional(),
  })
  .refine((v) => Boolean(v.invoice_id || v.invoice_number || v.registration_id), {
    message: 'Provide invoice_id, invoice_number, or registration_id.',
  });

const createFromRegSchema = z.object({
  action: z.literal('create_from_registration'),
  registration_id: z.string().uuid(),
  due_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  bill_to_tin: z.string().trim().max(64).optional().nullable(),
  bill_to_address: z.string().trim().max(300).optional().nullable(),
});

const updateStatusSchema = z.object({
  action: z.literal('update_status'),
  invoice_id: z.string().uuid(),
  status: z.enum(INVOICE_STATUS_VALUES),
  amount_paid: z.number().min(0).max(100_000_000).optional(),
  payment_method: z.string().trim().max(64).optional().nullable(),
  payment_reference: z.string().trim().max(128).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const publicGetSchema = z
  .object({
    action: z.literal('public_get'),
    registration_code: z.string().trim().min(4).max(80).optional(),
    code: z.string().trim().min(4).max(80).optional(),
    email: z.string().trim().email().max(200),
  })
  .refine((v) => Boolean(v.registration_code || v.code), {
    message: 'Provide a registration, ticket, invoice, or receipt code.',
  });

const listReceiptsSchema = z.object({
  action: z.literal('list_receipts'),
  status: z.enum(['all', 'issued', 'void']).optional(),
  source: z.enum(['all', ...RECEIPT_SOURCE_VALUES]).optional(),
  event_id: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.number().int().min(1).max(500).default(1),
  page_size: z.number().int().min(1).max(100).default(25),
});

const getReceiptSchema = z
  .object({
    action: z.literal('get_receipt'),
    receipt_id: z.string().uuid().optional(),
    receipt_number: z.string().trim().min(4).max(80).optional(),
    invoice_id: z.string().uuid().optional(),
    registration_id: z.string().uuid().optional(),
  })
  .refine(
    (v) => Boolean(v.receipt_id || v.receipt_number || v.invoice_id || v.registration_id),
    {
      message: 'Provide receipt_id, receipt_number, invoice_id, or registration_id.',
    }
  );

const issueManualReceiptSchema = z
  .object({
    action: z.literal('issue_manual_receipt'),
    registration_id: z.string().uuid().optional().nullable(),
    invoice_id: z.string().uuid().optional().nullable(),
    event_id: z.string().uuid().optional().nullable(),
    payment_method: z.string().trim().min(2).max(64).optional(),
    receipt_source: z.enum(RECEIPT_SOURCE_VALUES).optional(),
    gateway_provider: z.string().trim().max(64).optional().nullable(),
    gateway_reference: z.string().trim().max(160).optional().nullable(),
    amount_paid: z.number().min(0).max(100_000_000).optional().nullable(),
    currency: z.string().trim().min(3).max(8).optional().nullable(),
    payment_date: z.string().trim().max(64).optional().nullable(),
    payer_name: z.string().trim().max(180).optional().nullable(),
    payer_email: z.string().trim().email().max(200).optional().nullable(),
    payer_phone: z.string().trim().max(48).optional().nullable(),
    payer_organization: z.string().trim().max(200).optional().nullable(),
    payer_tin: z.string().trim().max(64).optional().nullable(),
    support_reason: z.string().trim().max(1000).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    confirm_payment: z.boolean().optional().default(true),
    force_new: z.boolean().optional().default(false),
  })
  .refine(
    (v) =>
      Boolean(
        v.registration_id ||
          v.invoice_id ||
          (v.payer_name && v.payer_name.trim().length >= 2 && v.amount_paid !== undefined && v.amount_paid !== null)
      ),
    {
      message:
        'Provide registration_id, invoice_id, or both payer_name and amount_paid for a standalone receipt.',
    }
  );

const voidReceiptSchema = z.object({
  action: z.literal('void_receipt'),
  receipt_id: z.string().uuid(),
  void_reason: z.string().trim().min(4, 'Provide a clear reason for voiding this receipt.').max(1000),
});

const publicGetReceiptSchema = z
  .object({
    action: z.literal('public_get_receipt'),
    registration_code: z.string().trim().min(4).max(80).optional(),
    code: z.string().trim().min(4).max(80).optional(),
    email: z.string().trim().email().max(200),
  })
  .refine((v) => Boolean(v.registration_code || v.code), {
    message: 'Provide a registration, ticket, invoice, or receipt code.',
  });

const invoiceRequestSchema = z.discriminatedUnion('action', [
  listInvoicesSchema,
  getInvoiceSchema,
  createFromRegSchema,
  updateStatusSchema,
  publicGetSchema,
  listReceiptsSchema,
  getReceiptSchema,
  issueManualReceiptSchema,
  voidReceiptSchema,
  publicGetReceiptSchema,
]);

function enrichInvoiceForUi(
  invoice: InvoiceRecord,
  event: InvoiceEventSummary | null,
  registrationCode?: string | null,
  extras?: {
    payments?: InvoicePaymentRecord[];
    credit_notes?: InvoiceCreditNoteRecord[];
    site?: InvoiceSiteSummary;
  }
) {
  const eventDates =
    event?.start_date
      ? new Date(event.start_date).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Africa/Accra',
        })
      : null;
  return {
    ...invoice,
    registration_code: registrationCode ?? invoice.payment_reference ?? null,
    event_title: event?.title ?? null,
    event_dates: eventDates,
    event_location:
      event?.location_name ?? (event?.delivery_mode === 'virtual' ? 'Online' : null),
    ...(extras?.payments ? { payments: extras.payments } : {}),
    ...(extras?.credit_notes ? { credit_notes: extras.credit_notes } : {}),
    ...(extras?.site
      ? {
          org_tin: extras.site.org_tin,
          refund_policy_summary: extras.site.refund_policy.policy_summary,
          fx_usd_rate: extras.site.fx_usd_rate,
        }
      : {}),
  };
}

async function fetchEventSummary(eventId: string | null): Promise<InvoiceEventSummary | null> {
  if (!eventId) return null;
  const supabase = getAdminSupabase();
  const { data } = await supabase
    .from('events')
    .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
    .eq('id', eventId)
    .maybeSingle();
  return data ? (data as InvoiceEventSummary) : null;
}

async function resolveStaffDisplayName(userId: string, fallbackEmail: string): Promise<string> {
  try {
    const supabase = getAdminSupabase();
    const { data } = await supabase
      .from('user_profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle();
    if (data?.full_name && data.full_name.trim()) return data.full_name.trim();
  } catch {
    // Non-fatal fallback
  }
  return fallbackEmail;
}

async function batchEnrichReceipts(
  receipts: PaymentReceiptRecord[],
  options: { site?: InvoiceSiteSummary | null; publicSanitized?: boolean } = {}
): Promise<EnrichedReceiptRecord[]> {
  if (receipts.length === 0) return [];
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const invoiceIds = Array.from(
    new Set(receipts.map((r) => r.invoice_id).filter((v): v is string => Boolean(v)))
  );
  const regIds = Array.from(
    new Set(receipts.map((r) => r.registration_id).filter((v): v is string => Boolean(v)))
  );
  const eventIds = Array.from(
    new Set(receipts.map((r) => r.event_id).filter((v): v is string => Boolean(v)))
  );

  const [invRes, regRes, evRes] = await Promise.all([
    invoiceIds.length > 0
      ? untyped.from('invoices').select('id, invoice_number').in('id', invoiceIds)
      : Promise.resolve({ data: [] }),
    regIds.length > 0
      ? supabase
          .from('event_registrations')
          .select('id, registration_code')
          .in('id', regIds)
      : Promise.resolve({ data: [] }),
    eventIds.length > 0
      ? supabase
          .from('events')
          .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
          .in('id', eventIds)
      : Promise.resolve({ data: [] }),
  ]);

  const invMap = new Map<string, string>();
  for (const row of (invRes.data ?? []) as { id: string; invoice_number: string }[]) {
    invMap.set(row.id, row.invoice_number);
  }
  const regMap = new Map<string, string>();
  for (const row of regRes.data ?? []) {
    regMap.set(row.id, row.registration_code);
  }
  const evMap = new Map<string, InvoiceEventSummary>();
  for (const row of evRes.data ?? []) {
    evMap.set(row.id, row as InvoiceEventSummary);
  }

  return receipts.map((r) =>
    enrichReceiptForUi(r, {
      invoiceNumber: r.invoice_id ? invMap.get(r.invoice_id) ?? null : null,
      registrationCode: r.registration_id ? regMap.get(r.registration_id) ?? null : null,
      event: r.event_id ? evMap.get(r.event_id) ?? null : null,
      site: options.site ?? null,
      publicSanitized: options.publicSanitized,
    })
  );
}

async function handleList(
  req: VercelRequest,
  payload: z.infer<typeof listInvoicesSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.view',
    'finance.manage',
    'events.manage',
    'events.view',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const page = payload.page ?? 1;
  const pageSize = payload.page_size ?? 25;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = untyped
    .from('invoices')
    .select(
      '*, events(id, slug, title, start_date), event_registrations(id, registration_code, payment_status, participant_count)',
      { count: 'exact' }
    )
    .order('issued_at', { ascending: false })
    .range(from, to);

  if (payload.status && payload.status !== 'all') {
    query = query.eq('status', payload.status);
  }
  if (payload.event_id) {
    query = query.eq('event_id', payload.event_id);
  }
  if (payload.search && payload.search.trim()) {
    const safe = escapeLikeExact(payload.search.trim());
    query = query.or(
      `invoice_number.ilike.%${safe}%,bill_to_name.ilike.%${safe}%,bill_to_email.ilike.%${safe}%,bill_to_organization.ilike.%${safe}%,payment_reference.ilike.%${safe}%`
    );
  }

  const [{ data, count, error }, { data: summaryRows }] = await Promise.all([
    query,
    untyped
      .from('invoices')
      .select('status, total_amount, amount_paid')
      .limit(2000),
  ]);

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  const items = (data ?? []).map((row) => {
    const rec = row as Record<string, unknown>;
    return {
      ...normalizeInvoiceRecord(rec),
      event: Array.isArray(rec.events) ? rec.events[0] ?? null : rec.events ?? null,
      registration: Array.isArray(rec.event_registrations)
        ? rec.event_registrations[0] ?? null
        : rec.event_registrations ?? null,
    };
  });

  let totalBilled = 0;
  let totalCollected = 0;
  let countPaid = 0;
  let countIssued = 0;
  let countOverdue = 0;

  for (const r of (summaryRows ?? []) as {
    status: string;
    total_amount: number | string;
    amount_paid: number | string;
  }[]) {
    if (r.status === 'void' || r.status === 'draft') continue;
    totalBilled += Number(r.total_amount) || 0;
    totalCollected += Number(r.amount_paid) || 0;
    if (r.status === 'paid') countPaid += 1;
    else if (r.status === 'overdue') countOverdue += 1;
    else countIssued += 1;
  }

  sendJson(res, 200, {
    ok: true,
    items,
    total: count ?? items.length,
    page,
    page_size: pageSize,
    summary: {
      total_billed: Number(totalBilled.toFixed(2)),
      total_collected: Number(totalCollected.toFixed(2)),
      total_outstanding: Number(Math.max(0, totalBilled - totalCollected).toFixed(2)),
      count_paid: countPaid,
      count_issued: countIssued,
      count_overdue: countOverdue,
    },
  });
}

async function handleGet(
  req: VercelRequest,
  payload: z.infer<typeof getInvoiceSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.view',
    'finance.manage',
    'events.manage',
    'events.view',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  let invoice: InvoiceRecord | null = null;
  let event: InvoiceEventSummary | null = null;

  if (payload.registration_id && !payload.invoice_id && !payload.invoice_number) {
    try {
      const ensured = await ensureInvoiceForRegistration(payload.registration_id, {
        createdBy: auth.user.id,
      });
      invoice = ensured.invoice;
      event = ensured.event;
    } catch (err) {
      sendJson(res, 404, {
        ok: false,
        error: err instanceof Error ? err.message : 'Registration not found.',
      });
      return;
    }
  } else {
    let q = untyped.from('invoices').select('*').limit(1);
    if (payload.invoice_id) q = q.eq('id', payload.invoice_id);
    else if (payload.invoice_number) q = q.eq('invoice_number', payload.invoice_number);
    else if (payload.registration_id) q = q.eq('registration_id', payload.registration_id);

    const { data, error } = await q.maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
      return;
    }
    invoice = normalizeInvoiceRecord(data as Record<string, unknown>);
    event = await fetchEventSummary(invoice.event_id);
  }

  const supabase = getAdminSupabase();
  let registrationCode: string | null = null;
  let registrationPaymentStatus: string | null = null;
  if (invoice.registration_id) {
    const { data: regMeta } = await supabase
      .from('event_registrations')
      .select('registration_code, payment_status')
      .eq('id', invoice.registration_id)
      .maybeSingle();
    if (regMeta) {
      registrationCode = regMeta.registration_code;
      registrationPaymentStatus = regMeta.payment_status;
    }
  }

  const [site, financial, ensuredReceipt] = await Promise.all([
    loadInvoiceSiteSummary(),
    loadInvoiceFinancialRecords(invoice.id),
    invoice.status === 'paid' ||
    registrationPaymentStatus === 'paid' ||
    registrationPaymentStatus === 'waived'
      ? ensureReceiptForRegistrationOrInvoice({
          invoiceId: invoice.id,
          registrationId: invoice.registration_id,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const enrichedReceipt = ensuredReceipt
    ? enrichReceiptForUi(ensuredReceipt.receipt, {
        invoiceNumber: invoice.invoice_number,
        registrationCode: registrationCode ?? ensuredReceipt.registrationCode,
        event,
        site,
      })
    : null;

  sendJson(res, 200, {
    ok: true,
    invoice: enrichInvoiceForUi(invoice, event, registrationCode, {
      payments: financial.payments,
      credit_notes: financial.credit_notes,
      site,
    }),
    receipt: enrichedReceipt,
    payments: financial.payments,
    credit_notes: financial.credit_notes,
    org_tin: site.org_tin,
    refund_policy: site.refund_policy,
    fx_usd_rate: site.fx_usd_rate,
    settlement_accounts_config: site.settlement_accounts_config,
    event,
    site,
  });
}

async function handleCreateFromRegistration(
  req: VercelRequest,
  payload: z.infer<typeof createFromRegSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.manage',
    'events.manage',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  try {
    const ensured = await ensureInvoiceForRegistration(payload.registration_id, {
      createdBy: auth.user.id,
      dueDate: payload.due_date ?? undefined,
      notes: payload.notes ?? undefined,
      billToTin: payload.bill_to_tin ?? undefined,
      billToAddress: payload.bill_to_address ?? undefined,
    });

    await logAuditEvent({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      action: ensured.created ? 'invoice.created' : 'invoice.synced',
      entityType: 'invoices',
      entityId: ensured.invoice.id,
      summary: `${ensured.created ? 'Generated' : 'Retrieved'} invoice ${ensured.invoice.invoice_number} for registration`,
      metadata: {
        invoice_number: ensured.invoice.invoice_number,
        registration_id: payload.registration_id,
        total_amount: ensured.invoice.total_amount,
        currency: ensured.invoice.currency,
      },
    });

    const [site, financial] = await Promise.all([
      loadInvoiceSiteSummary(),
      loadInvoiceFinancialRecords(ensured.invoice.id),
    ]);
    sendJson(res, ensured.created ? 201 : 200, {
      ok: true,
      created: ensured.created,
      invoice: enrichInvoiceForUi(ensured.invoice, ensured.event, undefined, {
        payments: financial.payments,
        credit_notes: financial.credit_notes,
        site,
      }),
      payments: financial.payments,
      credit_notes: financial.credit_notes,
      org_tin: site.org_tin,
      refund_policy: site.refund_policy,
      fx_usd_rate: site.fx_usd_rate,
      settlement_accounts_config: site.settlement_accounts_config,
      event: ensured.event,
      site,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to generate invoice.';
    sendJson(res, msg === 'Registration not found.' ? 404 : 500, { ok: false, error: msg });
  }
}

async function handleUpdateStatus(
  req: VercelRequest,
  payload: z.infer<typeof updateStatusSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.manage',
    'events.manage',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const { data: existingRaw, error: loadErr } = await untyped
    .from('invoices')
    .select('*')
    .eq('id', payload.invoice_id)
    .maybeSingle();

  if (loadErr || !existingRaw) {
    sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
    return;
  }

  const existing = normalizeInvoiceRecord(existingRaw as Record<string, unknown>);
  const nowIso = new Date().toISOString();

  let nextAmountPaid = existing.amount_paid;
  if (payload.amount_paid !== undefined) {
    nextAmountPaid = payload.amount_paid;
  } else if (payload.status === 'paid') {
    nextAmountPaid = existing.total_amount;
  } else if (payload.status === 'draft' || payload.status === 'void') {
    nextAmountPaid = 0;
  }

  const patch: Record<string, unknown> = {
    status: payload.status,
    amount_paid: nextAmountPaid,
    paid_at: payload.status === 'paid' ? existing.paid_at || nowIso : payload.status === 'partially_paid' ? existing.paid_at : null,
  };
  if (payload.payment_method !== undefined) patch.payment_method = payload.payment_method;
  if (payload.payment_reference !== undefined) patch.payment_reference = payload.payment_reference;
  if (payload.notes !== undefined) patch.notes = payload.notes;

  const { data: updatedRaw, error: updErr } = await untyped
    .from('invoices')
    .update(patch)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updErr || !updatedRaw) {
    sendJson(res, 500, { ok: false, error: updErr?.message || 'Unable to update invoice status.' });
    return;
  }

  const updated = normalizeInvoiceRecord(updatedRaw as Record<string, unknown>);

  // Sync linked registration payment state cleanly when invoice is marked paid or void
  if (updated.registration_id) {
    if (updated.status === 'paid') {
      await supabase
        .from('event_registrations')
        .update({
          payment_status: 'paid',
          status: 'confirmed',
          ...(updated.payment_method ? { payment_provider: updated.payment_method } : {}),
        })
        .eq('id', updated.registration_id);
    } else if (updated.status === 'void') {
      await supabase
        .from('event_registrations')
        .update({ payment_status: 'refunded' })
        .eq('id', updated.registration_id)
        .eq('payment_status', 'paid');
    }
  }

  let issuedReceipt: PaymentReceiptRecord | null = null;
  if (updated.status === 'paid') {
    try {
      const staffName = await resolveStaffDisplayName(auth.user.id, auth.user.email);
      const ensured = await ensureReceiptForRegistrationOrInvoice({
        invoiceId: updated.id,
        registrationId: updated.registration_id,
        paymentMethod: updated.payment_method,
        gatewayReference: updated.payment_reference,
        paymentDate: updated.paid_at,
        amountPaid: updated.amount_paid,
        issuedBy: auth.user.id,
        issuedByName: staffName,
      });
      if (ensured) issuedReceipt = ensured.receipt;
    } catch {
      // Non-fatal: invoice status update already committed
    }
  }

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'invoice.status_updated',
    entityType: 'invoices',
    entityId: updated.id,
    summary: `Updated invoice ${updated.invoice_number} status from ${existing.status} to ${updated.status}`,
    metadata: {
      invoice_number: updated.invoice_number,
      previous_status: existing.status,
      next_status: updated.status,
      amount_paid: updated.amount_paid,
      payment_reference: updated.payment_reference,
      ...(issuedReceipt ? { receipt_number: issuedReceipt.receipt_number } : {}),
    },
  });

  sendJson(res, 200, { ok: true, invoice: updated, receipt: issuedReceipt });
}

async function handlePublicGet(
  req: VercelRequest,
  payload: z.infer<typeof publicGetSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`invoices_public:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many invoice lookup requests. Please try again shortly.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  const lookupCode = (payload.code || payload.registration_code || '').trim();
  const resolved = await resolveRegistrationForCodeAndEmail(lookupCode, payload.email);
  if (!resolved) {
    sendJson(res, 404, {
      ok: false,
      error: 'No matching invoice was found for that reference code and email address.',
    });
    return;
  }

  const reg = resolved.registration;

  try {
    const ensured = await ensureInvoiceForRegistration(reg.id);
    const isSettled =
      reg.payment_status === 'paid' ||
      reg.payment_status === 'waived' ||
      ensured.invoice.status === 'paid';
    const [site, financial, ensuredReceipt] = await Promise.all([
      loadInvoiceSiteSummary(),
      loadInvoiceFinancialRecords(ensured.invoice.id, { publicSanitized: true }),
      isSettled
        ? ensureReceiptForRegistrationOrInvoice({
            registrationId: reg.id,
            invoiceId: ensured.invoice.id,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    // Return clean, non-sensitive invoice object (omit internal staff created_by)
    const { created_by: _omitted, ...publicInvoice } = enrichInvoiceForUi(
      ensured.invoice,
      ensured.event,
      reg.registration_code,
      {
        payments: financial.payments,
        credit_notes: financial.credit_notes,
        site,
      }
    );

    const publicReceipt = ensuredReceipt
      ? enrichReceiptForUi(ensuredReceipt.receipt, {
          invoiceNumber: ensured.invoice.invoice_number,
          registrationCode: reg.registration_code,
          event: ensured.event,
          site,
          publicSanitized: true,
        })
      : null;

    sendJson(res, 200, {
      ok: true,
      registration_code: reg.registration_code,
      matched_by: resolved.matched_by,
      invoice: publicInvoice,
      receipt: publicReceipt,
      payments: financial.payments,
      credit_notes: financial.credit_notes,
      org_tin: site.org_tin,
      refund_policy: site.refund_policy,
      fx_usd_rate: site.fx_usd_rate,
      settlement_accounts_config: site.settlement_accounts_config,
      event: ensured.event,
      site,
    });
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to load invoice.',
    });
  }
}

async function handleDownloadPdf(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const idParam = getQueryParam(req, 'id') || getQueryParam(req, 'invoice_id');
  const invoiceNumberParam = getQueryParam(req, 'invoice_number');
  const registrationIdParam = getQueryParam(req, 'registration_id');
  const registrationCodeParam =
    getQueryParam(req, 'registration_code') || getQueryParam(req, 'code');
  const emailParam = getQueryParam(req, 'email');
  const alumniTokenParam =
    getQueryParam(req, 'alumni_token') ||
    (typeof req.headers['x-alumni-token'] === 'string' ? req.headers['x-alumni-token'].trim() : '');
  const inlineMode = getQueryParam(req, 'inline') === '1' || getQueryParam(req, 'inline') === 'true';

  if (!idParam && !invoiceNumberParam && !registrationIdParam && !registrationCodeParam) {
    sendJson(res, 400, {
      ok: false,
      error: 'Provide id, invoice_number, registration_id, or registration_code to download PDF.',
    });
    return;
  }

  let authorized = false;
  let authorizedAdminId: string | null = null;
  let authorizedAlumniEmail: string | null = null;

  // 1. Admin JWT authorization
  if (req.headers.authorization && req.headers.authorization.toLowerCase().startsWith('bearer ')) {
    const auth = await verifyAnyPermissionRequest(req, [
      'finance.view',
      'finance.manage',
      'events.manage',
      'events.view',
      'settings.manage',
    ]);
    if (auth.ok) {
      authorized = true;
      authorizedAdminId = auth.user.id;
    }
  }

  // 2. Alumni OTP session token authorization
  if (!authorized && alumniTokenParam) {
    const alumni = await verifyAlumniSessionToken(supabase, alumniTokenParam);
    if (alumni.valid) {
      authorized = true;
      authorizedAlumniEmail = alumni.email;
    }
  }

  // 3. Public delegate proof-of-possession (registration_code + invoice_number/id OR registration_code + email)
  if (!authorized && registrationCodeParam) {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`invoices_pdf_public:${ip}`, 30, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      sendJson(res, 429, { ok: false, error: 'Too many PDF download requests. Please retry shortly.' });
      return;
    }
  } else if (!authorized) {
    sendJson(res, 401, {
      ok: false,
      error:
        'Authentication required. Supply an Admin Bearer token, valid alumni_token, or registration_code with matching invoice reference.',
    });
    return;
  }

  let invoice: InvoiceRecord | null = null;
  let event: InvoiceEventSummary | null = null;
  let linkedReg: {
    id: string;
    registration_code: string;
    primary_contact_email: string;
  } | null = null;

  if (registrationCodeParam) {
    if (!authorized && emailParam) {
      // Multi-code lookup (TSL-REG, TSL-TKT, INV-TSL, TSL-RCP) + primary or attendee email
      const resolved = await resolveRegistrationForCodeAndEmail(registrationCodeParam, emailParam);
      if (!resolved) {
        sendJson(res, 403, {
          ok: false,
          error: 'Email does not match the supplied reference code.',
        });
        return;
      }
      linkedReg = {
        id: resolved.registration.id,
        registration_code: resolved.registration.registration_code,
        primary_contact_email: resolved.registration.primary_contact_email,
      };
      authorized = true;
    } else {
      const { data: regRow } = await supabase
        .from('event_registrations')
        .select('id, registration_code, primary_contact_email')
        .eq('registration_code', registrationCodeParam.trim().toUpperCase())
        .maybeSingle();

      if (!regRow) {
        sendJson(res, 404, { ok: false, error: 'Registration not found.' });
        return;
      }
      linkedReg = regRow;

      if (!authorized) {
        if (idParam || invoiceNumberParam) {
          // Ownership confirmed below against linkedReg.id
          authorized = true;
        } else {
          sendJson(res, 401, {
            ok: false,
            error: 'Provide invoice_number (or email) alongside registration_code.',
          });
          return;
        }
      }
    }

    if (!idParam && !invoiceNumberParam) {
      const ensured = await ensureInvoiceForRegistration(linkedReg.id, {
        createdBy: authorizedAdminId ?? undefined,
      });
      invoice = ensured.invoice;
      event = ensured.event;
    }
  }

  if (!invoice) {
    if (registrationIdParam && !idParam && !invoiceNumberParam) {
      const ensured = await ensureInvoiceForRegistration(registrationIdParam, {
        createdBy: authorizedAdminId ?? undefined,
      });
      invoice = ensured.invoice;
      event = ensured.event;
    } else {
      let q = untyped.from('invoices').select('*').limit(1);
      if (idParam) q = q.eq('id', idParam);
      else if (invoiceNumberParam) q = q.eq('invoice_number', invoiceNumberParam.trim().toUpperCase());
      else if (registrationIdParam) q = q.eq('registration_id', registrationIdParam);

      const { data, error } = await q.maybeSingle();
      if (error || !data) {
        sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
        return;
      }
      invoice = normalizeInvoiceRecord(data as Record<string, unknown>);
      event = await fetchEventSummary(invoice.event_id);
    }
  }

  // Enforce ownership for public registration_code or Alumni OTP callers
  if (linkedReg && !authorizedAdminId && !authorizedAlumniEmail) {
    if (invoice.registration_id !== linkedReg.id) {
      sendJson(res, 403, { ok: false, error: 'Invoice does not belong to the supplied registration code.' });
      return;
    }
  }

  if (authorizedAlumniEmail && !authorizedAdminId) {
    const emailMatchesInvoice =
      (invoice.bill_to_email || '').trim().toLowerCase() === authorizedAlumniEmail;
    let emailMatchesReg = false;
    if (!emailMatchesInvoice && invoice.registration_id) {
      const { data: regCheck } = await supabase
        .from('event_registrations')
        .select('primary_contact_email')
        .eq('id', invoice.registration_id)
        .maybeSingle();
      emailMatchesReg =
        (regCheck?.primary_contact_email || '').trim().toLowerCase() === authorizedAlumniEmail;
    }
    if (!emailMatchesInvoice && !emailMatchesReg) {
      sendJson(res, 403, { ok: false, error: 'This invoice does not belong to the signed-in alumni account.' });
      return;
    }
  }

  const [site, financial] = await Promise.all([
    loadInvoiceSiteSummary(),
    loadInvoiceFinancialRecords(invoice.id, { publicSanitized: !authorizedAdminId }),
  ]);

  const pdfBytes = await generateOfficialInvoicePdf({
    invoice,
    event,
    site,
    payments: financial.payments,
    creditNotes: financial.credit_notes,
    siteUrl: getSiteUrl(),
  });

  const safeFile = `tsl-invoice-${invoice.invoice_number.replace(/[^a-zA-Z0-9._-]/g, '-')}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${inlineMode ? 'inline' : 'attachment'}; filename="${safeFile}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(Buffer.from(pdfBytes));
}

async function handleListReceipts(
  req: VercelRequest,
  payload: z.infer<typeof listReceiptsSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.view',
    'finance.manage',
    'events.manage',
    'events.view',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const page = payload.page ?? 1;
  const pageSize = payload.page_size ?? 25;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = untyped
    .from('payment_receipts')
    .select('*', { count: 'exact' })
    .order('issued_at', { ascending: false })
    .range(from, to);

  if (payload.status && payload.status !== 'all') {
    query = query.eq('status', payload.status);
  }
  if (payload.source && payload.source !== 'all') {
    query = query.eq('receipt_source', payload.source);
  }
  if (payload.event_id) {
    query = query.eq('event_id', payload.event_id);
  }
  if (payload.search && payload.search.trim()) {
    const safe = escapeLikeExact(payload.search.trim());
    query = query.or(
      `receipt_number.ilike.%${safe}%,payer_name.ilike.%${safe}%,payer_email.ilike.%${safe}%,payer_organization.ilike.%${safe}%,gateway_reference.ilike.%${safe}%`
    );
  }

  const [{ data, count, error }, { data: summaryRows }, site] = await Promise.all([
    query,
    untyped
      .from('payment_receipts')
      .select('status, receipt_source, amount_paid')
      .limit(3000),
    loadInvoiceSiteSummary(),
  ]);

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  const normalized = (data ?? []).map((row) =>
    normalizeReceiptRecord(row as Record<string, unknown>)
  );
  const items = await batchEnrichReceipts(normalized, { site });

  let totalCollected = 0;
  let countIssued = 0;
  let countManual = 0;
  let countVoid = 0;
  for (const row of (summaryRows ?? []) as {
    status: string;
    receipt_source: string;
    amount_paid: number | string;
  }[]) {
    if (row.status === 'void') {
      countVoid += 1;
      continue;
    }
    countIssued += 1;
    totalCollected += Number(row.amount_paid) || 0;
    if (
      row.receipt_source === 'manual_support' ||
      row.receipt_source === 'bank_transfer' ||
      row.receipt_source === 'cash' ||
      row.receipt_source === 'cheque'
    ) {
      countManual += 1;
    }
  }

  sendJson(res, 200, {
    ok: true,
    items,
    total: count ?? items.length,
    page,
    page_size: pageSize,
    summary: {
      total_collected: Number(totalCollected.toFixed(2)),
      count_issued: countIssued,
      count_manual: countManual,
      count_void: countVoid,
    },
  });
}

async function handleGetReceipt(
  req: VercelRequest,
  payload: z.infer<typeof getReceiptSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.view',
    'finance.manage',
    'events.manage',
    'events.view',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  let receipt: PaymentReceiptRecord | null = null;
  let event: InvoiceEventSummary | null = null;

  if (payload.receipt_id || payload.receipt_number) {
    let q = untyped.from('payment_receipts').select('*').limit(1);
    if (payload.receipt_id) q = q.eq('id', payload.receipt_id);
    else if (payload.receipt_number) {
      q = q.ilike('receipt_number', escapeLikeExact(payload.receipt_number.trim()));
    }
    const { data, error } = await q.maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Official receipt not found.' });
      return;
    }
    receipt = normalizeReceiptRecord(data as Record<string, unknown>);
    event = await fetchEventSummary(receipt.event_id);
  } else {
    const ensured = await ensureReceiptForRegistrationOrInvoice({
      invoiceId: payload.invoice_id ?? null,
      registrationId: payload.registration_id ?? null,
    });
    if (!ensured) {
      sendJson(res, 404, {
        ok: false,
        error:
          'No official receipt exists yet because payment has not been settled. Use Issue Manual Receipt to confirm payment and issue a receipt.',
      });
      return;
    }
    receipt = ensured.receipt;
    event = ensured.event;
  }

  const site = await loadInvoiceSiteSummary();
  const [enriched] = await batchEnrichReceipts([receipt], { site });

  sendJson(res, 200, {
    ok: true,
    receipt: enriched,
    event,
    site,
  });
}

async function handleIssueManualReceipt(
  req: VercelRequest,
  payload: z.infer<typeof issueManualReceiptSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.manage',
    'events.manage',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  try {
    const staffName = await resolveStaffDisplayName(auth.user.id, auth.user.email);
    const result = await issueManualOfficialReceipt({
      registrationId: payload.registration_id ?? null,
      invoiceId: payload.invoice_id ?? null,
      eventId: payload.event_id ?? null,
      paymentMethod: payload.payment_method,
      receiptSource: payload.receipt_source as PaymentReceiptSource | undefined,
      gatewayProvider: payload.gateway_provider ?? null,
      gatewayReference: payload.gateway_reference ?? null,
      amountPaid: payload.amount_paid ?? null,
      currency: payload.currency ?? null,
      paymentDate: payload.payment_date ?? null,
      payerName: payload.payer_name ?? null,
      payerEmail: payload.payer_email ?? null,
      payerPhone: payload.payer_phone ?? null,
      payerOrganization: payload.payer_organization ?? null,
      payerTin: payload.payer_tin ?? null,
      supportReason: payload.support_reason ?? null,
      notes: payload.notes ?? null,
      confirmPayment: payload.confirm_payment,
      forceNew: payload.force_new,
      issuedBy: auth.user.id,
      issuedByName: staffName,
    });

    await logAuditEvent({
      req,
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      action: 'receipt.manual_issued',
      entityType: 'payment_receipts',
      entityId: result.receipt.id,
      category: 'payment',
      summary: `${result.created ? 'Issued' : 'Retrieved'} manual official receipt ${result.receipt.receipt_number} (${result.receipt.currency} ${result.receipt.amount_paid.toFixed(2)})`,
      metadata: {
        receipt_number: result.receipt.receipt_number,
        created: result.created,
        registration_id: result.receipt.registration_id,
        invoice_id: result.receipt.invoice_id,
        receipt_source: result.receipt.receipt_source,
        payment_method: result.receipt.payment_method,
        gateway_reference: result.receipt.gateway_reference,
        amount_paid: result.receipt.amount_paid,
        currency: result.receipt.currency,
        support_reason: result.receipt.support_reason,
      },
    });

    const site = await loadInvoiceSiteSummary();
    const enriched = enrichReceiptForUi(result.receipt, {
      invoiceNumber: result.invoice?.invoice_number ?? null,
      registrationCode: result.registrationCode,
      event: result.event,
      site,
    });

    sendJson(res, result.created ? 201 : 200, {
      ok: true,
      created: result.created,
      receipt: enriched,
      invoice: result.invoice,
      event: result.event,
      site,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to issue official receipt.';
    const status = msg.includes('not found') ? 404 : 400;
    sendJson(res, status, { ok: false, error: msg });
  }
}

async function handleVoidReceipt(
  req: VercelRequest,
  payload: z.infer<typeof voidReceiptSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const { data: existingRaw, error: loadErr } = await untyped
    .from('payment_receipts')
    .select('*')
    .eq('id', payload.receipt_id)
    .maybeSingle();

  if (loadErr || !existingRaw) {
    sendJson(res, 404, { ok: false, error: 'Official receipt not found.' });
    return;
  }

  const existing = normalizeReceiptRecord(existingRaw as Record<string, unknown>);
  if (existing.status === 'void') {
    sendJson(res, 400, { ok: false, error: 'This official receipt is already void.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const { data: updatedRaw, error: updErr } = await untyped
    .from('payment_receipts')
    .update({
      status: 'void',
      void_reason: payload.void_reason.trim(),
      voided_at: nowIso,
    })
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updErr || !updatedRaw) {
    sendJson(res, 500, { ok: false, error: updErr?.message || 'Unable to void official receipt.' });
    return;
  }

  const updated = normalizeReceiptRecord(updatedRaw as Record<string, unknown>);
  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'receipt.voided',
    entityType: 'payment_receipts',
    entityId: updated.id,
    category: 'payment',
    severity: 'warning',
    summary: `Voided official receipt ${updated.receipt_number}: ${payload.void_reason.trim()}`,
    metadata: {
      receipt_number: updated.receipt_number,
      void_reason: payload.void_reason.trim(),
      amount_paid: updated.amount_paid,
      currency: updated.currency,
    },
  });

  const site = await loadInvoiceSiteSummary();
  const [enriched] = await batchEnrichReceipts([updated], { site });

  sendJson(res, 200, {
    ok: true,
    receipt: enriched,
  });
}

async function resolvePublicReceiptByCodeAndEmail(
  rawCode: string,
  rawEmail: string
): Promise<{
  receipt: PaymentReceiptRecord;
  invoiceNumber: string | null;
  registrationCode: string | null;
  event: InvoiceEventSummary | null;
  unsettledMessage?: string;
} | null> {
  const cleanCode = rawCode.trim();
  const normalizedEmail = rawEmail.trim().toLowerCase();
  const untyped = getAdminSupabase() as unknown as SupabaseClient;

  // 1. Primary path: multi-code registration lookup (TSL-REG / TSL-TKT / INV-TSL / TSL-RCP)
  const resolved = await resolveRegistrationForCodeAndEmail(cleanCode, normalizedEmail);
  if (resolved) {
    const reg = resolved.registration;
    if (reg.payment_status !== 'paid' && reg.payment_status !== 'waived') {
      return {
        receipt: null as unknown as PaymentReceiptRecord,
        invoiceNumber: null,
        registrationCode: reg.registration_code,
        event: null,
        unsettledMessage:
          'Payment has not yet been settled for this registration. An official receipt is issued once payment is confirmed.',
      };
    }

    const ensured = await ensureReceiptForRegistrationOrInvoice({
      registrationId: reg.id,
      invoiceId: resolved.matched_invoice_id ?? null,
    });
    if (!ensured) return null;

    return {
      receipt: ensured.receipt,
      invoiceNumber: ensured.invoice?.invoice_number ?? null,
      registrationCode: reg.registration_code,
      event: ensured.event,
    };
  }

  // 2. Fallback path: standalone receipt lookup by receipt_number + payer_email
  const { data: directRcp } = await untyped
    .from('payment_receipts')
    .select('*')
    .ilike('receipt_number', escapeLikeExact(cleanCode))
    .limit(1)
    .maybeSingle();

  if (directRcp) {
    const rcp = normalizeReceiptRecord(directRcp as Record<string, unknown>);
    if ((rcp.payer_email || '').trim().toLowerCase() === normalizedEmail) {
      const [ev, invNum] = await Promise.all([
        fetchEventSummary(rcp.event_id),
        rcp.invoice_id
          ? untyped
              .from('invoices')
              .select('invoice_number')
              .eq('id', rcp.invoice_id)
              .maybeSingle()
              .then((r) => (r.data as { invoice_number?: string } | null)?.invoice_number ?? null)
          : Promise.resolve(null),
      ]);
      return {
        receipt: rcp,
        invoiceNumber: invNum,
        registrationCode: null,
        event: ev,
      };
    }
  }

  // 3. Fallback path: standalone paid invoice by invoice_number + bill_to_email
  const { data: directInv } = await untyped
    .from('invoices')
    .select('*')
    .ilike('invoice_number', escapeLikeExact(cleanCode))
    .limit(1)
    .maybeSingle();

  if (directInv) {
    const inv = normalizeInvoiceRecord(directInv as Record<string, unknown>);
    if ((inv.bill_to_email || '').trim().toLowerCase() === normalizedEmail) {
      if (inv.status !== 'paid') {
        return {
          receipt: null as unknown as PaymentReceiptRecord,
          invoiceNumber: inv.invoice_number,
          registrationCode: null,
          event: null,
          unsettledMessage:
            'This invoice has not yet been settled in full. An official receipt is available once payment is confirmed.',
        };
      }
      const ensured = await ensureReceiptForRegistrationOrInvoice({ invoiceId: inv.id });
      if (ensured) {
        return {
          receipt: ensured.receipt,
          invoiceNumber: inv.invoice_number,
          registrationCode: ensured.registrationCode,
          event: ensured.event,
        };
      }
    }
  }

  return null;
}

async function handlePublicGetReceipt(
  req: VercelRequest,
  payload: z.infer<typeof publicGetReceiptSchema>,
  res: VercelResponse
): Promise<void> {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`receipts_public:${ip}`, 25, 60_000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      error: 'Too many receipt lookup requests. Please try again shortly.',
      retry_after_seconds: limit.retryAfterSeconds,
    });
    return;
  }

  const lookupCode = (payload.code || payload.registration_code || '').trim();
  const matched = await resolvePublicReceiptByCodeAndEmail(lookupCode, payload.email);
  if (!matched) {
    sendJson(res, 404, {
      ok: false,
      error: 'No matching official receipt was found for that reference code and email address.',
    });
    return;
  }
  if (matched.unsettledMessage || !matched.receipt) {
    sendJson(res, 404, {
      ok: false,
      error:
        matched.unsettledMessage ||
        'Payment has not yet been settled for this registration.',
    });
    return;
  }

  const site = await loadInvoiceSiteSummary();
  const publicReceipt = enrichReceiptForUi(matched.receipt, {
    invoiceNumber: matched.invoiceNumber,
    registrationCode: matched.registrationCode,
    event: matched.event,
    site,
    publicSanitized: true,
  });

  sendJson(res, 200, {
    ok: true,
    registration_code: matched.registrationCode,
    receipt: publicReceipt,
    event: matched.event,
    site,
  });
}

async function handleDownloadReceiptPdf(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const idParam = getQueryParam(req, 'id') || getQueryParam(req, 'receipt_id');
  const receiptNumberParam = getQueryParam(req, 'receipt_number');
  const invoiceIdParam = getQueryParam(req, 'invoice_id');
  const registrationIdParam = getQueryParam(req, 'registration_id');
  const codeParam = getQueryParam(req, 'code') || getQueryParam(req, 'registration_code');
  const emailParam = getQueryParam(req, 'email');
  const alumniTokenParam =
    getQueryParam(req, 'alumni_token') ||
    (typeof req.headers['x-alumni-token'] === 'string' ? req.headers['x-alumni-token'].trim() : '');
  const inlineMode =
    getQueryParam(req, 'inline') === '1' || getQueryParam(req, 'inline') === 'true';

  if (
    !idParam &&
    !receiptNumberParam &&
    !invoiceIdParam &&
    !registrationIdParam &&
    !codeParam
  ) {
    sendJson(res, 400, {
      ok: false,
      error:
        'Provide id, receipt_number, invoice_id, registration_id, or code to download the receipt PDF.',
    });
    return;
  }

  let authorizedAdminId: string | null = null;
  let authorizedAlumniEmail: string | null = null;

  // 1. Admin JWT
  if (req.headers.authorization && req.headers.authorization.toLowerCase().startsWith('bearer ')) {
    const auth = await verifyAnyPermissionRequest(req, [
      'finance.view',
      'finance.manage',
      'events.manage',
      'events.view',
      'settings.manage',
    ]);
    if (auth.ok) {
      authorizedAdminId = auth.user.id;
    }
  }

  // 2. Alumni OTP Session Token
  if (!authorizedAdminId && alumniTokenParam) {
    const alumni = await verifyAlumniSessionToken(supabase, alumniTokenParam);
    if (alumni.valid) {
      authorizedAlumniEmail = alumni.email;
    }
  }

  let receipt: PaymentReceiptRecord | null = null;
  let invoiceNumber: string | null = null;
  let registrationCode: string | null = null;
  let event: InvoiceEventSummary | null = null;

  // 3. Public proof-of-possession (code/receipt_number + email)
  if (!authorizedAdminId && !authorizedAlumniEmail) {
    const publicCode = (codeParam || receiptNumberParam || '').trim();
    if (!publicCode || !emailParam) {
      sendJson(res, 401, {
        ok: false,
        error:
          'Authentication required. Supply an Admin Bearer token, valid alumni_token, or reference code with matching email.',
      });
      return;
    }

    const ip = getClientIp(req);
    const limit = checkRateLimit(`receipts_pdf_public:${ip}`, 30, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      sendJson(res, 429, {
        ok: false,
        error: 'Too many receipt PDF requests. Please retry shortly.',
      });
      return;
    }

    const matched = await resolvePublicReceiptByCodeAndEmail(publicCode, emailParam);
    if (!matched) {
      sendJson(res, 403, {
        ok: false,
        error: 'No matching official receipt was found for the supplied code and email.',
      });
      return;
    }
    if (matched.unsettledMessage || !matched.receipt) {
      sendJson(res, 404, {
        ok: false,
        error:
          matched.unsettledMessage ||
          'Payment has not yet been settled for this registration.',
      });
      return;
    }
    receipt = matched.receipt;
    invoiceNumber = matched.invoiceNumber;
    registrationCode = matched.registrationCode;
    event = matched.event;
  } else {
    // Admin or Alumni authenticated resolution
    if (idParam || receiptNumberParam) {
      let q = untyped.from('payment_receipts').select('*').limit(1);
      if (idParam) q = q.eq('id', idParam);
      else if (receiptNumberParam) {
        q = q.ilike('receipt_number', escapeLikeExact(receiptNumberParam.trim()));
      }
      const { data, error } = await q.maybeSingle();
      if (error || !data) {
        sendJson(res, 404, { ok: false, error: 'Official receipt not found.' });
        return;
      }
      receipt = normalizeReceiptRecord(data as Record<string, unknown>);
    } else if (invoiceIdParam || registrationIdParam) {
      const ensured = await ensureReceiptForRegistrationOrInvoice({
        invoiceId: invoiceIdParam || null,
        registrationId: registrationIdParam || null,
      });
      if (!ensured) {
        sendJson(res, 404, {
          ok: false,
          error: 'No official receipt exists yet for this record.',
        });
        return;
      }
      receipt = ensured.receipt;
      invoiceNumber = ensured.invoice?.invoice_number ?? null;
      registrationCode = ensured.registrationCode;
      event = ensured.event;
    } else if (codeParam) {
      // Allow authenticated admin/alumni to look up by any code
      const cleanCode = codeParam.trim();
      const { data: rcpByNum } = await untyped
        .from('payment_receipts')
        .select('*')
        .ilike('receipt_number', escapeLikeExact(cleanCode))
        .limit(1)
        .maybeSingle();
      if (rcpByNum) {
        receipt = normalizeReceiptRecord(rcpByNum as Record<string, unknown>);
      } else if (authorizedAlumniEmail || emailParam) {
        const matched = await resolvePublicReceiptByCodeAndEmail(
          cleanCode,
          emailParam || authorizedAlumniEmail || ''
        );
        if (matched?.receipt) {
          receipt = matched.receipt;
          invoiceNumber = matched.invoiceNumber;
          registrationCode = matched.registrationCode;
          event = matched.event;
        }
      } else {
        const { data: regByCode } = await supabase
          .from('event_registrations')
          .select('id')
          .ilike('registration_code', escapeLikeExact(cleanCode))
          .limit(1)
          .maybeSingle();
        if (regByCode) {
          const ensured = await ensureReceiptForRegistrationOrInvoice({
            registrationId: regByCode.id,
          });
          if (ensured) {
            receipt = ensured.receipt;
            invoiceNumber = ensured.invoice?.invoice_number ?? null;
            registrationCode = ensured.registrationCode;
            event = ensured.event;
          }
        }
      }
    }

    if (!receipt) {
      sendJson(res, 404, { ok: false, error: 'Official receipt not found.' });
      return;
    }

    // Enforce alumni ownership when authenticated via Alumni OTP
    if (authorizedAlumniEmail && !authorizedAdminId) {
      const matchesPayer =
        (receipt.payer_email || '').trim().toLowerCase() === authorizedAlumniEmail;
      let matchesRegOrAtt = false;
      if (!matchesPayer && receipt.registration_id) {
        const [regRes, attRes] = await Promise.all([
          supabase
            .from('event_registrations')
            .select('primary_contact_email')
            .eq('id', receipt.registration_id)
            .maybeSingle(),
          supabase
            .from('registration_attendees')
            .select('id')
            .eq('registration_id', receipt.registration_id)
            .ilike('email', escapeLikeExact(authorizedAlumniEmail))
            .limit(1)
            .maybeSingle(),
        ]);
        matchesRegOrAtt =
          (regRes.data?.primary_contact_email || '').trim().toLowerCase() ===
            authorizedAlumniEmail || Boolean(attRes.data);
      }
      if (!matchesPayer && !matchesRegOrAtt) {
        sendJson(res, 403, {
          ok: false,
          error: 'This receipt does not belong to the signed-in alumni account.',
        });
        return;
      }
    }
  }

  // Fill any missing context metadata (invoiceNumber, registrationCode, event)
  const [site, enrichedArr] = await Promise.all([
    loadInvoiceSiteSummary(),
    !invoiceNumber || !registrationCode || !event
      ? batchEnrichReceipts([receipt])
      : Promise.resolve([]),
  ]);
  const enriched = enrichedArr[0];
  const finalInvoiceNumber = invoiceNumber ?? enriched?.invoice_number ?? null;
  const finalRegistrationCode = registrationCode ?? enriched?.registration_code ?? null;
  const finalEvent = event ?? (await fetchEventSummary(receipt.event_id));

  const pdfBytes = await generateOfficialReceiptPdf({
    receipt,
    invoiceNumber: finalInvoiceNumber,
    registrationCode: finalRegistrationCode,
    event: finalEvent,
    site,
    siteUrl: getSiteUrl(),
  });

  // Increment reprint_count & record last_downloaded_at (non-fatal)
  try {
    await untyped
      .from('payment_receipts')
      .update({
        reprint_count: receipt.reprint_count + 1,
        last_downloaded_at: new Date().toISOString(),
      })
      .eq('id', receipt.id);
  } catch {
    // Non-fatal
  }

  const safeFile = `tsl-receipt-${receipt.receipt_number.replace(/[^a-zA-Z0-9._-]/g, '-')}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${inlineMode ? 'inline' : 'attachment'}; filename="${safeFile}"`
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).send(Buffer.from(pdfBytes));
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'list';
      if (action === 'download_pdf') {
        await handleDownloadPdf(req, res);
        return;
      }
      if (action === 'download_receipt_pdf') {
        await handleDownloadReceiptPdf(req, res);
        return;
      }
      if (action === 'list_receipts') {
        const parsed = listReceiptsSchema.safeParse({
          action: 'list_receipts',
          status: (getQueryParam(req, 'status') || undefined) as z.infer<
            typeof listReceiptsSchema
          >['status'],
          source: (getQueryParam(req, 'source') || undefined) as z.infer<
            typeof listReceiptsSchema
          >['source'],
          event_id: getQueryParam(req, 'event_id') || undefined,
          search: getQueryParam(req, 'search') || undefined,
          page: Number(getQueryParam(req, 'page') || 1) || 1,
          page_size: Number(getQueryParam(req, 'page_size') || 25) || 25,
        });
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid query.',
          });
          return;
        }
        await handleListReceipts(req, parsed.data, res);
        return;
      }
      if (action === 'get_receipt') {
        const parsed = getReceiptSchema.safeParse({
          action: 'get_receipt',
          receipt_id: getQueryParam(req, 'receipt_id') || undefined,
          receipt_number: getQueryParam(req, 'receipt_number') || undefined,
          invoice_id: getQueryParam(req, 'invoice_id') || undefined,
          registration_id: getQueryParam(req, 'registration_id') || undefined,
        });
        if (!parsed.success) {
          sendJson(res, 400, {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid query.',
          });
          return;
        }
        await handleGetReceipt(req, parsed.data, res);
        return;
      }
      if (action === 'get') {
        const parsed = getInvoiceSchema.safeParse({
          action: 'get',
          invoice_id: getQueryParam(req, 'invoice_id') || undefined,
          invoice_number: getQueryParam(req, 'invoice_number') || undefined,
          registration_id: getQueryParam(req, 'registration_id') || undefined,
        });
        if (!parsed.success) {
          sendJson(res, 400, { ok: false, error: parsed.error.issues[0]?.message || 'Invalid query.' });
          return;
        }
        await handleGet(req, parsed.data, res);
        return;
      }

      const parsed = listInvoicesSchema.safeParse({
        action: 'list',
        status: (getQueryParam(req, 'status') || undefined) as z.infer<typeof listInvoicesSchema>['status'],
        event_id: getQueryParam(req, 'event_id') || undefined,
        search: getQueryParam(req, 'search') || undefined,
        page: Number(getQueryParam(req, 'page') || 1) || 1,
        page_size: Number(getQueryParam(req, 'page_size') || 25) || 25,
      });
      if (!parsed.success) {
        sendJson(res, 400, { ok: false, error: parsed.error.issues[0]?.message || 'Invalid query.' });
        return;
      }
      await handleList(req, parsed.data, res);
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
      return;
    }

    const parsed = parseBody(req, invoiceRequestSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }

    switch (parsed.data.action) {
      case 'list':
        await handleList(req, parsed.data, res);
        return;
      case 'get':
        await handleGet(req, parsed.data, res);
        return;
      case 'create_from_registration':
        await handleCreateFromRegistration(req, parsed.data, res);
        return;
      case 'update_status':
        await handleUpdateStatus(req, parsed.data, res);
        return;
      case 'public_get':
        await handlePublicGet(req, parsed.data, res);
        return;
      case 'list_receipts':
        await handleListReceipts(req, parsed.data, res);
        return;
      case 'get_receipt':
        await handleGetReceipt(req, parsed.data, res);
        return;
      case 'issue_manual_receipt':
        await handleIssueManualReceipt(req, parsed.data, res);
        return;
      case 'void_receipt':
        await handleVoidReceipt(req, parsed.data, res);
        return;
      case 'public_get_receipt':
        await handlePublicGetReceipt(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invoice endpoint error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

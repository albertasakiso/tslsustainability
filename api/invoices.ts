import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { verifyAlumniSessionToken } from './_lib/alumniAuth';
import {
  ensureInvoiceForRegistration,
  loadInvoiceFinancialRecords,
  loadInvoiceSiteSummary,
  normalizeInvoiceRecord,
  type InvoiceCreditNoteRecord,
  type InvoiceEventSummary,
  type InvoicePaymentRecord,
  type InvoiceRecord,
  type InvoiceSiteSummary,
} from './_lib/invoiceHelpers';
import { generateOfficialInvoicePdf } from './_lib/pdfGenerator';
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

const publicGetSchema = z.object({
  action: z.literal('public_get'),
  registration_code: z.string().trim().min(4).max(80),
  email: z.string().trim().email().max(200),
});

const invoiceRequestSchema = z.discriminatedUnion('action', [
  listInvoicesSchema,
  getInvoiceSchema,
  createFromRegSchema,
  updateStatusSchema,
  publicGetSchema,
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

  const [site, financial] = await Promise.all([
    loadInvoiceSiteSummary(),
    loadInvoiceFinancialRecords(invoice.id),
  ]);
  sendJson(res, 200, {
    ok: true,
    invoice: enrichInvoiceForUi(invoice, event, undefined, {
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
    },
  });

  sendJson(res, 200, { ok: true, invoice: updated });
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

  const supabase = getAdminSupabase();
  const normalizedCode = payload.registration_code.trim().toUpperCase();
  const normalizedEmail = payload.email.trim().toLowerCase();

  const { data: reg, error } = await supabase
    .from('event_registrations')
    .select('id, registration_code, primary_contact_email, status, payment_status')
    .eq('registration_code', normalizedCode)
    .maybeSingle();

  if (error || !reg || reg.primary_contact_email.trim().toLowerCase() !== normalizedEmail) {
    sendJson(res, 404, {
      ok: false,
      error: 'No matching invoice was found for that registration code and email address.',
    });
    return;
  }

  try {
    const ensured = await ensureInvoiceForRegistration(reg.id);
    const [site, financial] = await Promise.all([
      loadInvoiceSiteSummary(),
      loadInvoiceFinancialRecords(ensured.invoice.id, { publicSanitized: true }),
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

    sendJson(res, 200, {
      ok: true,
      registration_code: reg.registration_code,
      invoice: publicInvoice,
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
  const registrationCodeParam = getQueryParam(req, 'registration_code');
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
      if (emailParam) {
        if (regRow.primary_contact_email.trim().toLowerCase() !== emailParam.trim().toLowerCase()) {
          sendJson(res, 403, { ok: false, error: 'Email does not match the supplied registration code.' });
          return;
        }
        authorized = true;
      } else if (idParam || invoiceNumberParam) {
        // Must verify below that the resolved invoice belongs to this exact registration_id
        authorized = true;
      } else {
        sendJson(res, 401, {
          ok: false,
          error: 'Provide invoice_number (or email) alongside registration_code.',
        });
        return;
      }
    }

    if (!idParam && !invoiceNumberParam) {
      const ensured = await ensureInvoiceForRegistration(regRow.id, {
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
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invoice endpoint error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

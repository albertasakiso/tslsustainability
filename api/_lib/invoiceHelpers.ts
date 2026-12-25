import type { SupabaseClient } from '@supabase/supabase-js';
import {
  normalizeSettlementAccountsConfig,
  resolveSettlementAccountForCurrency,
  type SettlementAccountsConfig,
} from '../../src/lib/documentBranding';
import {
  calculateGhanaGraTax,
  DEFAULT_FX_USD_RATE,
  parseRefundPolicyConfig,
  parseTaxConfig,
  type GhanaTaxBreakdown,
  type RefundPolicyConfig,
  type TaxConfig,
} from '../../src/lib/financePolicy';
import {
  normalizeGhanaPostGps,
  parseContactDisplayConfig,
} from '../../src/lib/ghanaPostGps';
import { asStringRecord, escapeHtml, formatMoney, getAdminSupabase, getSiteUrl } from './supabase';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  attendee_name?: string;
  ticket_code?: string;
}

export interface InvoiceBankDetails {
  bank_name?: string;
  account_name?: string;
  account_number?: string;
  branch?: string;
  swift_code?: string;
  momo_number?: string;
  instructions?: string;
}

export interface InvoicePaymentRecord {
  id: string;
  invoice_id: string;
  registration_id: string | null;
  amount: number;
  currency: string;
  payment_method: string;
  reference: string | null;
  received_at: string;
  recorded_by?: string | null;
  notes: string | null;
  created_at: string;
}

export interface InvoiceCreditNoteRecord {
  id: string;
  credit_note_number: string;
  invoice_id: string;
  registration_id: string | null;
  amount: number;
  currency: string;
  reason: string;
  policy_tier: string;
  refund_method: string;
  gateway_refund_ref: string | null;
  status: string;
  issued_by?: string | null;
  issued_at: string;
  refunded_at: string | null;
  notes: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  registration_id: string | null;
  event_id: string | null;
  bill_to_name: string;
  bill_to_email: string | null;
  bill_to_phone: string | null;
  bill_to_organization: string | null;
  bill_to_address: string | null;
  bill_to_tin: string | null;
  currency: string;
  line_items: InvoiceLineItem[];
  subtotal: number;
  discount_total: number;
  tax_rate: number;
  tax_amount: number;
  tax_breakdown: GhanaTaxBreakdown | Record<string, unknown>;
  total_amount: number;
  amount_paid: number;
  status: 'draft' | 'issued' | 'paid' | 'partially_paid' | 'overdue' | 'void';
  payment_method: string | null;
  payment_reference: string | null;
  po_number: string | null;
  po_document_url: string | null;
  payment_terms: 'immediate' | 'net_15' | 'net_30';
  po_approval_status: 'not_required' | 'pending_review' | 'approved' | 'rejected';
  po_reviewed_by: string | null;
  po_reviewed_at: string | null;
  po_review_notes: string | null;
  due_date: string | null;
  issued_at: string;
  paid_at: string | null;
  notes: string | null;
  bank_details: InvoiceBankDetails;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceEventSummary {
  id: string;
  slug: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  location_name: string | null;
  delivery_mode: string | null;
}

export interface InvoiceSiteSummary {
  org_name: string;
  logo_url: string | null;
  email: string | null;
  phone: string | null;
  phones?: string[];
  address: string | null;
  ghana_post_gps?: string | null;
  org_tin: string | null;
  tax_config: TaxConfig;
  refund_policy: RefundPolicyConfig;
  settlement_accounts_config: SettlementAccountsConfig;
  fx_usd_rate: number;
}

const DEFAULT_LOGO_FALLBACK =
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp';

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parseTaxBreakdown(raw: unknown): GhanaTaxBreakdown | Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as GhanaTaxBreakdown | Record<string, unknown>;
  }
  return {};
}

export function normalizeInvoiceRecord(raw: Record<string, unknown>): InvoiceRecord {
  const rawItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  const lineItems: InvoiceLineItem[] = rawItems.map((entry) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      description: String(obj.description ?? 'Event Registration'),
      quantity: Math.max(1, toNumber(obj.quantity, 1)),
      unit_price: toNumber(obj.unit_price, 0),
      total: toNumber(obj.total, 0),
      ...(obj.attendee_name ? { attendee_name: String(obj.attendee_name) } : {}),
      ...(obj.ticket_code ? { ticket_code: String(obj.ticket_code) } : {}),
    };
  });

  const rawBank =
    raw.bank_details && typeof raw.bank_details === 'object' && !Array.isArray(raw.bank_details)
      ? (raw.bank_details as Record<string, unknown>)
      : {};

  const bankDetails: InvoiceBankDetails = {
    ...(rawBank.bank_name ? { bank_name: String(rawBank.bank_name) } : {}),
    ...(rawBank.account_name ? { account_name: String(rawBank.account_name) } : {}),
    ...(rawBank.account_number ? { account_number: String(rawBank.account_number) } : {}),
    ...(rawBank.branch ? { branch: String(rawBank.branch) } : {}),
    ...(rawBank.swift_code ? { swift_code: String(rawBank.swift_code) } : {}),
    ...(rawBank.momo_number ? { momo_number: String(rawBank.momo_number) } : {}),
    ...(rawBank.instructions ? { instructions: String(rawBank.instructions) } : {}),
  };

  return {
    id: String(raw.id),
    invoice_number: String(raw.invoice_number ?? ''),
    registration_id: raw.registration_id ? String(raw.registration_id) : null,
    event_id: raw.event_id ? String(raw.event_id) : null,
    bill_to_name: String(raw.bill_to_name ?? ''),
    bill_to_email: raw.bill_to_email ? String(raw.bill_to_email) : null,
    bill_to_phone: raw.bill_to_phone ? String(raw.bill_to_phone) : null,
    bill_to_organization: raw.bill_to_organization ? String(raw.bill_to_organization) : null,
    bill_to_address: raw.bill_to_address ? String(raw.bill_to_address) : null,
    bill_to_tin: raw.bill_to_tin ? String(raw.bill_to_tin) : null,
    currency: String(raw.currency ?? 'GHS').toUpperCase(),
    line_items: lineItems,
    subtotal: toNumber(raw.subtotal, 0),
    discount_total: toNumber(raw.discount_total, 0),
    tax_rate: toNumber(raw.tax_rate, 0),
    tax_amount: toNumber(raw.tax_amount, 0),
    tax_breakdown: parseTaxBreakdown(raw.tax_breakdown),
    total_amount: toNumber(raw.total_amount, 0),
    amount_paid: toNumber(raw.amount_paid, 0),
    status: String(raw.status ?? 'issued') as InvoiceRecord['status'],
    payment_method: raw.payment_method ? String(raw.payment_method) : null,
    payment_reference: raw.payment_reference ? String(raw.payment_reference) : null,
    po_number: raw.po_number ? String(raw.po_number) : null,
    po_document_url: raw.po_document_url ? String(raw.po_document_url) : null,
    payment_terms:
      raw.payment_terms === 'net_15' || raw.payment_terms === 'net_30'
        ? raw.payment_terms
        : 'immediate',
    po_approval_status:
      raw.po_approval_status === 'pending_review' ||
      raw.po_approval_status === 'approved' ||
      raw.po_approval_status === 'rejected'
        ? raw.po_approval_status
        : 'not_required',
    po_reviewed_by: raw.po_reviewed_by ? String(raw.po_reviewed_by) : null,
    po_reviewed_at: raw.po_reviewed_at ? String(raw.po_reviewed_at) : null,
    po_review_notes: raw.po_review_notes ? String(raw.po_review_notes) : null,
    due_date: raw.due_date ? String(raw.due_date) : null,
    issued_at: String(raw.issued_at ?? new Date().toISOString()),
    paid_at: raw.paid_at ? String(raw.paid_at) : null,
    notes: raw.notes ? String(raw.notes) : null,
    bank_details: bankDetails,
    created_by: raw.created_by ? String(raw.created_by) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
  };
}

export async function loadBankSettlementDetails(): Promise<InvoiceBankDetails> {
  const supabase = getAdminSupabase();
  const { data: provider } = await supabase
    .from('payment_providers')
    .select('public_config')
    .eq('provider_key', 'bank_transfer')
    .maybeSingle();

  const pub = asStringRecord(provider?.public_config);
  const details: InvoiceBankDetails = {};
  if (pub.bank_name) details.bank_name = pub.bank_name;
  if (pub.account_name) details.account_name = pub.account_name;
  if (pub.account_number) details.account_number = pub.account_number;
  if (pub.branch) details.branch = pub.branch;
  if (pub.swift_code) details.swift_code = pub.swift_code;
  if (pub.momo_number) {
    details.momo_number = pub.momo_number;
    (details as Record<string, unknown>).mobile_money = pub.momo_number;
  }
  if (pub.instructions) details.instructions = pub.instructions;
  return details;
}

export async function loadInvoiceSiteSummary(): Promise<InvoiceSiteSummary> {
  const supabase = getAdminSupabase();
  const { data } = await supabase
    .from('site_settings')
    .select(
      'org_name, logo_url, primary_email, support_phone, secondary_phone, tertiary_phone, address, ghana_post_gps, contact_display_config, org_tin, tax_config, refund_policy_config, settlement_accounts_config, fx_usd_rate'
    )
    .eq('singleton_key', 'default')
    .maybeSingle();

  const hasRow = Boolean(data);
  const contactConfig = parseContactDisplayConfig(data?.contact_display_config);

  const rawEmail = (hasRow ? data?.primary_email ?? '' : 'info@tslsustainability.com').trim();
  const rawSupportPhone = (hasRow ? data?.support_phone ?? '' : '+233 244 641 447').trim();
  const rawSecondaryPhone = (
    hasRow ? data?.secondary_phone ?? '' : '+233 (0) 302 720 629'
  ).trim();
  const rawTertiaryPhone = (
    hasRow ? data?.tertiary_phone ?? '' : '+233 (0) 53 506 5476'
  ).trim();
  const rawAddress = (
    hasRow
      ? data?.address ?? ''
      : 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'
  ).trim();
  const rawGps = normalizeGhanaPostGps(data?.ghana_post_gps);

  const visiblePhones = [
    contactConfig.show_support_phone ? rawSupportPhone : '',
    contactConfig.show_secondary_phone ? rawSecondaryPhone : '',
    contactConfig.show_tertiary_phone ? rawTertiaryPhone : '',
  ].filter(Boolean);

  const fxRaw = Number(data?.fx_usd_rate);
  const fxUsdRate = Number.isFinite(fxRaw) && fxRaw > 0 ? fxRaw : DEFAULT_FX_USD_RATE;

  return {
    org_name: data?.org_name || 'TSL Sustainability & TSL Academy',
    logo_url: data?.logo_url || DEFAULT_LOGO_FALLBACK,
    email: contactConfig.show_email && rawEmail ? rawEmail : null,
    phone: visiblePhones.length > 0 ? visiblePhones.join(' | ') : null,
    phones: visiblePhones,
    address: contactConfig.show_address && rawAddress ? rawAddress : null,
    ghana_post_gps: contactConfig.show_ghana_post_gps && rawGps ? rawGps : null,
    org_tin: data?.org_tin?.trim() || null,
    tax_config: parseTaxConfig(data?.tax_config),
    refund_policy: parseRefundPolicyConfig(data?.refund_policy_config),
    settlement_accounts_config: normalizeSettlementAccountsConfig(
      data?.settlement_accounts_config
    ),
    fx_usd_rate: fxUsdRate,
  };
}

/**
 * Loads persisted installment payments (`invoice_payments`) and credit notes
 * (`credit_notes`) associated with an invoice.
 */
export async function loadInvoiceFinancialRecords(
  invoiceId: string,
  options: { publicSanitized?: boolean } = {}
): Promise<{
  payments: InvoicePaymentRecord[];
  credit_notes: InvoiceCreditNoteRecord[];
}> {
  const supabase = getAdminSupabase();
  const [paymentsRes, creditNotesRes] = await Promise.all([
    supabase
      .from('invoice_payments')
      .select(
        'id, invoice_id, registration_id, amount, currency, payment_method, reference, received_at, recorded_by, notes, created_at'
      )
      .eq('invoice_id', invoiceId)
      .order('received_at', { ascending: true }),
    supabase
      .from('credit_notes')
      .select(
        'id, credit_note_number, invoice_id, registration_id, amount, currency, reason, policy_tier, refund_method, gateway_refund_ref, status, issued_by, issued_at, refunded_at, notes'
      )
      .eq('invoice_id', invoiceId)
      .order('issued_at', { ascending: false }),
  ]);

  const payments: InvoicePaymentRecord[] = (paymentsRes.data ?? []).map((p) => ({
    id: p.id,
    invoice_id: p.invoice_id,
    registration_id: p.registration_id,
    amount: toNumber(p.amount, 0),
    currency: (p.currency || 'GHS').toUpperCase(),
    payment_method: p.payment_method,
    reference: p.reference,
    received_at: p.received_at,
    ...(options.publicSanitized ? {} : { recorded_by: p.recorded_by }),
    notes: p.notes,
    created_at: p.created_at,
  }));

  const creditNotes: InvoiceCreditNoteRecord[] = (creditNotesRes.data ?? []).map((cn) => ({
    id: cn.id,
    credit_note_number: cn.credit_note_number,
    invoice_id: cn.invoice_id,
    registration_id: cn.registration_id,
    amount: toNumber(cn.amount, 0),
    currency: (cn.currency || 'GHS').toUpperCase(),
    reason: cn.reason,
    policy_tier: cn.policy_tier,
    refund_method: cn.refund_method,
    gateway_refund_ref: cn.gateway_refund_ref,
    status: cn.status,
    ...(options.publicSanitized ? {} : { issued_by: cn.issued_by }),
    issued_at: cn.issued_at,
    refunded_at: cn.refunded_at,
    notes: cn.notes,
  }));

  return { payments, credit_notes: creditNotes };
}

/**
 * Idempotently retrieves or creates a persisted `public.invoices` record for an
 * `event_registrations.id`, computing itemized delegate rows, early-bird/group/promo
 * discounts, Ghana GRA statutory tax breakdown, and TSL bank settlement details.
 */
export async function ensureInvoiceForRegistration(
  registrationId: string,
  options: {
    createdBy?: string | null;
    dueDate?: string | null;
    notes?: string | null;
    billToTin?: string | null;
    billToAddress?: string | null;
    poNumber?: string | null;
    poDocumentUrl?: string | null;
    paymentTerms?: 'immediate' | 'net_15' | 'net_30';
    poApprovalStatus?: 'not_required' | 'pending_review' | 'approved' | 'rejected';
  } = {}
): Promise<{
  invoice: InvoiceRecord;
  created: boolean;
  event: InvoiceEventSummary | null;
}> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const { data: reg, error: regErr } = await supabase
    .from('event_registrations')
    .select(
      '*, events(id, slug, title, start_date, end_date, location_name, delivery_mode)'
    )
    .eq('id', registrationId)
    .maybeSingle();

  if (regErr || !reg) {
    throw new Error('Registration not found.');
  }

  const rawEv = Array.isArray(reg.events) ? reg.events[0] : reg.events;
  let eventPaymentInstructions: string | null = null;
  if (reg.event_id) {
    const { data: evPay } = await untyped
      .from('events')
      .select('payment_instructions')
      .eq('id', reg.event_id)
      .maybeSingle();
    if (
      evPay &&
      typeof (evPay as { payment_instructions?: unknown }).payment_instructions === 'string'
    ) {
      eventPaymentInstructions = (evPay as { payment_instructions: string }).payment_instructions;
    }
  }
  const event: InvoiceEventSummary | null = rawEv
    ? {
        id: rawEv.id,
        slug: rawEv.slug,
        title: rawEv.title,
        start_date: rawEv.start_date,
        end_date: rawEv.end_date,
        location_name: rawEv.location_name,
        delivery_mode: rawEv.delivery_mode,
      }
    : null;

  // Check if an invoice already exists for this registration
  const { data: existing } = await untyped
    .from('invoices')
    .select('*')
    .eq('registration_id', registrationId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const normalized = normalizeInvoiceRecord(existing as Record<string, unknown>);
    const patch: Record<string, unknown> = {};

    // Keep invoice status synchronized when registration was settled online/waived
    if (
      (reg.payment_status === 'paid' || reg.payment_status === 'waived') &&
      normalized.status !== 'paid' &&
      normalized.status !== 'void'
    ) {
      patch.status = 'paid';
      patch.amount_paid = normalized.total_amount;
      patch.paid_at = normalized.paid_at || new Date().toISOString();
      if (reg.payment_provider) patch.payment_method = reg.payment_provider;
      if (reg.payment_reference && !normalized.payment_reference) {
        patch.payment_reference = reg.payment_reference;
      }
    }
    if (options.dueDate !== undefined && options.dueDate !== null) patch.due_date = options.dueDate;
    if (options.notes !== undefined && options.notes !== null) patch.notes = options.notes;
    if (options.billToTin !== undefined && options.billToTin !== null) {
      patch.bill_to_tin = options.billToTin;
    }
    if (options.billToAddress !== undefined && options.billToAddress !== null) {
      patch.bill_to_address = options.billToAddress;
    }
    if (options.poNumber !== undefined) patch.po_number = options.poNumber;
    if (options.poDocumentUrl !== undefined) patch.po_document_url = options.poDocumentUrl;
    if (options.paymentTerms !== undefined) patch.payment_terms = options.paymentTerms;
    if (options.poApprovalStatus !== undefined) patch.po_approval_status = options.poApprovalStatus;

    if (Object.keys(patch).length > 0) {
      const { data: synced, error: syncErr } = await untyped
        .from('invoices')
        .update(patch)
        .eq('id', normalized.id)
        .select('*')
        .single();
      if (!syncErr && synced) {
        return {
          invoice: normalizeInvoiceRecord(synced as Record<string, unknown>),
          created: false,
          event,
        };
      }
    }

    return { invoice: normalized, created: false, event };
  }

  const [{ data: attendees }, bankDetails, { data: latestTx }, site] = await Promise.all([
    supabase
      .from('registration_attendees')
      .select('full_name, email, ticket_qr_code')
      .eq('registration_id', registrationId)
      .order('created_at', { ascending: true }),
    loadBankSettlementDetails(),
    supabase
      .from('payment_transactions')
      .select('external_reference, provider_key, status')
      .eq('registration_id', registrationId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadInvoiceSiteSummary(),
  ]);

  let invoiceNumber = '';
  const { data: genNum } = await untyped.rpc('generate_invoice_number');
  if (typeof genNum === 'string' && genNum.trim()) {
    invoiceNumber = genNum.trim();
  } else if (reg.invoice_number && reg.invoice_number.trim()) {
    invoiceNumber = reg.invoice_number.trim();
  } else {
    const year = new Date().getUTCFullYear();
    invoiceNumber = `INV-TSL-${year}-${String(Date.now()).slice(-4)}`;
  }

  const eventTitle = event?.title || 'TSL Academy Executive Programme';
  const unitPrice = toNumber(reg.unit_price, 0);
  const participantCount = Math.max(1, toNumber(reg.participant_count, 1));
  const subtotal = Number((unitPrice * participantCount).toFixed(2));
  const discountTotal = toNumber(reg.discount_amount, 0);
  const regNetAmount = toNumber(reg.total_amount, Math.max(0, subtotal - discountTotal));

  // Compute Ghana GRA statutory levies & VAT breakdown based on live site_settings.tax_config
  const taxBreakdown = calculateGhanaGraTax(regNetAmount, site.tax_config);
  const taxRate = taxBreakdown.enabled ? taxBreakdown.effective_tax_rate : 0;
  const taxAmount = taxBreakdown.enabled ? taxBreakdown.total_tax : 0;
  const totalAmount = taxBreakdown.enabled ? taxBreakdown.gross_total : regNetAmount;

  const attendeeRows = attendees ?? [];
  const lineItems: InvoiceLineItem[] =
    attendeeRows.length > 0
      ? attendeeRows.map((a) => ({
          description: `${eventTitle} — Delegate Registration (${a.full_name})`,
          quantity: 1,
          unit_price: unitPrice,
          total: unitPrice,
          attendee_name: a.full_name,
          ticket_code: a.ticket_qr_code,
        }))
      : [
          {
            description: `${eventTitle} — ${participantCount} Delegate Seat(s)`,
            quantity: participantCount,
            unit_price: unitPrice,
            total: subtotal,
          },
        ];

  const isPaidOrWaived = reg.payment_status === 'paid' || reg.payment_status === 'waived';
  const isVoid = reg.status === 'cancelled' || reg.payment_status === 'refunded';
  const status: InvoiceRecord['status'] = isVoid
    ? 'void'
    : isPaidOrWaived
      ? 'paid'
      : 'issued';

  const resolvedTerms: 'immediate' | 'net_15' | 'net_30' =
    options.paymentTerms ??
    (reg.payment_terms === 'net_15' || reg.payment_terms === 'net_30'
      ? reg.payment_terms
      : 'immediate');
  const resolvedPoNumber =
    options.poNumber !== undefined ? options.poNumber : reg.po_number ?? null;
  const resolvedPoUrl =
    options.poDocumentUrl !== undefined ? options.poDocumentUrl : reg.po_document_url ?? null;
  const resolvedPoStatus: 'not_required' | 'pending_review' | 'approved' | 'rejected' =
    options.poApprovalStatus ??
    (resolvedPoNumber || resolvedTerms !== 'immediate' ? 'pending_review' : 'not_required');

  const defaultDue = (() => {
    if (options.dueDate) return options.dueDate;
    if (resolvedTerms === 'net_15') {
      return new Date(Date.now() + 15 * 86400e3).toISOString().slice(0, 10);
    }
    if (resolvedTerms === 'net_30') {
      return new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10);
    }
    const base = event?.start_date ? new Date(event.start_date) : new Date(Date.now() + 7 * 86400e3);
    if (Number.isNaN(base.getTime()) || base.getTime() < Date.now()) {
      return new Date(Date.now() + 7 * 86400e3).toISOString().slice(0, 10);
    }
    return base.toISOString().slice(0, 10);
  })();

  const promoSuffix =
    reg.promo_code && toNumber(reg.promo_discount_amount, 0) > 0
      ? ` Promo code ${reg.promo_code} applied (-${formatMoney(reg.promo_discount_amount, reg.currency)}).`
      : '';

  const eventNotes =
    options.notes ??
    eventPaymentInstructions ??
    (discountTotal > 0
      ? `Includes applicable early-bird, group, or voucher discount of ${formatMoney(discountTotal, reg.currency)}.${promoSuffix}`
      : null);

  const insertPayload = {
    invoice_number: invoiceNumber,
    registration_id: reg.id,
    event_id: reg.event_id,
    bill_to_name: reg.primary_contact_name,
    bill_to_email: reg.primary_contact_email,
    bill_to_phone: reg.primary_contact_phone,
    bill_to_organization: reg.organization,
    bill_to_address: options.billToAddress ?? null,
    bill_to_tin: options.billToTin ?? null,
    currency: (reg.currency || 'GHS').toUpperCase(),
    line_items: lineItems,
    subtotal,
    discount_total: discountTotal,
    tax_rate: taxRate,
    tax_amount: taxAmount,
    tax_breakdown: taxBreakdown,
    total_amount: totalAmount,
    amount_paid: isPaidOrWaived ? totalAmount : 0,
    status,
    payment_method: reg.payment_provider || latestTx?.provider_key || null,
    payment_reference: latestTx?.external_reference || reg.payment_reference || reg.registration_code,
    po_number: resolvedPoNumber,
    po_document_url: resolvedPoUrl,
    payment_terms: resolvedTerms,
    po_approval_status: resolvedPoStatus,
    due_date: defaultDue,
    issued_at: reg.created_at || new Date().toISOString(),
    paid_at: isPaidOrWaived ? new Date().toISOString() : null,
    notes: eventNotes,
    bank_details: bankDetails,
    created_by: options.createdBy ?? null,
  };

  const { data: inserted, error: insErr } = await untyped
    .from('invoices')
    .insert(insertPayload)
    .select('*')
    .single();

  if (insErr || !inserted) {
    throw new Error(insErr?.message || 'Unable to generate invoice record.');
  }

  // Keep event_registrations.invoice_number aligned when blank or non-standard
  if (!reg.invoice_number || !reg.invoice_number.startsWith('INV-TSL-')) {
    await supabase
      .from('event_registrations')
      .update({ invoice_number: invoiceNumber })
      .eq('id', reg.id);
  }

  return {
    invoice: normalizeInvoiceRecord(inserted as Record<string, unknown>),
    created: true,
    event,
  };
}

function renderGraTaxRowsHtml(invoice: InvoiceRecord): string {
  const tb = invoice.tax_breakdown as Partial<GhanaTaxBreakdown>;
  if (tb && tb.enabled && toNumber(tb.total_tax, 0) > 0) {
    const lines: string[] = [];
    if (toNumber(tb.nhil_amount, 0) > 0) {
      lines.push(
        `<tr><td style="padding:3px 0;color:#475569">NHIL (${toNumber(tb.nhil_rate, 2.5)}%)</td><td style="padding:3px 0;text-align:right">${escapeHtml(formatMoney(tb.nhil_amount, invoice.currency))}</td></tr>`
      );
    }
    if (toNumber(tb.getfund_amount, 0) > 0) {
      lines.push(
        `<tr><td style="padding:3px 0;color:#475569">GETFund Levy (${toNumber(tb.getfund_rate, 2.5)}%)</td><td style="padding:3px 0;text-align:right">${escapeHtml(formatMoney(tb.getfund_amount, invoice.currency))}</td></tr>`
      );
    }
    if (toNumber(tb.covid_levy_amount, 0) > 0) {
      lines.push(
        `<tr><td style="padding:3px 0;color:#475569">COVID-19 Health Levy (${toNumber(tb.covid_levy_rate, 1)}%)</td><td style="padding:3px 0;text-align:right">${escapeHtml(formatMoney(tb.covid_levy_amount, invoice.currency))}</td></tr>`
      );
    }
    if (toNumber(tb.vat_amount, 0) > 0) {
      lines.push(
        `<tr><td style="padding:3px 0;color:#475569">VAT (${toNumber(tb.vat_rate, 15)}%)</td><td style="padding:3px 0;text-align:right">${escapeHtml(formatMoney(tb.vat_amount, invoice.currency))}</td></tr>`
      );
    }
    if (lines.length > 0) return lines.join('');
  }
  if (invoice.tax_amount > 0) {
    return `<tr><td style="padding:4px 0;color:#475569">Tax (${invoice.tax_rate}%)</td><td style="padding:4px 0;text-align:right">${escapeHtml(formatMoney(invoice.tax_amount, invoice.currency))}</td></tr>`;
  }
  return '';
}

export function renderPremiumInvoiceHtml(options: {
  invoice: InvoiceRecord;
  event: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  payments?: InvoicePaymentRecord[];
  creditNotes?: InvoiceCreditNoteRecord[];
  introHtml?: string;
  siteUrl?: string;
}): string {
  const { invoice, event, site, payments = [], creditNotes = [] } = options;
  const siteUrl = options.siteUrl || getSiteUrl();
  const balanceDue = Math.max(0, invoice.total_amount - invoice.amount_paid);
  const statusMap: Record<
    InvoiceRecord['status'],
    { label: string; bg: string; color: string; border: string }
  > = {
    paid: { label: 'PAID', bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
    issued: { label: 'PROFORMA — PAYMENT DUE', bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
    partially_paid: { label: 'PARTIALLY PAID', bg: '#EFF6FF', color: '#1E40AF', border: '#BFDBFE' },
    overdue: { label: 'OVERDUE', bg: '#FEF2F2', color: '#991B1B', border: '#FECACA' },
    void: { label: 'VOID', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
    draft: { label: 'DRAFT', bg: '#F8FAFC', color: '#334155', border: '#CBD5E1' },
  };
  const badge = statusMap[invoice.status] || statusMap.issued;
  const issuedDate = new Date(invoice.issued_at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Accra',
  });

  const rowsHtml = invoice.line_items
    .map(
      (item, idx) => `
      <tr style="border-bottom:1px solid #E2E8F0;background:${idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF'}">
        <td style="padding:10px 12px;font-size:13px;color:#0F172A">
          <strong>${escapeHtml(item.description)}</strong>
          ${item.ticket_code ? `<div style="font-size:11px;color:#64748B;margin-top:2px">Ticket Ref: ${escapeHtml(item.ticket_code)}</div>` : ''}
        </td>
        <td style="padding:10px 12px;font-size:13px;color:#334155;text-align:center">${item.quantity}</td>
        <td style="padding:10px 12px;font-size:13px;color:#334155;text-align:right">${escapeHtml(formatMoney(item.unit_price, invoice.currency))}</td>
        <td style="padding:10px 12px;font-size:13px;color:#0F172A;font-weight:600;text-align:right">${escapeHtml(formatMoney(item.total, invoice.currency))}</td>
      </tr>`
    )
    .join('');

  const paymentsBlock =
    payments.length > 0
      ? `
      <div style="margin-top:18px">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0C6460;margin-bottom:6px">Recorded Installments &amp; Payments</div>
        <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;font-size:12px">
          <thead>
            <tr style="background:#F8FAFC;border-bottom:1px solid #CBD5E1">
              <th style="padding:7px 10px;text-align:left;color:#475569">Date</th>
              <th style="padding:7px 10px;text-align:left;color:#475569">Method</th>
              <th style="padding:7px 10px;text-align:left;color:#475569">Reference</th>
              <th style="padding:7px 10px;text-align:right;color:#475569">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${payments
              .map(
                (p) => `
              <tr style="border-bottom:1px solid #E2E8F0">
                <td style="padding:7px 10px;color:#334155">${escapeHtml(new Date(p.received_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' }))}</td>
                <td style="padding:7px 10px;color:#334155;text-transform:capitalize">${escapeHtml(p.payment_method.replace(/_/g, ' '))}</td>
                <td style="padding:7px 10px;color:#475569;font-family:monospace">${escapeHtml(p.reference || '—')}</td>
                <td style="padding:7px 10px;text-align:right;font-weight:600;color:#065F46">${escapeHtml(formatMoney(p.amount, p.currency))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      : '';

  const creditNotesBlock =
    creditNotes.length > 0
      ? `
      <div style="margin-top:16px">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#991B1B;margin-bottom:6px">Credit Notes &amp; Refund Adjustments</div>
        <table style="width:100%;border-collapse:collapse;border:1px solid #FECACA;font-size:12px">
          <thead>
            <tr style="background:#FEF2F2;border-bottom:1px solid #FECACA">
              <th style="padding:7px 10px;text-align:left;color:#7F1D1D">Credit Note</th>
              <th style="padding:7px 10px;text-align:left;color:#7F1D1D">Reason</th>
              <th style="padding:7px 10px;text-align:left;color:#7F1D1D">Status</th>
              <th style="padding:7px 10px;text-align:right;color:#7F1D1D">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${creditNotes
              .map(
                (cn) => `
              <tr style="border-bottom:1px solid #FEE2E2">
                <td style="padding:7px 10px;font-family:monospace;font-weight:600;color:#7F1D1D">${escapeHtml(cn.credit_note_number)}</td>
                <td style="padding:7px 10px;color:#334155">${escapeHtml(cn.reason)}</td>
                <td style="padding:7px 10px;text-transform:uppercase;font-size:11px;color:#475569">${escapeHtml(cn.status)}</td>
                <td style="padding:7px 10px;text-align:right;font-weight:600;color:#991B1B">-${escapeHtml(formatMoney(cn.amount, cn.currency))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      : '';

  const resolvedAcct = resolveSettlementAccountForCurrency(
    site.settlement_accounts_config,
    invoice.currency
  );
  const bank = invoice.bank_details || {};
  const bankName = resolvedAcct.bank_name || bank.bank_name || '';
  const accountName = resolvedAcct.account_name || bank.account_name || '';
  const accountNumber = resolvedAcct.account_number || bank.account_number || '';
  const branch = resolvedAcct.branch || bank.branch || '';
  const swiftCode = resolvedAcct.swift_code || bank.swift_code || '';
  const momoDisplay = resolvedAcct.momo_number
    ? `${resolvedAcct.momo_network ? `${resolvedAcct.momo_network}: ` : ''}${resolvedAcct.momo_number}${resolvedAcct.momo_merchant_id ? ` (Merchant ID: ${resolvedAcct.momo_merchant_id})` : ''}`
    : bank.momo_number || '';

  const hasBank = Boolean(bankName || accountNumber || accountName || momoDisplay);
  const bankBlock =
    invoice.status !== 'paid' && hasBank
      ? `
      <div style="margin-top:20px;padding:16px;background:#F3F6F4;border:1px solid #D1DDD6;border-radius:8px">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0C6460;margin-bottom:8px">${escapeHtml(resolvedAcct.label || 'Bank Transfer & Settlement Details')} (${escapeHtml(resolvedAcct.currency || invoice.currency)})</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;color:#1E293B">
          ${bankName ? `<tr><td style="padding:3px 0;color:#475569;width:36%">Bank Name</td><td style="padding:3px 0;font-weight:600">${escapeHtml(bankName)}</td></tr>` : ''}
          ${accountName ? `<tr><td style="padding:3px 0;color:#475569">Account Name</td><td style="padding:3px 0;font-weight:600">${escapeHtml(accountName)}</td></tr>` : ''}
          ${accountNumber ? `<tr><td style="padding:3px 0;color:#475569">Account Number</td><td style="padding:3px 0;font-weight:600">${escapeHtml(accountNumber)}</td></tr>` : ''}
          ${branch ? `<tr><td style="padding:3px 0;color:#475569">Branch</td><td style="padding:3px 0">${escapeHtml(branch)}</td></tr>` : ''}
          ${swiftCode ? `<tr><td style="padding:3px 0;color:#475569">SWIFT / BIC</td><td style="padding:3px 0">${escapeHtml(swiftCode)}</td></tr>` : ''}
          ${momoDisplay ? `<tr><td style="padding:3px 0;color:#475569">Mobile Money</td><td style="padding:3px 0;font-weight:600">${escapeHtml(momoDisplay)}</td></tr>` : ''}
          <tr><td style="padding:3px 0;color:#475569">Payment Reference</td><td style="padding:3px 0;font-weight:700;color:#0C6460">${escapeHtml(invoice.invoice_number)}</td></tr>
        </table>
        ${bank.instructions ? `<p style="margin:8px 0 0;font-size:12px;color:#475569">${escapeHtml(bank.instructions)}</p>` : ''}
      </div>`
      : '';

  const policySummary = site.refund_policy?.policy_summary || '';
  const policyBlock = policySummary
    ? `
      <div style="margin-top:18px;padding:12px 14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;font-size:11px;color:#475569;line-height:1.5">
        <div style="font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#334155;margin-bottom:4px">Refund &amp; Payment Dispute Policy</div>
        <div>${escapeHtml(policySummary)}</div>
        <div style="margin-top:6px">Experiencing a payment deduction or billing issue? <a href="${escapeHtml(siteUrl)}/my-pass?tab=dispute" style="color:#0C6460;font-weight:600">Submit or track a Payment Challenge</a>.</div>
      </div>`
    : '';

  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:680px;margin:0 auto;color:#0F172A;line-height:1.55;background:#FFFFFF;border:1px solid #DDE5E1;border-radius:10px;overflow:hidden">
    <div style="background:#0C6460;color:#FFFFFF;padding:24px 28px">
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="vertical-align:middle">
            ${site.logo_url ? `<img src="${escapeHtml(site.logo_url)}" alt="${escapeHtml(site.org_name)}" style="height:36px;background:#FFFFFF;padding:4px 8px;border-radius:6px;display:inline-block;vertical-align:middle;margin-right:12px" />` : ''}
            <span style="font-size:18px;font-weight:700;vertical-align:middle">${escapeHtml(site.org_name)}</span>
            ${site.org_tin ? `<div style="font-size:11px;color:#D1FAE5;margin-top:4px">GRA TIN: ${escapeHtml(site.org_tin)}</div>` : ''}
          </td>
          <td style="text-align:right;vertical-align:middle">
            <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#A7F3D0">Official Invoice</div>
            <div style="font-size:18px;font-weight:700;margin-top:2px">${escapeHtml(invoice.invoice_number)}</div>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:24px 28px">
      ${options.introHtml ? `<div style="margin-bottom:18px;font-size:14px;color:#334155">${options.introHtml}</div>` : ''}

      <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
        <tr>
          <td style="vertical-align:top;width:55%">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;margin-bottom:4px">Billed To</div>
            <div style="font-size:15px;font-weight:700;color:#0F172A">${escapeHtml(invoice.bill_to_name)}</div>
            ${invoice.bill_to_organization ? `<div style="font-size:13px;color:#334155">${escapeHtml(invoice.bill_to_organization)}</div>` : ''}
            ${invoice.bill_to_email ? `<div style="font-size:13px;color:#475569">${escapeHtml(invoice.bill_to_email)}</div>` : ''}
            ${invoice.bill_to_phone ? `<div style="font-size:13px;color:#475569">${escapeHtml(invoice.bill_to_phone)}</div>` : ''}
            ${invoice.bill_to_tin ? `<div style="font-size:12px;color:#64748B;margin-top:3px">TIN: ${escapeHtml(invoice.bill_to_tin)}</div>` : ''}
          </td>
          <td style="vertical-align:top;text-align:right;width:45%">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.05em;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border}">${badge.label}</span>
            <div style="font-size:12px;color:#475569;margin-top:10px">Issued: <strong>${escapeHtml(issuedDate)}</strong></div>
            ${invoice.due_date ? `<div style="font-size:12px;color:#475569;margin-top:2px">Due Date: <strong>${escapeHtml(invoice.due_date)}</strong></div>` : ''}
            ${invoice.payment_terms && invoice.payment_terms !== 'immediate' ? `<div style="font-size:12px;color:#475569;margin-top:2px">Terms: <strong>${escapeHtml(invoice.payment_terms === 'net_15' ? 'Net-15' : 'Net-30')}</strong></div>` : ''}
            ${invoice.po_number ? `<div style="font-size:12px;color:#475569;margin-top:2px">PO Number: <strong>${escapeHtml(invoice.po_number)}</strong>${invoice.po_approval_status && invoice.po_approval_status !== 'not_required' ? ` (${escapeHtml(invoice.po_approval_status.replace(/_/g, ' '))})` : ''}</div>` : ''}
            ${invoice.payment_reference ? `<div style="font-size:12px;color:#475569;margin-top:2px">Ref: <strong>${escapeHtml(invoice.payment_reference)}</strong></div>` : ''}
          </td>
        </tr>
      </table>

      ${event ? `<div style="padding:10px 14px;background:#F8FAFC;border-left:3px solid #0C6460;margin-bottom:18px;font-size:13px;color:#1E293B"><strong>Programme / Event:</strong> ${escapeHtml(event.title)}${event.location_name ? ` · ${escapeHtml(event.location_name)}` : ''}</div>` : ''}

      <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;border-radius:6px;overflow:hidden">
        <thead>
          <tr style="background:#F1F5F9;border-bottom:1px solid #CBD5E1">
            <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;text-align:left">Description</th>
            <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;text-align:center">Qty</th>
            <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;text-align:right">Unit Price</th>
            <th style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#475569;text-align:right">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-top:14px">
        <tr>
          <td style="width:52%"></td>
          <td style="width:48%">
            <table style="width:100%;border-collapse:collapse;font-size:13px">
              <tr><td style="padding:4px 0;color:#475569">Subtotal</td><td style="padding:4px 0;text-align:right">${escapeHtml(formatMoney(invoice.subtotal, invoice.currency))}</td></tr>
              ${invoice.discount_total > 0 ? `<tr><td style="padding:4px 0;color:#065F46">Group / Early-Bird / Voucher Discount</td><td style="padding:4px 0;text-align:right;color:#065F46">-${escapeHtml(formatMoney(invoice.discount_total, invoice.currency))}</td></tr>` : ''}
              ${renderGraTaxRowsHtml(invoice)}
              <tr style="border-top:2px solid #0C6460"><td style="padding:8px 0 4px;font-weight:700;font-size:15px">Total Amount</td><td style="padding:8px 0 4px;text-align:right;font-weight:700;font-size:15px;color:#0C6460">${escapeHtml(formatMoney(invoice.total_amount, invoice.currency))}</td></tr>
              <tr><td style="padding:3px 0;color:#475569">Amount Paid</td><td style="padding:3px 0;text-align:right">${escapeHtml(formatMoney(invoice.amount_paid, invoice.currency))}</td></tr>
              <tr><td style="padding:3px 0;font-weight:700">Balance Due</td><td style="padding:3px 0;text-align:right;font-weight:700">${escapeHtml(formatMoney(balanceDue, invoice.currency))}</td></tr>
            </table>
          </td>
        </tr>
      </table>

      ${paymentsBlock}
      ${creditNotesBlock}
      ${bankBlock}

      ${invoice.notes ? `<p style="margin-top:16px;font-size:12px;color:#475569"><strong>Notes:</strong> ${escapeHtml(invoice.notes)}</p>` : ''}

      ${policyBlock}

      <div style="margin-top:24px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B">
        <strong>${escapeHtml(site.org_name)}</strong>${site.org_tin ? ` · TIN: ${escapeHtml(site.org_tin)}` : ''}${site.address ? ` · ${escapeHtml(site.address)}` : ''}${site.ghana_post_gps ? ` · GhanaPostGPS: ${escapeHtml(site.ghana_post_gps)}` : ''}${site.email ? ` · ${escapeHtml(site.email)}` : ''}${site.phone ? ` · ${escapeHtml(site.phone)}` : ''}<br/>
        <a href="${escapeHtml(siteUrl)}" style="color:#0C6460;text-decoration:none">${escapeHtml(siteUrl)}</a>
      </div>
    </div>
  </div>`;
}

export function renderPremiumInvoiceText(options: {
  invoice: InvoiceRecord;
  event: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  payments?: InvoicePaymentRecord[];
  creditNotes?: InvoiceCreditNoteRecord[];
  siteUrl?: string;
}): string {
  const { invoice, event, site, payments = [], creditNotes = [] } = options;
  const siteUrl = options.siteUrl || getSiteUrl();
  const balanceDue = Math.max(0, invoice.total_amount - invoice.amount_paid);
  const tb = invoice.tax_breakdown as Partial<GhanaTaxBreakdown>;
  const lines = [
    `${site.org_name}${site.org_tin ? ` (GRA TIN: ${site.org_tin})` : ''} — Official Invoice ${invoice.invoice_number}`,
    `Status: ${invoice.status.toUpperCase()}`,
    `Billed To: ${invoice.bill_to_name}${invoice.bill_to_organization ? ` (${invoice.bill_to_organization})` : ''}`,
    event ? `Programme / Event: ${event.title}` : '',
    invoice.due_date ? `Due Date: ${invoice.due_date}` : '',
    invoice.payment_terms && invoice.payment_terms !== 'immediate'
      ? `Payment Terms: ${invoice.payment_terms === 'net_15' ? 'Net-15' : 'Net-30'}`
      : '',
    invoice.po_number
      ? `Purchase Order: ${invoice.po_number}${invoice.po_approval_status && invoice.po_approval_status !== 'not_required' ? ` (${invoice.po_approval_status})` : ''}`
      : '',
    '',
    'Itemized Breakdown:',
    ...invoice.line_items.map(
      (i) =>
        `- ${i.description} x${i.quantity} @ ${formatMoney(i.unit_price, invoice.currency)} = ${formatMoney(i.total, invoice.currency)}`
    ),
    '',
    `Subtotal: ${formatMoney(invoice.subtotal, invoice.currency)}`,
    invoice.discount_total > 0
      ? `Discount: -${formatMoney(invoice.discount_total, invoice.currency)}`
      : '',
    ...(tb && tb.enabled && toNumber(tb.total_tax, 0) > 0
      ? [
          toNumber(tb.nhil_amount, 0) > 0
            ? `NHIL (${toNumber(tb.nhil_rate, 2.5)}%): ${formatMoney(tb.nhil_amount, invoice.currency)}`
            : '',
          toNumber(tb.getfund_amount, 0) > 0
            ? `GETFund (${toNumber(tb.getfund_rate, 2.5)}%): ${formatMoney(tb.getfund_amount, invoice.currency)}`
            : '',
          toNumber(tb.covid_levy_amount, 0) > 0
            ? `COVID-19 Levy (${toNumber(tb.covid_levy_rate, 1)}%): ${formatMoney(tb.covid_levy_amount, invoice.currency)}`
            : '',
          toNumber(tb.vat_amount, 0) > 0
            ? `VAT (${toNumber(tb.vat_rate, 15)}%): ${formatMoney(tb.vat_amount, invoice.currency)}`
            : '',
        ]
      : invoice.tax_amount > 0
        ? [`Tax (${invoice.tax_rate}%): ${formatMoney(invoice.tax_amount, invoice.currency)}`]
        : []),
    `Total Amount: ${formatMoney(invoice.total_amount, invoice.currency)}`,
    `Amount Paid: ${formatMoney(invoice.amount_paid, invoice.currency)}`,
    `Balance Due: ${formatMoney(balanceDue, invoice.currency)}`,
    invoice.payment_reference ? `Payment Reference: ${invoice.payment_reference}` : '',
    ...(payments.length > 0
      ? [
          '',
          'Recorded Installments:',
          ...payments.map(
            (p) =>
              `- ${p.received_at.slice(0, 10)} | ${p.payment_method} | ${p.reference || 'N/A'} | ${formatMoney(p.amount, p.currency)}`
          ),
        ]
      : []),
    ...(creditNotes.length > 0
      ? [
          '',
          'Credit Notes / Refunds:',
          ...creditNotes.map(
            (cn) =>
              `- ${cn.credit_note_number} (${cn.status}): -${formatMoney(cn.amount, cn.currency)} — ${cn.reason}`
          ),
        ]
      : []),
    '',
    site.refund_policy?.policy_summary
      ? `Refund & Payment Dispute Policy: ${site.refund_policy.policy_summary}\nReport or track a payment challenge: ${siteUrl}/my-pass?tab=dispute`
      : '',
    '',
    [
      site.org_name,
      site.org_tin ? `TIN: ${site.org_tin}` : '',
      site.address || '',
      site.ghana_post_gps ? `GhanaPostGPS: ${site.ghana_post_gps}` : '',
      site.email || '',
      site.phone || '',
      siteUrl,
    ]
      .filter(Boolean)
      .join(' | '),
  ];
  return lines.filter(Boolean).join('\n');
}

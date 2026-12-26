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
import {
  asStringRecord,
  escapeHtml,
  escapeLikeExact,
  formatMoney,
  getAdminSupabase,
  getSiteUrl,
} from './supabase';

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

export type PaymentReceiptSource =
  | 'gateway'
  | 'bank_transfer'
  | 'mobile_money'
  | 'manual_support'
  | 'cash'
  | 'cheque'
  | 'waived';

export interface PaymentReceiptRecord {
  id: string;
  receipt_number: string;
  invoice_id: string | null;
  registration_id: string | null;
  event_id: string | null;
  invoice_payment_id: string | null;
  receipt_source: PaymentReceiptSource;
  payer_name: string;
  payer_email: string | null;
  payer_phone: string | null;
  payer_organization: string | null;
  payer_tin: string | null;
  currency: string;
  amount_paid: number;
  tax_amount: number;
  tax_breakdown: GhanaTaxBreakdown | Record<string, unknown>;
  line_items: InvoiceLineItem[];
  payment_method: string;
  gateway_provider: string | null;
  gateway_reference: string | null;
  payment_date: string;
  issued_at: string;
  issued_by: string | null;
  issued_by_name: string | null;
  support_reason: string | null;
  reprint_count: number;
  last_downloaded_at: string | null;
  status: 'issued' | 'void';
  void_reason: string | null;
  voided_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnrichedReceiptRecord extends PaymentReceiptRecord {
  invoice_number: string | null;
  registration_code: string | null;
  event_title: string | null;
  event_dates: string | null;
  event_location: string | null;
  org_tin?: string | null;
}

export interface ResolvedDelegateRegistration {
  registration: Record<string, unknown> & {
    id: string;
    event_id: string;
    registration_code: string;
    primary_contact_name: string;
    primary_contact_email: string;
    primary_contact_phone: string | null;
    organization: string | null;
    status: string;
    payment_status: string;
    payment_provider: string | null;
    payment_reference: string | null;
    total_amount: number;
    currency: string;
  };
  matched_by: 'registration_code' | 'ticket_code' | 'invoice_number' | 'receipt_number';
  matched_attendee_id?: string | null;
  matched_invoice_id?: string | null;
  matched_receipt_id?: string | null;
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

const RECEIPT_SOURCE_SET = new Set<PaymentReceiptSource>([
  'gateway',
  'bank_transfer',
  'mobile_money',
  'manual_support',
  'cash',
  'cheque',
  'waived',
]);

export function deriveReceiptSource(
  method: string | null | undefined,
  paymentStatus?: string | null
): PaymentReceiptSource {
  const m = (method || '').trim().toLowerCase();
  if (paymentStatus === 'waived' || m === 'waived' || m === 'free_registration') {
    return 'waived';
  }
  if (m === 'paystack' || m === 'stripe' || m === 'flutterwave' || m === 'hubtel' || m === 'gateway') {
    return 'gateway';
  }
  if (m === 'bank_transfer' || m === 'bank' || m === 'wire') {
    return 'bank_transfer';
  }
  if (m === 'mobile_money' || m === 'momo' || m === 'mtn_momo' || m === 'telecel_cash') {
    return 'mobile_money';
  }
  if (m === 'cash') return 'cash';
  if (m === 'cheque' || m === 'check') return 'cheque';
  return 'manual_support';
}

export function normalizeReceiptRecord(raw: Record<string, unknown>): PaymentReceiptRecord {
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

  const rawSource = String(raw.receipt_source ?? 'gateway') as PaymentReceiptSource;
  const receiptSource: PaymentReceiptSource = RECEIPT_SOURCE_SET.has(rawSource)
    ? rawSource
    : 'manual_support';

  const nowIso = new Date().toISOString();
  return {
    id: String(raw.id),
    receipt_number: String(raw.receipt_number ?? ''),
    invoice_id: raw.invoice_id ? String(raw.invoice_id) : null,
    registration_id: raw.registration_id ? String(raw.registration_id) : null,
    event_id: raw.event_id ? String(raw.event_id) : null,
    invoice_payment_id: raw.invoice_payment_id ? String(raw.invoice_payment_id) : null,
    receipt_source: receiptSource,
    payer_name: String(raw.payer_name ?? ''),
    payer_email: raw.payer_email ? String(raw.payer_email) : null,
    payer_phone: raw.payer_phone ? String(raw.payer_phone) : null,
    payer_organization: raw.payer_organization ? String(raw.payer_organization) : null,
    payer_tin: raw.payer_tin ? String(raw.payer_tin) : null,
    currency: String(raw.currency ?? 'GHS').toUpperCase(),
    amount_paid: toNumber(raw.amount_paid, 0),
    tax_amount: toNumber(raw.tax_amount, 0),
    tax_breakdown: parseTaxBreakdown(raw.tax_breakdown),
    line_items: lineItems,
    payment_method: String(raw.payment_method ?? 'paystack'),
    gateway_provider: raw.gateway_provider ? String(raw.gateway_provider) : null,
    gateway_reference: raw.gateway_reference ? String(raw.gateway_reference) : null,
    payment_date: String(raw.payment_date ?? raw.issued_at ?? nowIso),
    issued_at: String(raw.issued_at ?? nowIso),
    issued_by: raw.issued_by ? String(raw.issued_by) : null,
    issued_by_name: raw.issued_by_name ? String(raw.issued_by_name) : null,
    support_reason: raw.support_reason ? String(raw.support_reason) : null,
    reprint_count: Math.max(0, Math.floor(toNumber(raw.reprint_count, 0))),
    last_downloaded_at: raw.last_downloaded_at ? String(raw.last_downloaded_at) : null,
    status: raw.status === 'void' ? 'void' : 'issued',
    void_reason: raw.void_reason ? String(raw.void_reason) : null,
    voided_at: raw.voided_at ? String(raw.voided_at) : null,
    notes: raw.notes ? String(raw.notes) : null,
    created_at: String(raw.created_at ?? nowIso),
    updated_at: String(raw.updated_at ?? nowIso),
  };
}

export function formatReceiptEventDates(event: InvoiceEventSummary | null | undefined): string | null {
  if (!event?.start_date) return null;
  const start = new Date(event.start_date);
  if (Number.isNaN(start.getTime())) return null;
  const startStr = start.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Accra',
  });
  if (event.end_date) {
    const end = new Date(event.end_date);
    if (!Number.isNaN(end.getTime())) {
      const endStr = end.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Africa/Accra',
      });
      if (endStr !== startStr) return `${startStr} - ${endStr}`;
    }
  }
  return startStr;
}

export function enrichReceiptForUi(
  receipt: PaymentReceiptRecord,
  context: {
    invoiceNumber?: string | null;
    registrationCode?: string | null;
    event?: InvoiceEventSummary | null;
    site?: InvoiceSiteSummary | null;
    publicSanitized?: boolean;
  } = {}
): EnrichedReceiptRecord {
  const enriched: EnrichedReceiptRecord = {
    ...receipt,
    ...(context.publicSanitized ? { issued_by: null } : {}),
    invoice_number: context.invoiceNumber ?? null,
    registration_code: context.registrationCode ?? null,
    event_title: context.event?.title ?? null,
    event_dates: formatReceiptEventDates(context.event),
    event_location:
      context.event?.location_name ??
      (context.event?.delivery_mode === 'virtual' ? 'Online' : null),
    ...(context.site?.org_tin ? { org_tin: context.site.org_tin } : {}),
  };
  return enriched;
}

const ONES_WORDS = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS_WORDS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function integerToWords(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return 'Zero';
  const whole = Math.floor(n);

  const convertUnderThousand = (num: number): string => {
    const parts: string[] = [];
    const hundreds = Math.floor(num / 100);
    const rem = num % 100;
    if (hundreds > 0) parts.push(`${ONES_WORDS[hundreds]} Hundred`);
    if (rem > 0) {
      if (rem < 20) {
        parts.push(ONES_WORDS[rem]);
      } else {
        const tens = Math.floor(rem / 10);
        const ones = rem % 10;
        parts.push(ones > 0 ? `${TENS_WORDS[tens]}-${ONES_WORDS[ones]}` : TENS_WORDS[tens]);
      }
    }
    return parts.join(' ');
  };

  const scales = ['', 'Thousand', 'Million', 'Billion'];
  const groups: string[] = [];
  let remaining = whole;
  let scaleIdx = 0;

  while (remaining > 0 && scaleIdx < scales.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const chunkWords = convertUnderThousand(chunk);
      groups.unshift(scales[scaleIdx] ? `${chunkWords} ${scales[scaleIdx]}` : chunkWords);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }

  return groups.join(' ') || 'Zero';
}

export function amountToWords(amount: number, currency = 'GHS'): string {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const roundedCents = Math.round(safeAmount * 100);
  const major = Math.floor(roundedCents / 100);
  const minor = roundedCents % 100;

  const cur = (currency || 'GHS').trim().toUpperCase();
  const unitMap: Record<
    string,
    { majorSingular: string; majorPlural: string; minorSingular: string; minorPlural: string }
  > = {
    GHS: {
      majorSingular: 'Ghana Cedi',
      majorPlural: 'Ghana Cedis',
      minorSingular: 'Pesewa',
      minorPlural: 'Pesewas',
    },
    USD: {
      majorSingular: 'US Dollar',
      majorPlural: 'US Dollars',
      minorSingular: 'Cent',
      minorPlural: 'Cents',
    },
    EUR: {
      majorSingular: 'Euro',
      majorPlural: 'Euros',
      minorSingular: 'Cent',
      minorPlural: 'Cents',
    },
    GBP: {
      majorSingular: 'Pound Sterling',
      majorPlural: 'Pounds Sterling',
      minorSingular: 'Penny',
      minorPlural: 'Pence',
    },
  };

  const units = unitMap[cur] ?? {
    majorSingular: cur,
    majorPlural: cur,
    minorSingular: 'Cent',
    minorPlural: 'Cents',
  };

  const majorLabel = major === 1 ? units.majorSingular : units.majorPlural;
  const majorWords = `${integerToWords(major)} ${majorLabel}`;

  if (minor === 0) {
    return `${majorWords} Only`;
  }

  const minorLabel = minor === 1 ? units.minorSingular : units.minorPlural;
  return `${majorWords} and ${integerToWords(minor)} ${minorLabel} Only`;
}

/**
 * Resolves a registration from ANY official TSL reference code:
 *   1. `event_registrations.registration_code` (`TSL-REG-...`)
 *   2. `registration_attendees.ticket_qr_code` (`TSL-TKT-...`)
 *   3. `invoices.invoice_number` (`INV-TSL-...` / `TSL-INV-...`) or `event_registrations.invoice_number`
 *   4. `payment_receipts.receipt_number` (`TSL-RCP-...`)
 *
 * Ownership check: `email` (case-insensitive) must match EITHER
 * `event_registrations.primary_contact_email` OR any `registration_attendees.email`
 * belonging to the resolved registration.
 */
export async function resolveRegistrationForCodeAndEmail(
  rawCode: string,
  rawEmail: string
): Promise<ResolvedDelegateRegistration | null> {
  const cleanCode = rawCode.trim();
  const normalizedEmail = rawEmail.trim().toLowerCase();
  if (!cleanCode || !normalizedEmail) return null;

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const exactPattern = escapeLikeExact(cleanCode);

  let registrationId: string | null = null;
  let matchedBy: ResolvedDelegateRegistration['matched_by'] = 'registration_code';
  let matchedAttendeeId: string | null = null;
  let matchedInvoiceId: string | null = null;
  let matchedReceiptId: string | null = null;

  // 1. Direct match on registration_code (TSL-REG-...)
  const { data: directReg } = await supabase
    .from('event_registrations')
    .select('*')
    .ilike('registration_code', exactPattern)
    .limit(1)
    .maybeSingle();

  let regRow: Record<string, unknown> | null = directReg
    ? (directReg as unknown as Record<string, unknown>)
    : null;

  if (regRow) {
    registrationId = String(regRow.id);
    matchedBy = 'registration_code';
  }

  // 2. Match on registration_attendees.ticket_qr_code (TSL-TKT-...)
  if (!registrationId) {
    const { data: attendeeRow } = await supabase
      .from('registration_attendees')
      .select('id, registration_id')
      .ilike('ticket_qr_code', exactPattern)
      .limit(1)
      .maybeSingle();

    if (attendeeRow?.registration_id) {
      registrationId = attendeeRow.registration_id;
      matchedAttendeeId = attendeeRow.id;
      matchedBy = 'ticket_code';
    }
  }

  // 3. Match on invoices.invoice_number (INV-TSL-... / TSL-INV-...) or legacy event_registrations.invoice_number
  if (!registrationId) {
    const { data: invRow } = await untyped
      .from('invoices')
      .select('id, registration_id')
      .ilike('invoice_number', exactPattern)
      .limit(1)
      .maybeSingle();

    const typedInv = invRow as { id?: string; registration_id?: string | null } | null;
    if (typedInv?.registration_id) {
      registrationId = typedInv.registration_id;
      matchedInvoiceId = typedInv.id ?? null;
      matchedBy = 'invoice_number';
    } else {
      const { data: legacyInvReg } = await supabase
        .from('event_registrations')
        .select('*')
        .ilike('invoice_number', exactPattern)
        .limit(1)
        .maybeSingle();
      if (legacyInvReg) {
        regRow = legacyInvReg as unknown as Record<string, unknown>;
        registrationId = String(regRow.id);
        matchedBy = 'invoice_number';
      }
    }
  }

  // 4. Match on payment_receipts.receipt_number (TSL-RCP-...)
  if (!registrationId) {
    const { data: rcpRow } = await untyped
      .from('payment_receipts')
      .select('id, registration_id, invoice_id')
      .ilike('receipt_number', exactPattern)
      .limit(1)
      .maybeSingle();

    const typedRcp = rcpRow as {
      id?: string;
      registration_id?: string | null;
      invoice_id?: string | null;
    } | null;

    if (typedRcp?.registration_id) {
      registrationId = typedRcp.registration_id;
      matchedReceiptId = typedRcp.id ?? null;
      matchedInvoiceId = typedRcp.invoice_id ?? null;
      matchedBy = 'receipt_number';
    } else if (typedRcp?.invoice_id) {
      const { data: invForRcp } = await untyped
        .from('invoices')
        .select('id, registration_id')
        .eq('id', typedRcp.invoice_id)
        .maybeSingle();
      const typedInv = invForRcp as { id?: string; registration_id?: string | null } | null;
      if (typedInv?.registration_id) {
        registrationId = typedInv.registration_id;
        matchedReceiptId = typedRcp.id ?? null;
        matchedInvoiceId = typedInv.id ?? null;
        matchedBy = 'receipt_number';
      }
    }
  }

  if (!registrationId) return null;

  if (!regRow) {
    const { data: fetchedReg } = await supabase
      .from('event_registrations')
      .select('*')
      .eq('id', registrationId)
      .maybeSingle();
    if (!fetchedReg) return null;
    regRow = fetchedReg as unknown as Record<string, unknown>;
  }

  const primaryEmail = String(regRow.primary_contact_email ?? '')
    .trim()
    .toLowerCase();
  if (primaryEmail === normalizedEmail) {
    return {
      registration: regRow as ResolvedDelegateRegistration['registration'],
      matched_by: matchedBy,
      matched_attendee_id: matchedAttendeeId,
      matched_invoice_id: matchedInvoiceId,
      matched_receipt_id: matchedReceiptId,
    };
  }

  // Fallback ownership check: any delegate attendee email on this registration
  const { data: attendeeEmailMatch } = await supabase
    .from('registration_attendees')
    .select('id, email')
    .eq('registration_id', registrationId)
    .ilike('email', escapeLikeExact(normalizedEmail))
    .limit(1)
    .maybeSingle();

  if (!attendeeEmailMatch) return null;

  return {
    registration: regRow as ResolvedDelegateRegistration['registration'],
    matched_by: matchedBy,
    matched_attendee_id: matchedAttendeeId || attendeeEmailMatch.id,
    matched_invoice_id: matchedInvoiceId,
    matched_receipt_id: matchedReceiptId,
  };
}

/**
 * Idempotently retrieves or creates an active (`status = 'issued'`) official payment receipt
 * in `public.payment_receipts` for a settled (`paid` or `waived`) registration or invoice.
 * Returns `null` when neither the registration nor invoice is settled yet.
 */
export async function ensureReceiptForRegistrationOrInvoice(params: {
  registrationId?: string | null;
  invoiceId?: string | null;
  invoicePaymentId?: string | null;
  receiptSource?: PaymentReceiptSource;
  paymentMethod?: string | null;
  gatewayProvider?: string | null;
  gatewayReference?: string | null;
  paymentDate?: string | null;
  amountPaid?: number | null;
  issuedBy?: string | null;
  issuedByName?: string | null;
  supportReason?: string | null;
  notes?: string | null;
  forceNew?: boolean;
}): Promise<{
  receipt: PaymentReceiptRecord;
  created: boolean;
  invoice: InvoiceRecord | null;
  event: InvoiceEventSummary | null;
  registrationCode: string | null;
} | null> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  let regId = params.registrationId ?? null;
  let invId = params.invoiceId ?? null;
  let invoice: InvoiceRecord | null = null;
  let event: InvoiceEventSummary | null = null;
  let reg: Record<string, unknown> | null = null;

  if (invId) {
    const { data: invRow } = await untyped
      .from('invoices')
      .select('*')
      .eq('id', invId)
      .maybeSingle();
    if (invRow) {
      invoice = normalizeInvoiceRecord(invRow as Record<string, unknown>);
      if (!regId && invoice.registration_id) regId = invoice.registration_id;
    }
  }

  if (regId) {
    const { data: regRow } = await supabase
      .from('event_registrations')
      .select(
        '*, events(id, slug, title, start_date, end_date, location_name, delivery_mode)'
      )
      .eq('id', regId)
      .maybeSingle();

    if (regRow) {
      reg = regRow as unknown as Record<string, unknown>;
      const rawEv = Array.isArray(regRow.events) ? regRow.events[0] : regRow.events;
      if (rawEv) {
        event = {
          id: rawEv.id,
          slug: rawEv.slug,
          title: rawEv.title,
          start_date: rawEv.start_date,
          end_date: rawEv.end_date,
          location_name: rawEv.location_name,
          delivery_mode: rawEv.delivery_mode,
        };
      }
      if (!invoice) {
        try {
          const ensuredInv = await ensureInvoiceForRegistration(regId, {
            createdBy: params.issuedBy ?? undefined,
          });
          invoice = ensuredInv.invoice;
          invId = ensuredInv.invoice.id;
          if (!event && ensuredInv.event) event = ensuredInv.event;
        } catch {
          // Non-fatal: proceed using registration data
        }
      }
    }
  }

  if (!event && invoice?.event_id) {
    const { data: evRow } = await supabase
      .from('events')
      .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
      .eq('id', invoice.event_id)
      .maybeSingle();
    if (evRow) event = evRow as InvoiceEventSummary;
  }

  const regPaymentStatus = reg ? String(reg.payment_status ?? '') : '';
  const registrationCode = reg?.registration_code ? String(reg.registration_code) : null;

  const isSettled =
    regPaymentStatus === 'paid' ||
    regPaymentStatus === 'waived' ||
    invoice?.status === 'paid' ||
    Boolean(params.invoicePaymentId) ||
    (params.amountPaid !== undefined &&
      params.amountPaid !== null &&
      params.amountPaid >= 0 &&
      Boolean(params.issuedBy));

  if (!isSettled || (!reg && !invoice)) {
    return null;
  }

  // Idempotent lookup of an existing active receipt
  if (!params.forceNew) {
    let existingRaw: Record<string, unknown> | null = null;
    if (params.invoicePaymentId) {
      const { data } = await untyped
        .from('payment_receipts')
        .select('*')
        .eq('invoice_payment_id', params.invoicePaymentId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingRaw = (data as Record<string, unknown> | null) ?? null;
    }
    if (!existingRaw && regId) {
      const { data } = await untyped
        .from('payment_receipts')
        .select('*')
        .eq('registration_id', regId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingRaw = (data as Record<string, unknown> | null) ?? null;
    }
    if (!existingRaw && invId) {
      const { data } = await untyped
        .from('payment_receipts')
        .select('*')
        .eq('invoice_id', invId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingRaw = (data as Record<string, unknown> | null) ?? null;
    }

    if (existingRaw) {
      return {
        receipt: normalizeReceiptRecord(existingRaw),
        created: false,
        invoice,
        event,
        registrationCode,
      };
    }
  }

  // Load latest succeeded payment transaction for rich gateway reference & timestamp
  let latestTx: {
    provider_key: string;
    external_reference: string | null;
    verified_at: string | null;
    amount: number;
  } | null = null;
  if (regId) {
    const { data: txRow } = await supabase
      .from('payment_transactions')
      .select('provider_key, external_reference, verified_at, amount')
      .eq('registration_id', regId)
      .eq('status', 'succeeded')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (txRow) {
      latestTx = {
        provider_key: txRow.provider_key,
        external_reference: txRow.external_reference,
        verified_at: txRow.verified_at,
        amount: toNumber(txRow.amount, 0),
      };
    }
  }

  const nowIso = new Date().toISOString();
  const effectiveMethod =
    params.paymentMethod ||
    invoice?.payment_method ||
    latestTx?.provider_key ||
    (reg?.payment_provider ? String(reg.payment_provider) : null) ||
    (regPaymentStatus === 'waived' ? 'free_registration' : 'paystack');

  const effectiveSource: PaymentReceiptSource =
    params.receiptSource || deriveReceiptSource(effectiveMethod, regPaymentStatus);

  const effectiveGatewayProvider =
    params.gatewayProvider ??
    latestTx?.provider_key ??
    (['paystack', 'stripe', 'flutterwave', 'hubtel'].includes(effectiveMethod.toLowerCase())
      ? effectiveMethod.toLowerCase()
      : null);

  const effectiveGatewayReference =
    params.gatewayReference ??
    latestTx?.external_reference ??
    invoice?.payment_reference ??
    (reg?.payment_reference ? String(reg.payment_reference) : null) ??
    null;

  const effectiveAmount =
    params.amountPaid !== undefined && params.amountPaid !== null
      ? Math.max(0, Number(params.amountPaid))
      : regPaymentStatus === 'waived'
        ? 0
        : invoice && invoice.amount_paid > 0
          ? invoice.amount_paid
          : invoice && invoice.total_amount > 0
            ? invoice.total_amount
            : toNumber(reg?.total_amount, 0);

  const effectiveCurrency = (
    invoice?.currency ||
    (reg?.currency ? String(reg.currency) : 'GHS')
  ).toUpperCase();

  const lineItems: InvoiceLineItem[] =
    invoice && invoice.line_items.length > 0
      ? invoice.line_items
      : [
          {
            description: `${event?.title || 'TSL Academy Programme'} Registration`,
            quantity: Math.max(1, toNumber(reg?.participant_count, 1)),
            unit_price: effectiveAmount,
            total: effectiveAmount,
          },
        ];

  const insertPayload = {
    invoice_id: invoice?.id ?? null,
    registration_id: regId,
    event_id: invoice?.event_id ?? (reg?.event_id ? String(reg.event_id) : null),
    invoice_payment_id: params.invoicePaymentId ?? null,
    receipt_source: effectiveSource,
    payer_name:
      invoice?.bill_to_name ||
      (reg?.primary_contact_name ? String(reg.primary_contact_name) : 'Valued Client'),
    payer_email:
      invoice?.bill_to_email ||
      (reg?.primary_contact_email ? String(reg.primary_contact_email) : null),
    payer_phone:
      invoice?.bill_to_phone ||
      (reg?.primary_contact_phone ? String(reg.primary_contact_phone) : null),
    payer_organization:
      invoice?.bill_to_organization ||
      (reg?.organization ? String(reg.organization) : null),
    payer_tin: invoice?.bill_to_tin ?? null,
    currency: effectiveCurrency,
    amount_paid: Number(effectiveAmount.toFixed(2)),
    tax_amount: invoice?.tax_amount ?? 0,
    tax_breakdown: invoice?.tax_breakdown ?? {},
    line_items: lineItems,
    payment_method: effectiveMethod,
    gateway_provider: effectiveGatewayProvider,
    gateway_reference: effectiveGatewayReference,
    payment_date: params.paymentDate || latestTx?.verified_at || invoice?.paid_at || nowIso,
    issued_at: nowIso,
    issued_by: params.issuedBy ?? null,
    issued_by_name: params.issuedByName ?? null,
    support_reason: params.supportReason ?? null,
    status: 'issued',
    notes: params.notes ?? null,
  };

  const { data: createdRow, error: insErr } = await untyped
    .from('payment_receipts')
    .insert(insertPayload)
    .select('*')
    .single();

  if (insErr || !createdRow) {
    throw new Error(insErr?.message || 'Unable to issue official payment receipt.');
  }

  return {
    receipt: normalizeReceiptRecord(createdRow as Record<string, unknown>),
    created: true,
    invoice,
    event,
    registrationCode,
  };
}

/**
 * Issues a manual Official Payment Receipt on behalf of TSL Finance / Support.
 * Supports both linked registrations/invoices (optionally confirming payment &
 * recording an installment so the ledger stays synchronized) and standalone
 * walk-in / offline corporate payment receipts.
 */
export async function issueManualOfficialReceipt(params: {
  registrationId?: string | null;
  invoiceId?: string | null;
  eventId?: string | null;
  paymentMethod?: string | null;
  receiptSource?: PaymentReceiptSource;
  gatewayProvider?: string | null;
  gatewayReference?: string | null;
  amountPaid?: number | null;
  currency?: string | null;
  paymentDate?: string | null;
  payerName?: string | null;
  payerEmail?: string | null;
  payerPhone?: string | null;
  payerOrganization?: string | null;
  payerTin?: string | null;
  lineItems?: InvoiceLineItem[];
  supportReason?: string | null;
  notes?: string | null;
  confirmPayment?: boolean;
  forceNew?: boolean;
  issuedBy: string;
  issuedByName: string;
}): Promise<{
  receipt: PaymentReceiptRecord;
  created: boolean;
  invoice: InvoiceRecord | null;
  event: InvoiceEventSummary | null;
  registrationCode: string | null;
}> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const nowIso = new Date().toISOString();
  const paymentDateIso =
    params.paymentDate && !Number.isNaN(Date.parse(params.paymentDate))
      ? new Date(params.paymentDate).toISOString()
      : nowIso;

  let regId = params.registrationId ?? null;
  let invId = params.invoiceId ?? null;
  let invoice: InvoiceRecord | null = null;
  let event: InvoiceEventSummary | null = null;
  let reg: Record<string, unknown> | null = null;

  if (invId) {
    const { data: invRow } = await untyped
      .from('invoices')
      .select('*')
      .eq('id', invId)
      .maybeSingle();
    if (!invRow) {
      throw new Error('Invoice not found.');
    }
    invoice = normalizeInvoiceRecord(invRow as Record<string, unknown>);
    if (!regId && invoice.registration_id) regId = invoice.registration_id;
  }

  if (regId) {
    const { data: regRow } = await supabase
      .from('event_registrations')
      .select(
        '*, events(id, slug, title, start_date, end_date, location_name, delivery_mode)'
      )
      .eq('id', regId)
      .maybeSingle();
    if (!regRow) {
      throw new Error('Registration not found.');
    }
    reg = regRow as unknown as Record<string, unknown>;
    const rawEv = Array.isArray(regRow.events) ? regRow.events[0] : regRow.events;
    if (rawEv) {
      event = {
        id: rawEv.id,
        slug: rawEv.slug,
        title: rawEv.title,
        start_date: rawEv.start_date,
        end_date: rawEv.end_date,
        location_name: rawEv.location_name,
        delivery_mode: rawEv.delivery_mode,
      };
    }
    if (!invoice) {
      const ensuredInv = await ensureInvoiceForRegistration(regId, {
        createdBy: params.issuedBy,
      });
      invoice = ensuredInv.invoice;
      invId = ensuredInv.invoice.id;
      if (!event && ensuredInv.event) event = ensuredInv.event;
    }
  }

  const effectiveEventId =
    params.eventId ??
    invoice?.event_id ??
    (reg?.event_id ? String(reg.event_id) : null);

  if (!event && effectiveEventId) {
    const { data: evRow } = await supabase
      .from('events')
      .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
      .eq('id', effectiveEventId)
      .maybeSingle();
    if (evRow) event = evRow as InvoiceEventSummary;
  }

  const registrationCode = reg?.registration_code ? String(reg.registration_code) : null;
  const paymentMethod = (params.paymentMethod || invoice?.payment_method || 'manual_support').trim();
  const receiptSource: PaymentReceiptSource =
    params.receiptSource || deriveReceiptSource(paymentMethod);
  const effectiveCurrency = (
    params.currency ||
    invoice?.currency ||
    (reg?.currency ? String(reg.currency) : 'GHS')
  ).toUpperCase();

  // Standalone manual receipt (no linked registration or invoice)
  if (!reg && !invoice) {
    const payerName = (params.payerName || '').trim();
    if (!payerName) {
      throw new Error('Provide registration_id, invoice_id, or payer_name for a manual receipt.');
    }
    if (params.amountPaid === undefined || params.amountPaid === null || params.amountPaid < 0) {
      throw new Error('Provide a valid amount_paid for a standalone manual receipt.');
    }
    const amt = Number(params.amountPaid.toFixed(2));
    const items: InvoiceLineItem[] =
      params.lineItems && params.lineItems.length > 0
        ? params.lineItems
        : [
            {
              description:
                params.notes?.trim() ||
                event?.title ||
                params.supportReason?.trim() ||
                'TSL Sustainability / Academy Payment',
              quantity: 1,
              unit_price: amt,
              total: amt,
            },
          ];

    const { data: createdStandalone, error: standaloneErr } = await untyped
      .from('payment_receipts')
      .insert({
        invoice_id: null,
        registration_id: null,
        event_id: effectiveEventId,
        invoice_payment_id: null,
        receipt_source: receiptSource,
        payer_name: payerName,
        payer_email: params.payerEmail?.trim() || null,
        payer_phone: params.payerPhone?.trim() || null,
        payer_organization: params.payerOrganization?.trim() || null,
        payer_tin: params.payerTin?.trim() || null,
        currency: effectiveCurrency,
        amount_paid: amt,
        tax_amount: 0,
        tax_breakdown: {},
        line_items: items,
        payment_method: paymentMethod,
        gateway_provider: params.gatewayProvider?.trim() || null,
        gateway_reference: params.gatewayReference?.trim() || null,
        payment_date: paymentDateIso,
        issued_at: nowIso,
        issued_by: params.issuedBy,
        issued_by_name: params.issuedByName,
        support_reason: params.supportReason?.trim() || null,
        status: 'issued',
        notes: params.notes?.trim() || null,
      })
      .select('*')
      .single();

    if (standaloneErr || !createdStandalone) {
      throw new Error(standaloneErr?.message || 'Unable to issue manual receipt.');
    }

    return {
      receipt: normalizeReceiptRecord(createdStandalone as Record<string, unknown>),
      created: true,
      invoice: null,
      event,
      registrationCode: null,
    };
  }

  // Linked registration / invoice manual receipt
  const effectiveAmount =
    params.amountPaid !== undefined && params.amountPaid !== null
      ? Math.max(0, Number(params.amountPaid))
      : receiptSource === 'waived'
        ? 0
        : invoice
          ? invoice.total_amount > 0
            ? invoice.total_amount
            : invoice.amount_paid
          : toNumber(reg?.total_amount, 0);

  const shouldConfirm = params.confirmPayment !== false;
  let invoicePaymentId: string | null = null;

  if (shouldConfirm) {
    if (regId) {
      const nextPayStatus = receiptSource === 'waived' ? 'waived' : 'paid';
      await supabase
        .from('event_registrations')
        .update({
          payment_status: nextPayStatus,
          status: 'confirmed',
          payment_provider: paymentMethod,
          ...(params.gatewayReference?.trim()
            ? { payment_reference: params.gatewayReference.trim() }
            : {}),
        })
        .eq('id', regId);
    }

    if (invoice && invoice.status !== 'void') {
      if (effectiveAmount > 0) {
        const { data: existingPays } = await supabase
          .from('invoice_payments')
          .select('id, amount, reference')
          .eq('invoice_id', invoice.id);

        const existingSum = (existingPays ?? []).reduce((acc, p) => acc + toNumber(p.amount, 0), 0);
        const alreadyRecorded =
          existingSum >= invoice.total_amount && invoice.total_amount > 0;

        if (!alreadyRecorded) {
          const { data: insertedPay } = await supabase
            .from('invoice_payments')
            .insert({
              invoice_id: invoice.id,
              registration_id: regId,
              amount: Number(effectiveAmount.toFixed(2)),
              currency: effectiveCurrency,
              payment_method: paymentMethod,
              reference: params.gatewayReference?.trim() || invoice.payment_reference || null,
              received_at: paymentDateIso,
              recorded_by: params.issuedBy,
              notes:
                params.supportReason?.trim() ||
                params.notes?.trim() ||
                'Manual official receipt issued by TSL Support',
            })
            .select('id')
            .maybeSingle();

          invoicePaymentId = insertedPay?.id ?? null;
        }
      }

      const nextAmountPaid =
        receiptSource === 'waived'
          ? 0
          : Number(Math.max(invoice.amount_paid, effectiveAmount, invoice.total_amount).toFixed(2));
      const nextStatus: InvoiceRecord['status'] =
        receiptSource === 'waived' || nextAmountPaid >= invoice.total_amount
          ? 'paid'
          : 'partially_paid';

      const { data: syncedInv } = await untyped
        .from('invoices')
        .update({
          status: nextStatus,
          amount_paid: nextAmountPaid,
          paid_at: nextStatus === 'paid' ? invoice.paid_at || paymentDateIso : invoice.paid_at,
          payment_method: paymentMethod,
          ...(params.gatewayReference?.trim()
            ? { payment_reference: params.gatewayReference.trim() }
            : {}),
        })
        .eq('id', invoice.id)
        .select('*')
        .single();

      if (syncedInv) {
        invoice = normalizeInvoiceRecord(syncedInv as Record<string, unknown>);
      }
    }
  }

  // Check for existing active receipt unless forceNew is set
  if (!params.forceNew) {
    let existingRaw: Record<string, unknown> | null = null;
    if (regId) {
      const { data } = await untyped
        .from('payment_receipts')
        .select('*')
        .eq('registration_id', regId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingRaw = (data as Record<string, unknown> | null) ?? null;
    }
    if (!existingRaw && invoice) {
      const { data } = await untyped
        .from('payment_receipts')
        .select('*')
        .eq('invoice_id', invoice.id)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingRaw = (data as Record<string, unknown> | null) ?? null;
    }
    if (existingRaw) {
      return {
        receipt: normalizeReceiptRecord(existingRaw),
        created: false,
        invoice,
        event,
        registrationCode,
      };
    }
  }

  const lineItems: InvoiceLineItem[] =
    params.lineItems && params.lineItems.length > 0
      ? params.lineItems
      : invoice && invoice.line_items.length > 0
        ? invoice.line_items
        : [
            {
              description: `${event?.title || 'TSL Academy Programme'} Registration`,
              quantity: Math.max(1, toNumber(reg?.participant_count, 1)),
              unit_price: effectiveAmount,
              total: effectiveAmount,
            },
          ];

  const { data: createdRow, error: createErr } = await untyped
    .from('payment_receipts')
    .insert({
      invoice_id: invoice?.id ?? null,
      registration_id: regId,
      event_id: effectiveEventId,
      invoice_payment_id: invoicePaymentId,
      receipt_source: receiptSource,
      payer_name:
        params.payerName?.trim() ||
        invoice?.bill_to_name ||
        (reg?.primary_contact_name ? String(reg.primary_contact_name) : 'Valued Client'),
      payer_email:
        params.payerEmail?.trim() ||
        invoice?.bill_to_email ||
        (reg?.primary_contact_email ? String(reg.primary_contact_email) : null),
      payer_phone:
        params.payerPhone?.trim() ||
        invoice?.bill_to_phone ||
        (reg?.primary_contact_phone ? String(reg.primary_contact_phone) : null),
      payer_organization:
        params.payerOrganization?.trim() ||
        invoice?.bill_to_organization ||
        (reg?.organization ? String(reg.organization) : null),
      payer_tin: params.payerTin?.trim() || invoice?.bill_to_tin || null,
      currency: effectiveCurrency,
      amount_paid: Number(effectiveAmount.toFixed(2)),
      tax_amount: invoice?.tax_amount ?? 0,
      tax_breakdown: invoice?.tax_breakdown ?? {},
      line_items: lineItems,
      payment_method: paymentMethod,
      gateway_provider:
        params.gatewayProvider?.trim() ||
        (['paystack', 'stripe', 'flutterwave', 'hubtel'].includes(paymentMethod.toLowerCase())
          ? paymentMethod.toLowerCase()
          : null),
      gateway_reference:
        params.gatewayReference?.trim() ||
        invoice?.payment_reference ||
        (reg?.payment_reference ? String(reg.payment_reference) : null),
      payment_date: paymentDateIso,
      issued_at: nowIso,
      issued_by: params.issuedBy,
      issued_by_name: params.issuedByName,
      support_reason: params.supportReason?.trim() || null,
      status: 'issued',
      notes: params.notes?.trim() || null,
    })
    .select('*')
    .single();

  if (createErr || !createdRow) {
    throw new Error(createErr?.message || 'Unable to issue manual payment receipt.');
  }

  return {
    receipt: normalizeReceiptRecord(createdRow as Record<string, unknown>),
    created: true,
    invoice,
    event,
    registrationCode,
  };
}

function formatPaymentMethodLabel(method: string): string {
  const map: Record<string, string> = {
    paystack: 'Paystack (Card / Mobile Money)',
    stripe: 'Stripe Card Payment',
    flutterwave: 'Flutterwave',
    hubtel: 'Hubtel',
    bank_transfer: 'Bank Transfer / Corporate Settlement',
    mobile_money: 'Mobile Money (Direct)',
    manual_support: 'Manual Support Settlement',
    cash: 'Cash Payment',
    cheque: 'Cheque Settlement',
    free_registration: 'Complimentary / Fee Waived',
    waived: 'Complimentary / Fee Waived',
  };
  return map[method.trim().toLowerCase()] || method.replace(/_/g, ' ');
}

export function renderOfficialReceiptEmailHtml(options: {
  receipt: PaymentReceiptRecord;
  invoiceNumber?: string | null;
  registrationCode?: string | null;
  event?: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  introHtml?: string;
  siteUrl?: string;
}): string {
  const { receipt, invoiceNumber, registrationCode, event, site } = options;
  const siteUrl = options.siteUrl || getSiteUrl();
  const isVoid = receipt.status === 'void';
  const isWaived = receipt.receipt_source === 'waived' && receipt.amount_paid <= 0;
  const badge = isVoid
    ? { label: 'VOID', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' }
    : isWaived
      ? { label: 'FEE WAIVED', bg: '#CCFBF1', color: '#115E59', border: '#5EEAD4' }
      : { label: 'PAID IN FULL', bg: '#D1FAE5', color: '#065F46', border: '#6EE7B7' };

  const payDateStr = new Date(receipt.payment_date || receipt.issued_at).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Accra',
  });

  const rowsHtml = receipt.line_items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;color:#0F172A">
          ${escapeHtml(item.description)}
          ${item.attendee_name ? `<div style="font-size:12px;color:#64748B;margin-top:2px">Delegate: ${escapeHtml(item.attendee_name)}${item.ticket_code ? ` (${escapeHtml(item.ticket_code)})` : ''}</div>` : ''}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;text-align:center;color:#334155">${item.quantity}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;text-align:right;color:#334155">${escapeHtml(formatMoney(item.unit_price, receipt.currency))}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;text-align:right;font-weight:600;color:#0F172A">${escapeHtml(formatMoney(item.total, receipt.currency))}</td>
      </tr>`
    )
    .join('');

  const passUrl = `${siteUrl}/my-pass?code=${encodeURIComponent(receipt.receipt_number)}`;

  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:680px;margin:0 auto;color:#0F172A;line-height:1.55;background:#FFFFFF;border:1px solid #DDE5E1;border-radius:10px;overflow:hidden">
    <div style="background:#024526;color:#FFFFFF;padding:24px 28px;border-bottom:4px solid #C9A227">
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="vertical-align:middle">
            ${site.logo_url ? `<img src="${escapeHtml(site.logo_url)}" alt="${escapeHtml(site.org_name)}" style="height:36px;background:#FFFFFF;padding:4px 8px;border-radius:6px;display:inline-block;vertical-align:middle;margin-right:12px" />` : ''}
            <span style="font-size:18px;font-weight:700;vertical-align:middle">${escapeHtml(site.org_name)}</span>
            ${site.org_tin ? `<div style="font-size:11px;color:#D1FAE5;margin-top:4px">GRA TIN: ${escapeHtml(site.org_tin)}</div>` : ''}
          </td>
          <td style="text-align:right;vertical-align:middle">
            <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#A7F3D0">Official Payment Receipt</div>
            <div style="font-size:17px;font-weight:700;margin-top:2px">${escapeHtml(receipt.receipt_number)}</div>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:24px 28px">
      ${options.introHtml ? `<div style="margin-bottom:18px;font-size:14px;color:#334155">${options.introHtml}</div>` : ''}

      <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
        <tr>
          <td style="vertical-align:top;width:52%">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;margin-bottom:4px">Received From</div>
            <div style="font-size:15px;font-weight:700;color:#0F172A">${escapeHtml(receipt.payer_name)}</div>
            ${receipt.payer_organization ? `<div style="font-size:13px;color:#334155">${escapeHtml(receipt.payer_organization)}</div>` : ''}
            ${receipt.payer_email ? `<div style="font-size:13px;color:#475569">${escapeHtml(receipt.payer_email)}</div>` : ''}
            ${receipt.payer_phone ? `<div style="font-size:13px;color:#475569">${escapeHtml(receipt.payer_phone)}</div>` : ''}
            ${receipt.payer_tin ? `<div style="font-size:12px;color:#64748B;margin-top:3px">TIN: ${escapeHtml(receipt.payer_tin)}</div>` : ''}
          </td>
          <td style="vertical-align:top;text-align:right;width:48%">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.05em;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border}">${badge.label}</span>
            <div style="font-size:12px;color:#475569;margin-top:10px">Payment Date: <strong>${escapeHtml(payDateStr)} GMT</strong></div>
            <div style="font-size:12px;color:#475569;margin-top:2px">Method: <strong>${escapeHtml(formatPaymentMethodLabel(receipt.payment_method))}</strong></div>
            ${receipt.gateway_reference ? `<div style="font-size:12px;color:#475569;margin-top:2px">Reference: <strong>${escapeHtml(receipt.gateway_reference)}</strong></div>` : ''}
            ${invoiceNumber ? `<div style="font-size:12px;color:#475569;margin-top:2px">Invoice No: <strong>${escapeHtml(invoiceNumber)}</strong></div>` : ''}
            ${registrationCode ? `<div style="font-size:12px;color:#475569;margin-top:2px">Registration: <strong>${escapeHtml(registrationCode)}</strong></div>` : ''}
          </td>
        </tr>
      </table>

      ${event ? `<div style="padding:10px 14px;background:#F8FAFC;border-left:3px solid #024526;margin-bottom:18px;font-size:13px;color:#1E293B"><strong>Programme / Event:</strong> ${escapeHtml(event.title)}${event.location_name ? ` - ${escapeHtml(event.location_name)}` : ''}</div>` : ''}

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

      <div style="margin-top:16px;padding:16px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px">
        <table style="width:100%;border-collapse:collapse">
          <tr>
            <td style="font-size:13px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.05em">Total Amount Received</td>
            <td style="font-size:18px;font-weight:800;color:#024526;text-align:right">${escapeHtml(formatMoney(receipt.amount_paid, receipt.currency))}</td>
          </tr>
        </table>
        <div style="margin-top:6px;font-size:12px;color:#065F46"><strong>Received with thanks the sum of:</strong> ${escapeHtml(amountToWords(receipt.amount_paid, receipt.currency))}</div>
      </div>

      ${receipt.support_reason ? `<p style="margin-top:14px;font-size:12px;color:#475569"><strong>Issuance Note:</strong> ${escapeHtml(receipt.support_reason)}</p>` : ''}
      ${receipt.notes ? `<p style="margin-top:8px;font-size:12px;color:#475569"><strong>Notes:</strong> ${escapeHtml(receipt.notes)}</p>` : ''}

      <div style="margin-top:18px;font-size:12px;color:#475569">
        A print-ready A4 PDF copy of your receipt is attached. You can also access your delegate pass, invoice, and receipt anytime via the <a href="${escapeHtml(passUrl)}" style="color:#0C6460;font-weight:600">TSL Pass &amp; Receipt Portal</a>.
      </div>

      <div style="margin-top:22px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B">
        <strong>${escapeHtml(site.org_name)}</strong>${site.org_tin ? ` | TIN: ${escapeHtml(site.org_tin)}` : ''}${site.address ? ` | ${escapeHtml(site.address)}` : ''}${site.ghana_post_gps ? ` | GhanaPostGPS: ${escapeHtml(site.ghana_post_gps)}` : ''}${site.email ? ` | ${escapeHtml(site.email)}` : ''}${site.phone ? ` | ${escapeHtml(site.phone)}` : ''}<br/>
        <a href="${escapeHtml(siteUrl)}" style="color:#0C6460;text-decoration:none">${escapeHtml(siteUrl)}</a>
      </div>
    </div>
  </div>`;
}

export function renderOfficialReceiptEmailText(options: {
  receipt: PaymentReceiptRecord;
  invoiceNumber?: string | null;
  registrationCode?: string | null;
  event?: InvoiceEventSummary | null;
  site: InvoiceSiteSummary;
  siteUrl?: string;
}): string {
  const { receipt, invoiceNumber, registrationCode, event, site } = options;
  const siteUrl = options.siteUrl || getSiteUrl();
  const statusLabel =
    receipt.status === 'void'
      ? 'VOID'
      : receipt.receipt_source === 'waived' && receipt.amount_paid <= 0
        ? 'FEE WAIVED'
        : 'PAID IN FULL';

  const lines = [
    `${site.org_name}${site.org_tin ? ` (GRA TIN: ${site.org_tin})` : ''} - Official Payment Receipt ${receipt.receipt_number}`,
    `Status: ${statusLabel}`,
    `Received From: ${receipt.payer_name}${receipt.payer_organization ? ` (${receipt.payer_organization})` : ''}`,
    event ? `Programme / Event: ${event.title}` : '',
    invoiceNumber ? `Linked Invoice: ${invoiceNumber}` : '',
    registrationCode ? `Registration Code: ${registrationCode}` : '',
    `Payment Method: ${formatPaymentMethodLabel(receipt.payment_method)}`,
    receipt.gateway_reference ? `Payment Reference: ${receipt.gateway_reference}` : '',
    `Payment Date: ${receipt.payment_date}`,
    '',
    'Itemized Summary:',
    ...receipt.line_items.map(
      (i) =>
        `- ${i.description} x${i.quantity} @ ${formatMoney(i.unit_price, receipt.currency)} = ${formatMoney(i.total, receipt.currency)}`
    ),
    '',
    `Total Amount Received: ${formatMoney(receipt.amount_paid, receipt.currency)}`,
    `Amount in Words: ${amountToWords(receipt.amount_paid, receipt.currency)}`,
    receipt.support_reason ? `Issuance Note: ${receipt.support_reason}` : '',
    receipt.notes ? `Notes: ${receipt.notes}` : '',
    '',
    `Retrieve your pass & receipt online: ${siteUrl}/my-pass?code=${encodeURIComponent(receipt.receipt_number)}`,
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

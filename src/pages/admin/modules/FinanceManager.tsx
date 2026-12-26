import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calculator,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Landmark,
  Loader2,
  Lock,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Stamp,
  Star,
  Trash2,
  Wallet,
  Webhook,
  XCircle,
} from 'lucide-react';
import { subscribeToTableChanges, supabase } from '../../../lib/supabase';
import type {
  CreditNotePolicyTier,
  InvoiceStatus,
  Json,
  PaymentChallengePriority,
  PaymentChallengeStatus,
  PaymentChallengeType,
  PaymentReceiptSource,
  PaymentReceiptStatus,
  PaymentTerms,
  PoApprovalStatus,
  PublicTableName,
  TableRow,
} from '../../../lib/database.types';
import {
  CREDIT_NOTE_POLICY_TIER_LABELS,
  CREDIT_NOTE_POLICY_TIERS,
  CREDIT_NOTE_STATUS_META,
  DEFAULT_FX_USD_RATE,
  DEFAULT_REFUND_POLICY_CONFIG,
  DEFAULT_TAX_CONFIG,
  PAYMENT_CHALLENGE_PRIORITY_META,
  PAYMENT_CHALLENGE_STATUS_META,
  PAYMENT_CHALLENGE_STATUSES,
  PAYMENT_CHALLENGE_TYPE_LABELS,
  PAYMENT_CHALLENGE_TYPES,
  calculateGhanaGraTax,
  evaluateRefundEligibility,
  formatDualCurrency,
  parseRefundPolicyConfig,
  parseTaxConfig,
  type PolicyBadgeTone,
  type RefundPolicyConfig,
  type TaxConfig,
} from '../../../lib/financePolicy';
import { safeCmsHref } from '../../../lib/cmsSafety';
import {
  DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG,
  normalizeSettlementAccountsConfig,
  type InvoiceStampsConfig,
  type SettlementAccountItem,
  type SettlementAccountsConfig,
} from '../../../lib/documentBranding';
import { TSL_DEFAULT_LOGO_URL } from '../../../lib/mediaDefaults';
import { useCms } from '../../../context/CmsContext';
import { InvoiceModal, type InvoiceRecord } from '../../../components/shared/InvoiceModal';
import {
  OfficialReceiptModal,
  type OfficialReceiptRecord,
} from '../../../components/shared/OfficialReceiptModal';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminPaginationBar,
  AdminSectionCard,
  AdminStatusPill,
  paginateItems,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  exportToCsv,
  formatCurrency,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  getAccessToken,
  logAudit,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';

type FinanceTab =
  | 'invoices'
  | 'receipts'
  | 'challenges'
  | 'credit-notes'
  | 'policies'
  | 'webhooks';
type ReceiptSortOption =
  | 'issued_desc'
  | 'issued_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'number_asc';
type InvoiceSortOption =
  | 'issued_desc'
  | 'issued_asc'
  | 'due_asc'
  | 'total_desc'
  | 'total_asc'
  | 'balance_desc'
  | 'number_asc';
type ChallengeSortOption =
  | 'created_desc'
  | 'created_asc'
  | 'priority_desc'
  | 'amount_desc'
  | 'amount_asc'
  | 'case_asc';
type CreditNoteSortOption =
  | 'issued_desc'
  | 'issued_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'number_asc';
type WebhookSortOption = 'created_desc' | 'created_asc' | 'provider_asc' | 'status_asc';

const CHALLENGE_PRIORITY_WEIGHT: Record<PaymentChallengePriority, number> = {
  urgent: 3,
  high: 2,
  normal: 1,
};

function matchesIsoDateRange(
  iso: string | null | undefined,
  from: string,
  to: string
): boolean {
  if (!from && !to) return true;
  if (!iso) return false;
  const datePart = iso.slice(0, 10);
  if (from && datePart < from) return false;
  if (to && datePart > to) return false;
  return true;
}

type InvoiceRow = TableRow<'invoices'> & {
  registration_code?: string | null;
  event_title?: string | null;
  event_start_date?: string | null;
  event_end_date?: string | null;
  event_location?: string | null;
  event?: { id?: string; title?: string | null; start_date?: string | null } | null;
  registration?: { id?: string; registration_code?: string | null } | null;
};

type InstallmentRow = TableRow<'invoice_payments'>;
type CreditNoteRow = TableRow<'credit_notes'> & {
  invoice_number?: string | null;
  bill_to_name?: string | null;
  bill_to_email?: string | null;
  bill_to_organization?: string | null;
};
type ChallengeRow = TableRow<'payment_challenges'> & {
  event_title?: string | null;
  event_start_date?: string | null;
  invoice_number?: string | null;
  credit_note_number?: string | null;
  event?: { id?: string; title?: string | null; start_date?: string | null } | null;
  invoice?: { id?: string; invoice_number?: string | null; total_amount?: number; amount_paid?: number } | null;
};
type WebhookEventRow = TableRow<'payment_webhook_events'>;
type ReceiptRow = TableRow<'payment_receipts'> & {
  invoice_number?: string | null;
  registration_code?: string | null;
  event_title?: string | null;
  event_dates?: string | null;
  event_location?: string | null;
};

interface DashboardSummary {
  total_billed: number;
  total_collected: number;
  total_outstanding: number;
  total_refunded: number;
  count_invoices: number;
  count_paid: number;
  count_partially_paid: number;
  count_overdue: number;
  count_open_challenges: number;
  count_credit_notes: number;
  count_receipts?: number;
}

interface FinanceDashboardResponse extends Record<string, unknown> {
  ok?: boolean;
  summary?: Partial<DashboardSummary>;
  invoices?: InvoiceRow[];
  receipts?: ReceiptRow[];
  payments?: InstallmentRow[];
  credit_notes?: CreditNoteRow[];
  challenges?: ChallengeRow[];
  webhook_events?: WebhookEventRow[];
  tax_config?: unknown;
  org_tin?: string | null;
  refund_policy_config?: unknown;
  fx_usd_rate?: number | null;
  fx_auto_sync_enabled?: boolean | null;
  fx_locked_manual?: boolean | null;
  fx_last_synced_at?: string | null;
  fx_source_label?: string | null;
  settlement_accounts_config?: unknown;
}

const SETTLEMENT_CURRENCY_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'GHS', label: 'GHS — Ghana Cedi' },
  { value: 'USD', label: 'USD — US Dollar' },
  { value: 'EUR', label: 'EUR — Euro' },
  { value: 'GBP', label: 'GBP — British Pound' },
];

const CURRENCY_BADGE_TONES: Record<string, AdminTone> = {
  GHS: 'forest',
  USD: 'teal',
  EUR: 'sky',
  GBP: 'amber',
};

const EMPTY_SETTLEMENT_ACCOUNT: SettlementAccountItem = {
  id: '',
  currency: 'GHS',
  label: '',
  bank_name: '',
  branch: '',
  account_name: 'TSL Sustainability Ltd',
  account_number: '',
  swift_code: '',
  momo_network: '',
  momo_number: '',
  momo_merchant_id: '',
  is_default: false,
};

const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = {
  immediate: 'Immediate',
  net_15: 'Net-15',
  net_30: 'Net-30',
};

const PO_APPROVAL_META: Record<PoApprovalStatus, { label: string; tone: AdminTone }> = {
  not_required: { label: 'No PO', tone: 'slate' },
  pending_review: { label: 'Pending PO Review', tone: 'amber' },
  approved: { label: 'PO Approved', tone: 'emerald' },
  rejected: { label: 'PO Rejected', tone: 'rose' },
};

const TAB_KEYS: readonly FinanceTab[] = [
  'invoices',
  'receipts',
  'challenges',
  'credit-notes',
  'policies',
  'webhooks',
] as const;

const FINANCE_REALTIME_TABLES = [
  'invoices',
  'invoice_payments',
  'credit_notes',
  'payment_challenges',
  'payment_webhook_events',
  'payment_receipts',
  'event_registrations',
] as readonly PublicTableName[];

const RECEIPT_SOURCE_META: Record<PaymentReceiptSource, { label: string; tone: AdminTone }> = {
  gateway: { label: 'Online Gateway', tone: 'emerald' },
  bank_transfer: { label: 'Bank Transfer', tone: 'teal' },
  mobile_money: { label: 'Mobile Money', tone: 'sky' },
  manual_support: { label: 'Manual Support', tone: 'amber' },
  cash: { label: 'Cash', tone: 'slate' },
  cheque: { label: 'Cheque', tone: 'slate' },
  waived: { label: 'Fee Waived', tone: 'forest' },
};

const RECEIPT_STATUS_META: Record<PaymentReceiptStatus, { label: string; tone: AdminTone }> = {
  issued: { label: 'Issued', tone: 'emerald' },
  void: { label: 'Void', tone: 'slate' },
};

const SUPPORT_REASON_PRESETS = [
  'Client support request',
  'Bank transfer settled',
  'Gateway reconciliation',
  'Mobile Money payment confirmed',
  'Corporate sponsorship / fee waived',
] as const;

interface FinanceManualReceiptForm {
  selectedInvoiceId: string;
  registrationId: string;
  payerName: string;
  payerEmail: string;
  payerPhone: string;
  payerOrganization: string;
  payerTin: string;
  currency: string;
  amountPaid: string;
  paymentDate: string;
  receiptSource: PaymentReceiptSource;
  paymentMethod: string;
  gatewayProvider: string;
  gatewayReference: string;
  supportReason: string;
  notes: string;
  confirmPayment: boolean;
}

const EMPTY_FINANCE_MANUAL_RECEIPT: FinanceManualReceiptForm = {
  selectedInvoiceId: '',
  registrationId: '',
  payerName: '',
  payerEmail: '',
  payerPhone: '',
  payerOrganization: '',
  payerTin: '',
  currency: 'GHS',
  amountPaid: '',
  paymentDate: '',
  receiptSource: 'manual_support',
  paymentMethod: 'bank_transfer',
  gatewayProvider: '',
  gatewayReference: '',
  supportReason: 'Client support request',
  notes: '',
  confirmPayment: true,
};

function normalizeFinanceReceiptRecord(
  raw: Record<string, unknown>,
  meta?: {
    eventMap?: Map<string, { id: string; title: string; start_date: string; end_date: string; location_name: string | null }>;
    invoiceMap?: Map<string, InvoiceRow>;
    orgTin?: string | null;
    eventObj?: Record<string, unknown> | null;
    siteObj?: Record<string, unknown> | null;
  }
): OfficialReceiptRecord {
  const rawItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  const line_items = rawItems.map((entry) => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const quantity = Number(item.quantity ?? 1) || 1;
    const unit_price = Number(item.unit_price ?? 0) || 0;
    const totalRaw = item.total ?? item.line_total;
    const total =
      totalRaw !== undefined && totalRaw !== null && Number.isFinite(Number(totalRaw))
        ? Number(totalRaw)
        : quantity * unit_price;
    return {
      description: String(item.description ?? 'Event Registration'),
      quantity,
      unit_price,
      total,
      note: typeof item.note === 'string' ? item.note : null,
    };
  });

  const invId = typeof raw.invoice_id === 'string' ? raw.invoice_id : null;
  const evId = typeof raw.event_id === 'string' ? raw.event_id : null;
  const linkedInv = invId ? meta?.invoiceMap?.get(invId) : undefined;
  const linkedEv = evId ? meta?.eventMap?.get(evId) : undefined;
  const evObj = meta?.eventObj ?? null;
  const siteObj = meta?.siteObj ?? null;

  const fallbackDates = linkedEv
    ? `${formatDate(linkedEv.start_date)}${linkedEv.end_date && linkedEv.end_date !== linkedEv.start_date ? ` – ${formatDate(linkedEv.end_date)}` : ''}`
    : null;

  return {
    id: typeof raw.id === 'string' ? raw.id : undefined,
    receipt_number: String(raw.receipt_number ?? 'PENDING'),
    invoice_id: invId,
    invoice_number:
      typeof raw.invoice_number === 'string'
        ? raw.invoice_number
        : linkedInv?.invoice_number ?? null,
    registration_id: typeof raw.registration_id === 'string' ? raw.registration_id : null,
    registration_code:
      typeof raw.registration_code === 'string'
        ? raw.registration_code
        : linkedInv?.registration_code ?? linkedInv?.registration?.registration_code ?? null,
    event_id: evId,
    event_title:
      typeof raw.event_title === 'string'
        ? raw.event_title
        : typeof evObj?.title === 'string'
          ? evObj.title
          : linkedEv?.title ?? linkedInv?.event_title ?? null,
    event_dates:
      typeof raw.event_dates === 'string'
        ? raw.event_dates
        : typeof evObj?.event_dates === 'string'
          ? evObj.event_dates
          : fallbackDates,
    event_location:
      typeof raw.event_location === 'string'
        ? raw.event_location
        : typeof evObj?.location_name === 'string'
          ? evObj.location_name
          : linkedEv?.location_name ?? linkedInv?.event_location ?? null,
    receipt_source: typeof raw.receipt_source === 'string' ? raw.receipt_source : 'gateway',
    payer_name: String(raw.payer_name ?? 'Client'),
    payer_email: typeof raw.payer_email === 'string' ? raw.payer_email : null,
    payer_phone: typeof raw.payer_phone === 'string' ? raw.payer_phone : null,
    payer_organization:
      typeof raw.payer_organization === 'string' ? raw.payer_organization : null,
    payer_tin: typeof raw.payer_tin === 'string' ? raw.payer_tin : null,
    currency: String(raw.currency ?? 'GHS'),
    amount_paid: Number(raw.amount_paid ?? 0) || 0,
    tax_amount: Number(raw.tax_amount ?? 0) || 0,
    tax_breakdown:
      raw.tax_breakdown && typeof raw.tax_breakdown === 'object' && !Array.isArray(raw.tax_breakdown)
        ? (raw.tax_breakdown as OfficialReceiptRecord['tax_breakdown'])
        : null,
    line_items,
    payment_method: typeof raw.payment_method === 'string' ? raw.payment_method : null,
    gateway_provider: typeof raw.gateway_provider === 'string' ? raw.gateway_provider : null,
    gateway_reference: typeof raw.gateway_reference === 'string' ? raw.gateway_reference : null,
    payment_date: typeof raw.payment_date === 'string' ? raw.payment_date : null,
    issued_at: typeof raw.issued_at === 'string' ? raw.issued_at : null,
    issued_by_name: typeof raw.issued_by_name === 'string' ? raw.issued_by_name : null,
    support_reason: typeof raw.support_reason === 'string' ? raw.support_reason : null,
    reprint_count: Number(raw.reprint_count ?? 0) || 0,
    status: typeof raw.status === 'string' ? raw.status : 'issued',
    void_reason: typeof raw.void_reason === 'string' ? raw.void_reason : null,
    notes: typeof raw.notes === 'string' ? raw.notes : null,
    org_tin:
      typeof raw.org_tin === 'string'
        ? raw.org_tin
        : typeof siteObj?.org_tin === 'string'
          ? siteObj.org_tin
          : meta?.orgTin ?? null,
  };
}

const INVOICE_STATUS_META: Record<InvoiceStatus, { label: string; tone: AdminTone }> = {
  draft: { label: 'Draft', tone: 'slate' },
  issued: { label: 'Issued', tone: 'sky' },
  partially_paid: { label: 'Partially Paid', tone: 'amber' },
  paid: { label: 'Paid', tone: 'emerald' },
  overdue: { label: 'Overdue', tone: 'rose' },
  void: { label: 'Void', tone: 'slate' },
};

const INSTALLMENT_METHOD_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'paystack', label: 'Paystack (Card / MoMo)' },
  { value: 'mobile_money', label: 'Mobile Money (MTN / Telecel / AT)' },
  { value: 'bank_transfer', label: 'Bank Transfer / Corporate EFT' },
  { value: 'cash', label: 'Cash Receipt' },
  { value: 'cheque', label: 'Corporate Cheque' },
];

const REFUND_RAIL_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'paystack_refund', label: 'Paystack Refund (Original Rail)' },
  { value: 'bank_transfer', label: 'Bank Transfer / EFT Reversal' },
  { value: 'mobile_money', label: 'Mobile Money Refund' },
  { value: 'cohort_credit', label: 'TSL Academy Cohort Credit Transfer' },
  { value: 'cheque', label: 'Corporate Cheque Refund' },
  { value: 'other', label: 'Other Settlement Rail' },
];

const PROVIDER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'paystack', label: 'Paystack (Card / MoMo)' },
  { value: 'mobile_money', label: 'Direct Mobile Money' },
  { value: 'bank_transfer', label: 'Bank Transfer / EFT' },
  { value: 'hubtel', label: 'Hubtel' },
  { value: 'flutterwave', label: 'Flutterwave' },
  { value: 'stripe', label: 'Stripe' },
  { value: 'cash', label: 'Cash / Cheque' },
  { value: 'other', label: 'Other' },
];

function policyToneToAdminTone(tone: PolicyBadgeTone): AdminTone {
  if (tone === 'indigo') return 'teal';
  return tone;
}

function escapePrintHtml(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMethodLabel(method: string | null | undefined): string {
  if (!method) return '—';
  const map: Record<string, string> = {
    paystack: 'Paystack',
    paystack_refund: 'Paystack Refund',
    mobile_money: 'Mobile Money',
    momo: 'Mobile Money',
    bank_transfer: 'Bank Transfer / EFT',
    cash: 'Cash',
    cheque: 'Cheque',
    cohort_credit: 'Cohort Credit Transfer',
    hubtel: 'Hubtel',
    flutterwave: 'Flutterwave',
    stripe: 'Stripe',
  };
  const key = method.trim().toLowerCase();
  return map[key] ?? method.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Triggers a clean A4 portrait print portal scoped to custom HTML (for Case Dossiers & Credit Notes).
 */
function triggerA4HtmlPrint(portalId: string, bodyHtml: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const styleId = `${portalId}-style`;
  document.getElementById(portalId)?.remove();
  document.getElementById(styleId)?.remove();

  const portal = document.createElement('div');
  portal.id = portalId;
  portal.innerHTML = bodyHtml;

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    #${portalId} { display: none; }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        color: #0f172a !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(#${portalId}) { display: none !important; }
      #${portalId} {
        display: block !important;
        font-family: Inter, system-ui, -apple-system, 'Segoe UI', sans-serif !important;
        color: #0f172a !important;
        line-height: 1.45 !important;
      }
    }
  `;
  document.head.appendChild(style);
  document.body.appendChild(portal);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    portal.remove();
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => window.print(), 60);
  window.setTimeout(cleanup, 60_000);
}

function normalizeInvoiceToModalRecord(
  inv: InvoiceRow,
  eventTitleMap: Map<string, { title: string; start_date: string; end_date: string; location_name: string | null }>,
  invoicePayments: InstallmentRow[] = [],
  invoiceCreditNotes: CreditNoteRow[] = [],
  orgTin?: string | null,
  refundPolicySummary?: string | null
): InvoiceRecord {
  const rawItems = Array.isArray(inv.line_items) ? inv.line_items : [];
  const line_items = rawItems.map((entry) => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const quantity = Number(item.quantity ?? 1) || 1;
    const unit_price = Number(item.unit_price ?? 0) || 0;
    const totalRaw = item.total ?? item.line_total;
    const total =
      totalRaw !== undefined && totalRaw !== null && Number.isFinite(Number(totalRaw))
        ? Number(totalRaw)
        : quantity * unit_price;
    return {
      description: String(item.description ?? 'TSL Academy Programme Fee'),
      quantity,
      unit_price,
      total,
      note: typeof item.note === 'string' ? item.note : null,
    };
  });

  const ev = inv.event_id ? eventTitleMap.get(inv.event_id) : undefined;
  const eventDates =
    ev && ev.start_date
      ? ev.end_date && ev.end_date.slice(0, 10) !== ev.start_date.slice(0, 10)
        ? `${formatDate(ev.start_date)} – ${formatDate(ev.end_date)}`
        : formatDate(ev.start_date)
      : null;

  const rawTaxBreakdown =
    inv.tax_breakdown && typeof inv.tax_breakdown === 'object' && !Array.isArray(inv.tax_breakdown)
      ? (inv.tax_breakdown as Record<string, unknown>)
      : null;

  return {
    id: inv.id,
    invoice_number: inv.invoice_number,
    registration_id: inv.registration_id,
    registration_code: inv.registration_code ?? inv.registration?.registration_code ?? null,
    event_id: inv.event_id,
    event_title: inv.event_title ?? inv.event?.title ?? ev?.title ?? null,
    event_dates: eventDates,
    event_location: inv.event_location ?? ev?.location_name ?? null,
    bill_to_name: inv.bill_to_name,
    bill_to_email: inv.bill_to_email ?? '',
    bill_to_phone: inv.bill_to_phone,
    bill_to_organization: inv.bill_to_organization,
    bill_to_address: inv.bill_to_address,
    bill_to_tin: inv.bill_to_tin,
    currency: inv.currency || 'GHS',
    line_items,
    subtotal: Number(inv.subtotal ?? 0),
    discount_total: Number(inv.discount_total ?? 0),
    tax_rate: Number(inv.tax_rate ?? 0),
    tax_amount: Number(inv.tax_amount ?? 0),
    tax_breakdown: rawTaxBreakdown,
    total_amount: Number(inv.total_amount ?? 0),
    amount_paid: Number(inv.amount_paid ?? 0),
    status: inv.status,
    payment_method: inv.payment_method,
    payment_reference: inv.payment_reference,
    due_date: inv.due_date,
    issued_at: inv.issued_at,
    paid_at: inv.paid_at,
    notes: inv.notes,
    bank_details:
      inv.bank_details && typeof inv.bank_details === 'object' && !Array.isArray(inv.bank_details)
        ? (inv.bank_details as InvoiceRecord['bank_details'])
        : null,
    payments: invoicePayments.map((p) => ({
      id: p.id,
      amount: Number(p.amount ?? 0),
      currency: p.currency,
      payment_method: p.payment_method,
      reference: p.reference,
      received_at: p.received_at,
      notes: p.notes,
    })),
    credit_notes: invoiceCreditNotes.map((cn) => ({
      id: cn.id,
      credit_note_number: cn.credit_note_number,
      amount: Number(cn.amount ?? 0),
      currency: cn.currency,
      reason: cn.reason,
      policy_tier: cn.policy_tier,
      refund_method: cn.refund_method,
      status: cn.status,
      issued_at: cn.issued_at,
      refunded_at: cn.refunded_at,
    })),
    org_tin: orgTin || null,
    refund_policy_summary: refundPolicySummary || null,
    po_number: inv.po_number ?? null,
    po_document_url: inv.po_document_url ?? null,
    payment_terms: inv.payment_terms ?? 'immediate',
    po_approval_status: inv.po_approval_status ?? 'not_required',
    po_review_notes: inv.po_review_notes ?? null,
  };
}

export function FinanceManager() {
  const { settings, contactVisibility, refreshAll } = useCms();
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const fid = useId();
  const tabRefs = useRef<Partial<Record<FinanceTab, HTMLButtonElement | null>>>({});

  const canManage = isSuperAdmin || hasPermission('finance.manage');

  const rawTab = searchParams.get('tab');
  const activeTab: FinanceTab =
    rawTab === 'receipts' ||
    rawTab === 'challenges' ||
    rawTab === 'credit-notes' ||
    rawTab === 'policies' ||
    rawTab === 'webhooks'
      ? rawTab
      : 'invoices';

  const setTab = (tab: FinanceTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_KEYS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_KEYS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const target = TAB_KEYS[nextIdx];
      setTab(target);
      tabRefs.current[target]?.focus();
    }
  };

  // Data state
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [payments, setPayments] = useState<InstallmentRow[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNoteRow[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEventRow[]>([]);
  const [eventsLookup, setEventsLookup] = useState<
    { id: string; title: string; start_date: string; end_date: string; location_name: string | null }[]
  >([]);

  // Policy, GRA Tax & Live FX Feed state
  const [orgTin, setOrgTin] = useState('');
  const [fxUsdRate, setFxUsdRate] = useState<number>(DEFAULT_FX_USD_RATE);
  const [fxAutoSyncEnabled, setFxAutoSyncEnabled] = useState(false);
  const [fxLockedManual, setFxLockedManual] = useState(false);
  const [fxLastSyncedAt, setFxLastSyncedAt] = useState<string | null>(null);
  const [fxSourceLabel, setFxSourceLabel] = useState('Manual / Bank of Ghana Indicative');
  const [syncingFx, setSyncingFx] = useState(false);
  const [savingFxSettings, setSavingFxSettings] = useState(false);
  const [taxConfig, setTaxConfig] = useState<TaxConfig>({ ...DEFAULT_TAX_CONFIG });
  const [refundPolicy, setRefundPolicy] = useState<RefundPolicyConfig>({
    ...DEFAULT_REFUND_POLICY_CONFIG,
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Multi-Currency Settlement Accounts & Invoice Stamps state
  const [settlementConfig, setSettlementConfig] = useState<SettlementAccountsConfig>(() =>
    normalizeSettlementAccountsConfig(
      settings.settlement_accounts_config ?? DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG
    )
  );
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accountDraft, setAccountDraft] = useState<SettlementAccountItem>({
    ...EMPTY_SETTLEMENT_ACCOUNT,
  });
  const [removeAccountTarget, setRemoveAccountTarget] = useState<SettlementAccountItem | null>(
    null
  );

  // Filters, Sort & Pagination: Tab 1 (Invoices)
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [invPoFilter, setInvPoFilter] = useState<'all' | 'has_po' | PoApprovalStatus>('all');
  const [invMethodFilter, setInvMethodFilter] = useState<string>('all');
  const [invDateFrom, setInvDateFrom] = useState('');
  const [invDateTo, setInvDateTo] = useState('');
  const [invSort, setInvSort] = useState<InvoiceSortOption>('issued_desc');
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(10);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  // Corporate PO Review Modal state
  const [poReviewInvoice, setPoReviewInvoice] = useState<InvoiceRow | null>(null);
  const [poReviewNotes, setPoReviewNotes] = useState('');
  const [savingPoReview, setSavingPoReview] = useState(false);

  // Filters, Sort & Pagination: Tab 2 (Challenges)
  const [chalSearch, setChalSearch] = useState('');
  const [chalStatusFilter, setChalStatusFilter] = useState<'all' | 'active' | PaymentChallengeStatus>('all');
  const [chalTypeFilter, setChalTypeFilter] = useState<'all' | PaymentChallengeType>('all');
  const [chalPriorityFilter, setChalPriorityFilter] = useState<'all' | PaymentChallengePriority>('all');
  const [chalDateFrom, setChalDateFrom] = useState('');
  const [chalDateTo, setChalDateTo] = useState('');
  const [chalSort, setChalSort] = useState<ChallengeSortOption>('created_desc');
  const [chalPage, setChalPage] = useState(1);
  const [chalPageSize, setChalPageSize] = useState(10);

  // Filters, Sort & Pagination: Tab 3 (Credit Notes)
  const [cnSearch, setCnSearch] = useState('');
  const [cnStatusFilter, setCnStatusFilter] = useState<'all' | CreditNoteRow['status']>('all');
  const [cnTierFilter, setCnTierFilter] = useState<'all' | CreditNotePolicyTier>('all');
  const [cnDateFrom, setCnDateFrom] = useState('');
  const [cnDateTo, setCnDateTo] = useState('');
  const [cnSort, setCnSort] = useState<CreditNoteSortOption>('issued_desc');
  const [cnPage, setCnPage] = useState(1);
  const [cnPageSize, setCnPageSize] = useState(10);

  // Filters, Sort & Pagination: Tab 5 (Webhooks & Reports)
  const [whSearch, setWhSearch] = useState('');
  const [whProviderFilter, setWhProviderFilter] = useState('all');
  const [whStatusFilter, setWhStatusFilter] = useState('all');
  const [whSigFilter, setWhSigFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [whDateFrom, setWhDateFrom] = useState('');
  const [whDateTo, setWhDateTo] = useState('');
  const [whSort, setWhSort] = useState<WebhookSortOption>('created_desc');
  const [whPage, setWhPage] = useState(1);
  const [whPageSize, setWhPageSize] = useState(10);
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [selectedWebhook, setSelectedWebhook] = useState<WebhookEventRow | null>(null);

  // Filters, Sort & Pagination: Tab 1B (Official Receipts)
  const [recSearch, setRecSearch] = useState('');
  const [recSourceFilter, setRecSourceFilter] = useState<'all' | PaymentReceiptSource>('all');
  const [recStatusFilter, setRecStatusFilter] = useState<'all' | PaymentReceiptStatus>('all');
  const [recDateFrom, setRecDateFrom] = useState('');
  const [recDateTo, setRecDateTo] = useState('');
  const [recSort, setRecSort] = useState<ReceiptSortOption>('issued_desc');
  const [recPage, setRecPage] = useState(1);
  const [recPageSize, setRecPageSize] = useState(10);
  const [downloadingReceiptPdfId, setDownloadingReceiptPdfId] = useState<string | null>(null);

  // Official Receipt Modal, Manual Issuance & Void state
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [viewReceipt, setViewReceipt] = useState<OfficialReceiptRecord | null>(null);
  const [receiptModalLoading, setReceiptModalLoading] = useState(false);
  const [receiptModalError, setReceiptModalError] = useState<string | null>(null);
  const [emailingReceipt, setEmailingReceipt] = useState(false);
  const [receiptEmailStatus, setReceiptEmailStatus] = useState<string | null>(null);
  const [manualReceiptOpen, setManualReceiptOpen] = useState(false);
  const [manualReceiptForm, setManualReceiptForm] = useState<FinanceManualReceiptForm>(
    EMPTY_FINANCE_MANUAL_RECEIPT
  );
  const [savingManualReceipt, setSavingManualReceipt] = useState(false);
  const [voidReceiptTarget, setVoidReceiptTarget] = useState<ReceiptRow | null>(null);
  const [voidReasonDraft, setVoidReasonDraft] = useState('');
  const [voidingReceipt, setVoidingReceipt] = useState(false);

  // Invoice Modal state
  const [viewInvoice, setViewInvoice] = useState<InvoiceRecord | null>(null);
  const [emailingInvoice, setEmailingInvoice] = useState(false);
  const [invoiceEmailStatus, setInvoiceEmailStatus] = useState<string | null>(null);

  // Record Installment Modal
  const [installmentInvoice, setInstallmentInvoice] = useState<InvoiceRow | null>(null);
  const [instForm, setInstForm] = useState({
    amount: '',
    payment_method: 'bank_transfer',
    reference: '',
    received_at: toLocalDateTimeInput(new Date().toISOString()),
    notes: '',
  });
  const [savingInstallment, setSavingInstallment] = useState(false);

  // Issue Credit Note / Refund Modal
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [creditForm, setCreditForm] = useState({
    invoice_id: '',
    challenge_id: '',
    amount: '',
    policy_tier: 'full_refund' as CreditNotePolicyTier,
    refund_method: 'bank_transfer',
    reason: '',
    trigger_paystack_refund: false,
    notes: '',
  });
  const [savingCreditNote, setSavingCreditNote] = useState(false);

  // Log Staff Challenge Modal
  const [logChallengeOpen, setLogChallengeOpen] = useState(false);
  const [staffChallengeForm, setStaffChallengeForm] = useState({
    challenge_type: 'deducted_not_reflected' as PaymentChallengeType,
    priority: 'urgent' as PaymentChallengePriority,
    reporter_name: '',
    reporter_email: '',
    reporter_phone: '',
    registration_code: '',
    invoice_id: '',
    payment_provider: 'paystack',
    transaction_reference: '',
    amount_claimed: '',
    currency: 'GHS',
    deducted_at: '',
    description: '',
    evidence_url: '',
  });
  const [savingStaffChallenge, setSavingStaffChallenge] = useState(false);

  // Case Review & Resolution Drawer/Modal
  const [activeChallenge, setActiveChallenge] = useState<ChallengeRow | null>(null);
  const [caseStatusDraft, setCaseStatusDraft] = useState<PaymentChallengeStatus>('open');
  const [casePriorityDraft, setCasePriorityDraft] = useState<PaymentChallengePriority>('normal');
  const [caseResolutionNotes, setCaseResolutionNotes] = useState('');
  const [savingCase, setSavingCase] = useState(false);
  const [reconcileConfirmOpen, setReconcileConfirmOpen] = useState(false);

  const loadDashboard = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const [apiRes, evRes] = await Promise.all([
        callAdminApi<FinanceDashboardResponse>('/api/finance', { action: 'dashboard' }),
        supabase
          .from('events')
          .select('id, title, start_date, end_date, location_name')
          .order('start_date', { ascending: false }),
      ]);

      if (!evRes.error && evRes.data) {
        setEventsLookup(evRes.data);
      }

      if (apiRes.ok && apiRes.data) {
        const d = apiRes.data;
        setInvoices(Array.isArray(d.invoices) ? d.invoices : []);
        setPayments(Array.isArray(d.payments) ? d.payments : []);
        setCreditNotes(Array.isArray(d.credit_notes) ? d.credit_notes : []);
        setChallenges(Array.isArray(d.challenges) ? d.challenges : []);
        setWebhooks(Array.isArray(d.webhook_events) ? d.webhook_events : []);
        if (Array.isArray(d.receipts)) {
          setReceipts(d.receipts);
        } else {
          const recApiRes = await callAdminApi<{ items?: ReceiptRow[] }>('/api/invoices', {
            action: 'list_receipts',
            page: 1,
            page_size: 200,
          });
          if (recApiRes.ok && Array.isArray(recApiRes.data?.items)) {
            setReceipts(recApiRes.data.items);
          } else {
            const { data: recRows } = await supabase
              .from('payment_receipts')
              .select('*')
              .order('issued_at', { ascending: false })
              .limit(200);
            if (recRows) setReceipts(recRows as ReceiptRow[]);
          }
        }
        setOrgTin(typeof d.org_tin === 'string' ? d.org_tin : '');
        setTaxConfig(parseTaxConfig(d.tax_config));
        setRefundPolicy(parseRefundPolicyConfig(d.refund_policy_config));
        setFxUsdRate(
          typeof d.fx_usd_rate === 'number' && Number.isFinite(d.fx_usd_rate) && d.fx_usd_rate > 0
            ? d.fx_usd_rate
            : DEFAULT_FX_USD_RATE
        );
        if (typeof d.fx_auto_sync_enabled === 'boolean') {
          setFxAutoSyncEnabled(d.fx_auto_sync_enabled);
        }
        if (typeof d.fx_locked_manual === 'boolean') {
          setFxLockedManual(d.fx_locked_manual);
        }
        if (d.fx_last_synced_at !== undefined) {
          setFxLastSyncedAt(d.fx_last_synced_at ?? null);
        }
        if (typeof d.fx_source_label === 'string' && d.fx_source_label.trim()) {
          setFxSourceLabel(d.fx_source_label);
        }
        if (d.settlement_accounts_config !== undefined && d.settlement_accounts_config !== null) {
          setSettlementConfig(normalizeSettlementAccountsConfig(d.settlement_accounts_config));
        }
        // Hydrate FX feed & settlement accounts from site_settings if dashboard response omitted them
        if (
          d.fx_auto_sync_enabled === undefined ||
          d.settlement_accounts_config === undefined
        ) {
          const { data: settingsExtra } = await supabase
            .from('site_settings')
            .select(
              'fx_auto_sync_enabled, fx_locked_manual, fx_last_synced_at, fx_source_label, settlement_accounts_config'
            )
            .limit(1)
            .maybeSingle();
          if (settingsExtra) {
            if (d.fx_auto_sync_enabled === undefined) {
              setFxAutoSyncEnabled(Boolean(settingsExtra.fx_auto_sync_enabled));
              setFxLockedManual(Boolean(settingsExtra.fx_locked_manual));
              setFxLastSyncedAt(settingsExtra.fx_last_synced_at ?? null);
              if (settingsExtra.fx_source_label) setFxSourceLabel(settingsExtra.fx_source_label);
            }
            if (d.settlement_accounts_config === undefined) {
              setSettlementConfig(
                normalizeSettlementAccountsConfig(settingsExtra.settlement_accounts_config)
              );
            }
          }
        }
        return;
      }

      // Direct RLS fallback when standalone Vite preview lacks serverless API middleware
      const [invRes, recRes, payRes, cnRes, chRes, whRes, setRes] = await Promise.all([
        supabase.from('invoices').select('*').order('created_at', { ascending: false }).limit(500),
        supabase
          .from('payment_receipts')
          .select('*')
          .order('issued_at', { ascending: false })
          .limit(200),
        supabase
          .from('invoice_payments')
          .select('*')
          .order('received_at', { ascending: false })
          .limit(500),
        supabase
          .from('credit_notes')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('payment_challenges')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('payment_webhook_events')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('site_settings')
          .select(
            'org_tin, tax_config, refund_policy_config, fx_usd_rate, fx_auto_sync_enabled, fx_locked_manual, fx_last_synced_at, fx_source_label, settlement_accounts_config'
          )
          .limit(1)
          .maybeSingle(),
      ]);

      if (invRes.error && apiRes.error) {
        setLoadError(apiRes.error);
      }
      setInvoices((invRes.data ?? []) as InvoiceRow[]);
      setReceipts((recRes.data ?? []) as ReceiptRow[]);
      setPayments((payRes.data ?? []) as InstallmentRow[]);
      setCreditNotes((cnRes.data ?? []) as CreditNoteRow[]);
      setChallenges((chRes.data ?? []) as ChallengeRow[]);
      setWebhooks((whRes.data ?? []) as WebhookEventRow[]);
      if (setRes.data) {
        setOrgTin(setRes.data.org_tin ?? '');
        setTaxConfig(parseTaxConfig(setRes.data.tax_config));
        setRefundPolicy(parseRefundPolicyConfig(setRes.data.refund_policy_config));
        setFxUsdRate(
          typeof setRes.data.fx_usd_rate === 'number' && setRes.data.fx_usd_rate > 0
            ? setRes.data.fx_usd_rate
            : DEFAULT_FX_USD_RATE
        );
        setFxAutoSyncEnabled(Boolean(setRes.data.fx_auto_sync_enabled));
        setFxLockedManual(Boolean(setRes.data.fx_locked_manual));
        setFxLastSyncedAt(setRes.data.fx_last_synced_at ?? null);
        if (setRes.data.fx_source_label) setFxSourceLabel(setRes.data.fx_source_label);
        setSettlementConfig(
          normalizeSettlementAccountsConfig(setRes.data.settlement_accounts_config)
        );
      }
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Zero-Refresh Real-Time Sync across finance tables (400ms debounce) + tab focus resync
  useEffect(() => {
    let debounceTimer: number | null = null;
    const scheduleSilentReload = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void loadDashboard({ silent: true });
      }, 400);
    };

    const unsubscribe = subscribeToTableChanges(
      'admin-finance-desk-rt',
      FINANCE_REALTIME_TABLES,
      scheduleSilentReload
    );

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadDashboard({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadDashboard]);

  const eventMap = useMemo(
    () => new Map(eventsLookup.map((e) => [e.id, e])),
    [eventsLookup]
  );

  const invoiceMap = useMemo(
    () => new Map(invoices.map((i) => [i.id, i])),
    [invoices]
  );

  const installmentsByInvoice = useMemo(() => {
    const map = new Map<string, InstallmentRow[]>();
    for (const p of payments) {
      const list = map.get(p.invoice_id) ?? [];
      list.push(p);
      map.set(p.invoice_id, list);
    }
    return map;
  }, [payments]);

  const kpis = useMemo(() => {
    const activeInvoices = invoices.filter((i) => i.status !== 'void');
    const totalBilled = activeInvoices.reduce((s, i) => s + Number(i.total_amount ?? 0), 0);
    const totalCollected = activeInvoices.reduce((s, i) => s + Number(i.amount_paid ?? 0), 0);
    const totalOutstanding = activeInvoices.reduce(
      (s, i) => s + Math.max(0, Number(i.total_amount ?? 0) - Number(i.amount_paid ?? 0)),
      0
    );
    const totalRefunded = creditNotes
      .filter((c) => c.status !== 'void')
      .reduce((s, c) => s + Number(c.amount ?? 0), 0);
    const openChallenges = challenges.filter(
      (c) => !PAYMENT_CHALLENGE_STATUS_META[c.status]?.isTerminal
    ).length;
    const urgentChallenges = challenges.filter(
      (c) => !PAYMENT_CHALLENGE_STATUS_META[c.status]?.isTerminal && c.priority === 'urgent'
    ).length;
    const overdueCount = invoices.filter((i) => i.status === 'overdue').length;
    const partialCount = invoices.filter((i) => i.status === 'partially_paid').length;
    const paidCount = invoices.filter((i) => i.status === 'paid').length;
    const pendingPoCount = invoices.filter((i) => i.po_approval_status === 'pending_review').length;
    return {
      totalBilled,
      totalCollected,
      totalOutstanding,
      totalRefunded,
      openChallenges,
      urgentChallenges,
      overdueCount,
      partialCount,
      paidCount,
      pendingPoCount,
    };
  }, [invoices, creditNotes, challenges]);

  // Filtered & Sorted Invoices
  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    const matched = invoices.filter((inv) => {
      if (invStatusFilter !== 'all' && inv.status !== invStatusFilter) return false;
      if (invPoFilter !== 'all') {
        const poStatus = inv.po_approval_status ?? 'not_required';
        if (invPoFilter === 'has_po') {
          if (!inv.po_number && !inv.po_document_url && poStatus === 'not_required') return false;
        } else if (poStatus !== invPoFilter) {
          return false;
        }
      }
      if (invMethodFilter !== 'all') {
        const methodKey = (inv.payment_method ?? '').trim().toLowerCase();
        if (invMethodFilter === 'unassigned') {
          if (methodKey) return false;
        } else if (methodKey !== invMethodFilter) {
          return false;
        }
      }
      if (!matchesIsoDateRange(inv.issued_at || inv.created_at, invDateFrom, invDateTo)) {
        return false;
      }
      if (!q) return true;
      const evTitle = inv.event_title ?? (inv.event_id ? eventMap.get(inv.event_id)?.title ?? '' : '');
      return `${inv.invoice_number} ${inv.bill_to_name} ${inv.bill_to_email ?? ''} ${inv.bill_to_organization ?? ''} ${inv.payment_reference ?? ''} ${inv.registration_code ?? ''} ${inv.payment_method ?? ''} ${inv.po_number ?? ''} ${inv.payment_terms ?? ''} ${evTitle}`
        .toLowerCase()
        .includes(q);
    });

    return [...matched].sort((a, b) => {
      const aIssued = Date.parse(a.issued_at || a.created_at || '') || 0;
      const bIssued = Date.parse(b.issued_at || b.created_at || '') || 0;
      const aDue = a.due_date ? Date.parse(a.due_date) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
      const bDue = b.due_date ? Date.parse(b.due_date) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
      const aTotal = Number(a.total_amount ?? 0);
      const bTotal = Number(b.total_amount ?? 0);
      const aBal = Math.max(0, aTotal - Number(a.amount_paid ?? 0));
      const bBal = Math.max(0, bTotal - Number(b.amount_paid ?? 0));

      switch (invSort) {
        case 'issued_asc':
          return aIssued - bIssued;
        case 'due_asc':
          return aDue - bDue;
        case 'total_desc':
          return bTotal - aTotal;
        case 'total_asc':
          return aTotal - bTotal;
        case 'balance_desc':
          return bBal - aBal;
        case 'number_asc':
          return a.invoice_number.localeCompare(b.invoice_number);
        case 'issued_desc':
        default:
          return bIssued - aIssued;
      }
    });
  }, [invoices, invSearch, invStatusFilter, invPoFilter, invMethodFilter, invDateFrom, invDateTo, invSort, eventMap]);

  const invSlice = useMemo(
    () => paginateItems(filteredInvoices, invPage, invPageSize),
    [filteredInvoices, invPage, invPageSize]
  );

  // Filtered & Sorted Payment Challenges
  const filteredChallenges = useMemo(() => {
    const q = chalSearch.trim().toLowerCase();
    const matched = challenges.filter((c) => {
      if (chalStatusFilter === 'active') {
        if (PAYMENT_CHALLENGE_STATUS_META[c.status]?.isTerminal) return false;
      } else if (chalStatusFilter !== 'all' && c.status !== chalStatusFilter) {
        return false;
      }
      if (chalTypeFilter !== 'all' && c.challenge_type !== chalTypeFilter) return false;
      if (chalPriorityFilter !== 'all' && c.priority !== chalPriorityFilter) return false;
      if (!matchesIsoDateRange(c.created_at, chalDateFrom, chalDateTo)) return false;
      if (!q) return true;
      const linkedInvNo = c.invoice_id ? invoiceMap.get(c.invoice_id)?.invoice_number ?? '' : '';
      return `${c.case_number} ${c.reporter_name} ${c.reporter_email} ${c.reporter_phone ?? ''} ${c.registration_code ?? ''} ${c.transaction_reference ?? ''} ${c.payment_provider ?? ''} ${c.invoice_number ?? ''} ${linkedInvNo} ${c.description}`
        .toLowerCase()
        .includes(q);
    });

    return [...matched].sort((a, b) => {
      const aTime = Date.parse(a.created_at || '') || 0;
      const bTime = Date.parse(b.created_at || '') || 0;
      switch (chalSort) {
        case 'created_asc':
          return aTime - bTime;
        case 'priority_desc': {
          const pDiff =
            (CHALLENGE_PRIORITY_WEIGHT[b.priority] ?? 0) -
            (CHALLENGE_PRIORITY_WEIGHT[a.priority] ?? 0);
          return pDiff !== 0 ? pDiff : bTime - aTime;
        }
        case 'amount_desc':
          return Number(b.amount_claimed ?? 0) - Number(a.amount_claimed ?? 0);
        case 'amount_asc':
          return Number(a.amount_claimed ?? 0) - Number(b.amount_claimed ?? 0);
        case 'case_asc':
          return a.case_number.localeCompare(b.case_number);
        case 'created_desc':
        default:
          return bTime - aTime;
      }
    });
  }, [
    challenges,
    chalSearch,
    chalStatusFilter,
    chalTypeFilter,
    chalPriorityFilter,
    chalDateFrom,
    chalDateTo,
    chalSort,
    invoiceMap,
  ]);

  const chalSlice = useMemo(
    () => paginateItems(filteredChallenges, chalPage, chalPageSize),
    [filteredChallenges, chalPage, chalPageSize]
  );

  // Filtered & Sorted Credit Notes
  const filteredCreditNotes = useMemo(() => {
    const q = cnSearch.trim().toLowerCase();
    const matched = creditNotes.filter((cn) => {
      if (cnStatusFilter !== 'all' && cn.status !== cnStatusFilter) return false;
      if (cnTierFilter !== 'all' && cn.policy_tier !== cnTierFilter) return false;
      if (!matchesIsoDateRange(cn.issued_at || cn.created_at, cnDateFrom, cnDateTo)) return false;
      if (!q) return true;
      const inv = invoiceMap.get(cn.invoice_id);
      return `${cn.credit_note_number} ${cn.invoice_number ?? inv?.invoice_number ?? ''} ${cn.bill_to_name ?? inv?.bill_to_name ?? ''} ${cn.bill_to_organization ?? inv?.bill_to_organization ?? ''} ${cn.reason} ${cn.gateway_refund_ref ?? ''} ${cn.refund_method ?? ''}`
        .toLowerCase()
        .includes(q);
    });

    return [...matched].sort((a, b) => {
      const aTime = Date.parse(a.issued_at || a.created_at || '') || 0;
      const bTime = Date.parse(b.issued_at || b.created_at || '') || 0;
      switch (cnSort) {
        case 'issued_asc':
          return aTime - bTime;
        case 'amount_desc':
          return Number(b.amount ?? 0) - Number(a.amount ?? 0);
        case 'amount_asc':
          return Number(a.amount ?? 0) - Number(b.amount ?? 0);
        case 'number_asc':
          return a.credit_note_number.localeCompare(b.credit_note_number);
        case 'issued_desc':
        default:
          return bTime - aTime;
      }
    });
  }, [creditNotes, cnSearch, cnStatusFilter, cnTierFilter, cnDateFrom, cnDateTo, cnSort, invoiceMap]);

  const cnSlice = useMemo(
    () => paginateItems(filteredCreditNotes, cnPage, cnPageSize),
    [filteredCreditNotes, cnPage, cnPageSize]
  );

  // Filtered & Sorted Webhooks
  const filteredWebhooks = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    const matched = webhooks.filter((w) => {
      if (whProviderFilter !== 'all' && w.provider.toLowerCase() !== whProviderFilter) return false;
      if (whStatusFilter !== 'all' && w.status !== whStatusFilter) return false;
      if (whSigFilter === 'valid' && !w.signature_valid) return false;
      if (whSigFilter === 'invalid' && w.signature_valid) return false;
      if (!matchesIsoDateRange(w.created_at, whDateFrom, whDateTo)) return false;
      if (!q) return true;
      return `${w.provider} ${w.event_type} ${w.reference ?? ''} ${w.external_event_id ?? ''} ${w.status} ${w.error_message ?? ''}`
        .toLowerCase()
        .includes(q);
    });

    return [...matched].sort((a, b) => {
      const aTime = Date.parse(a.created_at || '') || 0;
      const bTime = Date.parse(b.created_at || '') || 0;
      switch (whSort) {
        case 'created_asc':
          return aTime - bTime;
        case 'provider_asc': {
          const cmp = a.provider.localeCompare(b.provider);
          return cmp !== 0 ? cmp : bTime - aTime;
        }
        case 'status_asc': {
          const cmp = a.status.localeCompare(b.status);
          return cmp !== 0 ? cmp : bTime - aTime;
        }
        case 'created_desc':
        default:
          return bTime - aTime;
      }
    });
  }, [webhooks, whSearch, whProviderFilter, whStatusFilter, whSigFilter, whDateFrom, whDateTo, whSort]);

  const whSlice = useMemo(
    () => paginateItems(filteredWebhooks, whPage, whPageSize),
    [filteredWebhooks, whPage, whPageSize]
  );

  // Sample Ghana GRA Tax Preview (GHS 5,000)
  const sampleTaxPreview = useMemo(
    () => calculateGhanaGraTax(5000, taxConfig),
    [taxConfig]
  );

  // Active Challenge Policy Eligibility Calculator
  const activeChallengeEligibility = useMemo(() => {
    if (!activeChallenge) return null;
    const linkedInv = activeChallenge.invoice_id
      ? invoiceMap.get(activeChallenge.invoice_id)
      : undefined;
    const ev =
      (activeChallenge.event_id ? eventMap.get(activeChallenge.event_id) : undefined) ??
      (linkedInv?.event_id ? eventMap.get(linkedInv.event_id) : undefined);
    const eventStart =
      activeChallenge.event_start_date ??
      activeChallenge.event?.start_date ??
      ev?.start_date ??
      null;
    const basisAmount =
      Number(activeChallenge.amount_claimed ?? 0) > 0
        ? Number(activeChallenge.amount_claimed)
        : Number(linkedInv?.amount_paid ?? linkedInv?.total_amount ?? 0);

    if (!eventStart) {
      return {
        eventStart: null as string | null,
        basisAmount,
        result: null,
      };
    }

    return {
      eventStart,
      basisAmount,
      result: evaluateRefundEligibility(
        eventStart,
        basisAmount,
        refundPolicy,
        new Date(activeChallenge.created_at)
      ),
    };
  }, [activeChallenge, invoiceMap, eventMap, refundPolicy]);

  // Open Installment Modal
  const openInstallmentModal = (inv: InvoiceRow) => {
    const remaining = Math.max(
      0,
      Math.round((Number(inv.total_amount ?? 0) - Number(inv.amount_paid ?? 0)) * 100) / 100
    );
    setInstallmentInvoice(inv);
    setInstForm({
      amount: remaining > 0 ? String(remaining) : '',
      payment_method: 'bank_transfer',
      reference: '',
      received_at: toLocalDateTimeInput(new Date().toISOString()),
      notes: '',
    });
  };

  const handleRecordInstallment = async (e: FormEvent) => {
    e.preventDefault();
    if (!installmentInvoice || !canManage) return;
    const amt = Number(instForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('error', 'Enter a valid installment amount greater than zero.');
      return;
    }

    setSavingInstallment(true);
    try {
      const res = await callAdminApi('/api/finance', {
        action: 'record_installment',
        invoice_id: installmentInvoice.id,
        amount: amt,
        payment_method: instForm.payment_method,
        reference: instForm.reference.trim() || undefined,
        received_at: fromLocalDateTimeInput(instForm.received_at) || undefined,
        notes: instForm.notes.trim() || undefined,
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to record installment payment.');
        return;
      }

      notify(
        'success',
        `Recorded ${formatCurrency(amt, installmentInvoice.currency)} payment against ${installmentInvoice.invoice_number}.`
      );
      setInstallmentInvoice(null);
      await loadDashboard();
    } finally {
      setSavingInstallment(false);
    }
  };

  // Open Credit Note / Refund Modal (from Invoice row OR Challenge drawer)
  const openCreditNoteModal = (opts: {
    invoice?: InvoiceRow | null;
    challenge?: ChallengeRow | null;
  }) => {
    const inv =
      opts.invoice ??
      (opts.challenge?.invoice_id ? invoiceMap.get(opts.challenge.invoice_id) : undefined) ??
      null;
    const ch = opts.challenge ?? null;

    let suggestedTier: CreditNotePolicyTier = 'full_refund';
    let suggestedAmount = inv ? Number(inv.amount_paid || inv.total_amount || 0) : 0;

    if (ch) {
      if (ch.challenge_type === 'duplicate_charge') {
        suggestedTier = 'duplicate_charge';
        suggestedAmount = Number(ch.amount_claimed || suggestedAmount);
      } else if (ch.challenge_type === 'deducted_not_reflected') {
        suggestedTier = 'deducted_not_reflected';
        suggestedAmount = Number(ch.amount_claimed || suggestedAmount);
      } else if (activeChallengeEligibility?.result) {
        suggestedTier = activeChallengeEligibility.result.suggested_policy_tier;
        suggestedAmount =
          activeChallengeEligibility.result.refundable_amount > 0
            ? activeChallengeEligibility.result.refundable_amount
            : Number(ch.amount_claimed || suggestedAmount);
      } else {
        suggestedAmount = Number(ch.amount_claimed || suggestedAmount);
      }
    }

    const hasPaystackRef = Boolean(
      (inv?.payment_method?.toLowerCase() === 'paystack' && inv?.payment_reference) ||
        (ch?.payment_provider?.toLowerCase() === 'paystack' && ch?.transaction_reference)
    );

    setCreditForm({
      invoice_id: inv?.id ?? '',
      challenge_id: ch?.id ?? '',
      amount: suggestedAmount > 0 ? String(suggestedAmount) : '',
      policy_tier: suggestedTier,
      refund_method: hasPaystackRef ? 'paystack_refund' : 'bank_transfer',
      reason: ch
        ? `Resolution for Payment Challenge ${ch.case_number} (${PAYMENT_CHALLENGE_TYPE_LABELS[ch.challenge_type].shortLabel})`
        : '',
      trigger_paystack_refund: hasPaystackRef,
      notes: ch?.resolution_notes ?? '',
    });
    setCreditModalOpen(true);
  };

  const selectedCreditInvoice = useMemo(
    () => (creditForm.invoice_id ? invoiceMap.get(creditForm.invoice_id) ?? null : null),
    [creditForm.invoice_id, invoiceMap]
  );

  const selectedCreditInvoiceHasPaystack = useMemo(() => {
    if (!selectedCreditInvoice) return false;
    return (
      selectedCreditInvoice.payment_method?.toLowerCase() === 'paystack' &&
      Boolean(selectedCreditInvoice.payment_reference)
    );
  }, [selectedCreditInvoice]);

  const handleIssueCreditNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!creditForm.invoice_id) {
      notify('error', 'Select the invoice to credit or refund.');
      return;
    }
    const amt = Number(creditForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('error', 'Enter a valid credit note amount greater than zero.');
      return;
    }
    if (!creditForm.reason.trim()) {
      notify('error', 'Provide an auditable reason for issuing this credit note.');
      return;
    }

    setSavingCreditNote(true);
    try {
      const res = await callAdminApi<{
        credit_note?: CreditNoteRow;
        gateway_refund?: { ok?: boolean; message?: string };
        paystack_refund?: { ok?: boolean; message?: string };
      }>('/api/finance', {
        action: 'issue_credit_note',
        invoice_id: creditForm.invoice_id,
        amount: amt,
        reason: creditForm.reason.trim(),
        policy_tier: creditForm.policy_tier,
        refund_method: creditForm.refund_method,
        ...(creditForm.challenge_id ? { challenge_id: creditForm.challenge_id } : {}),
        trigger_paystack_refund: creditForm.trigger_paystack_refund,
        notes: creditForm.notes.trim() || undefined,
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to issue credit note.');
        return;
      }

      const cnNumber = res.data?.credit_note?.credit_note_number ?? 'Credit Note';
      const gatewayMsg =
        res.data?.gateway_refund?.message || res.data?.paystack_refund?.message || '';
      const gatewayNote = gatewayMsg ? ` · ${gatewayMsg}` : '';
      notify('success', `Issued ${cnNumber}${gatewayNote}`);
      setCreditModalOpen(false);
      setActiveChallenge(null);
      await loadDashboard();
    } finally {
      setSavingCreditNote(false);
    }
  };

  // Staff Challenge Creation
  const handleCreateStaffChallenge = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (
      !staffChallengeForm.reporter_name.trim() ||
      !staffChallengeForm.reporter_email.trim() ||
      !staffChallengeForm.description.trim()
    ) {
      notify('error', 'Reporter name, email address, and incident description are required.');
      return;
    }

    setSavingStaffChallenge(true);
    try {
      const res = await callAdminApi<{ case_number?: string; challenge?: ChallengeRow }>(
        '/api/finance',
        {
          action: 'create_challenge_staff',
          challenge_type: staffChallengeForm.challenge_type,
          priority: staffChallengeForm.priority,
          reporter_name: staffChallengeForm.reporter_name.trim(),
          reporter_email: staffChallengeForm.reporter_email.trim().toLowerCase(),
          reporter_phone: staffChallengeForm.reporter_phone.trim() || undefined,
          registration_code: staffChallengeForm.registration_code.trim().toUpperCase() || undefined,
          invoice_id: staffChallengeForm.invoice_id || undefined,
          payment_provider: staffChallengeForm.payment_provider || undefined,
          transaction_reference: staffChallengeForm.transaction_reference.trim() || undefined,
          amount_claimed: Number(staffChallengeForm.amount_claimed) || 0,
          currency: staffChallengeForm.currency || 'GHS',
          deducted_at: fromLocalDateTimeInput(staffChallengeForm.deducted_at) || undefined,
          description: staffChallengeForm.description.trim(),
          evidence_url: staffChallengeForm.evidence_url.trim() || undefined,
        }
      );

      if (!res.ok) {
        notify('error', res.error || 'Unable to log payment challenge.');
        return;
      }

      const caseNum = res.data?.case_number ?? res.data?.challenge?.case_number ?? 'new case';
      notify('success', `Logged Payment Challenge ${caseNum}.`);
      setLogChallengeOpen(false);
      setStaffChallengeForm({
        challenge_type: 'deducted_not_reflected',
        priority: 'urgent',
        reporter_name: '',
        reporter_email: '',
        reporter_phone: '',
        registration_code: '',
        invoice_id: '',
        payment_provider: 'paystack',
        transaction_reference: '',
        amount_claimed: '',
        currency: 'GHS',
        deducted_at: '',
        description: '',
        evidence_url: '',
      });
      await loadDashboard();
    } finally {
      setSavingStaffChallenge(false);
    }
  };

  // Open Challenge Review Drawer
  const openChallengeDrawer = (c: ChallengeRow) => {
    setActiveChallenge(c);
    setCaseStatusDraft(c.status);
    setCasePriorityDraft(c.priority);
    setCaseResolutionNotes(c.resolution_notes ?? '');
  };

  const handleUpdateChallenge = async (reconcileAsPaid = false) => {
    if (!activeChallenge || !canManage) return;
    setSavingCase(true);
    try {
      const res = await callAdminApi<{ challenge?: ChallengeRow }>('/api/finance', {
        action: 'update_challenge',
        id: activeChallenge.id,
        status: reconcileAsPaid ? 'reconciled_paid' : caseStatusDraft,
        priority: casePriorityDraft,
        resolution_notes: caseResolutionNotes.trim() || undefined,
        reconcile_as_paid: reconcileAsPaid,
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to update payment challenge.');
        return;
      }

      notify(
        'success',
        reconcileAsPaid
          ? `Case ${activeChallenge.case_number} reconciled and registration marked Paid & Confirmed.`
          : `Updated case ${activeChallenge.case_number}.`
      );
      setReconcileConfirmOpen(false);
      setActiveChallenge(null);
      await loadDashboard();
    } finally {
      setSavingCase(false);
    }
  };

  // Save Finance Policy & GRA Tax Configuration
  const handleSaveFinancePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!Number.isFinite(fxUsdRate) || fxUsdRate <= 0) {
      notify('error', 'Indicative USD exchange rate must be a positive number.');
      return;
    }

    setSavingPolicy(true);
    try {
      const [res, fxRes] = await Promise.all([
        callAdminApi('/api/finance', {
          action: 'update_finance_policy',
          org_tin: orgTin.trim() || null,
          tax_config: taxConfig,
          refund_policy_config: refundPolicy,
          fx_usd_rate: Number(fxUsdRate),
        }),
        callAdminApi('/api/finance', {
          action: 'save_fx_settings',
          fx_usd_rate: Number(fxUsdRate),
          fx_auto_sync_enabled: fxAutoSyncEnabled,
          fx_locked_manual: fxLockedManual,
          fx_source_label: fxSourceLabel.trim() || 'Manual / Bank of Ghana Indicative',
        }),
      ]);

      if (!res.ok) {
        notify('error', res.error || 'Unable to save finance and tax policy.');
        return;
      }
      if (!fxRes.ok) {
        notify('info', fxRes.error || 'Saved tax/refund policy, but FX feed toggles could not be updated.');
      } else {
        notify('success', 'Saved Refund, Payment Dispute, Ghana GRA Tax, and FX configuration live.');
      }
      await loadDashboard();
    } finally {
      setSavingPolicy(false);
    }
  };

  // Save Live Multi-Currency FX Feed Settings
  const handleSaveFxSettings = async () => {
    if (!canManage) return;
    if (!Number.isFinite(fxUsdRate) || fxUsdRate <= 0) {
      notify('error', 'Indicative USD exchange rate must be a positive number.');
      return;
    }
    setSavingFxSettings(true);
    try {
      const res = await callAdminApi<{
        fx_usd_rate?: number;
        fx_auto_sync_enabled?: boolean;
        fx_locked_manual?: boolean;
        fx_source_label?: string;
      }>('/api/finance', {
        action: 'save_fx_settings',
        fx_usd_rate: Number(fxUsdRate),
        fx_auto_sync_enabled: fxAutoSyncEnabled,
        fx_locked_manual: fxLockedManual,
        fx_source_label: fxSourceLabel.trim() || 'Manual / Bank of Ghana Indicative',
      });

      if (!res.ok) {
        // Direct fallback when running without serverless middleware
        const { error } = await supabase
          .from('site_settings')
          .update({
            fx_usd_rate: Number(fxUsdRate),
            fx_auto_sync_enabled: fxAutoSyncEnabled,
            fx_locked_manual: fxLockedManual,
            fx_source_label: fxSourceLabel.trim() || 'Manual / Bank of Ghana Indicative',
          })
          .eq('singleton_key', 'default');
        if (error) {
          notify('error', res.error || error.message);
          return;
        }
      }
      notify('success', 'Saved Multi-Currency FX feed preferences.');
      await loadDashboard();
    } finally {
      setSavingFxSettings(false);
    }
  };

  // Trigger Live USD/GHS FX Rate Sync Now
  const handleSyncLiveFxNow = async () => {
    if (!canManage) return;
    setSyncingFx(true);
    try {
      const res = await callAdminApi<{
        rate?: number;
        fx_usd_rate?: number;
        fx_last_synced_at?: string;
        fx_source_label?: string;
        message?: string;
      }>('/api/finance', {
        action: 'sync_fx_rate',
        force: true,
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to sync live USD/GHS exchange rate.');
        return;
      }

      const nextRate = res.data?.fx_usd_rate ?? res.data?.rate;
      if (typeof nextRate === 'number' && Number.isFinite(nextRate) && nextRate > 0) {
        setFxUsdRate(nextRate);
      }
      if (res.data?.fx_last_synced_at) setFxLastSyncedAt(res.data.fx_last_synced_at);
      if (res.data?.fx_source_label) setFxSourceLabel(res.data.fx_source_label);

      notify(
        'success',
        res.data?.message ||
          (nextRate
            ? `Synced live exchange rate: 1 USD = GHS ${nextRate.toFixed(2)}.`
            : 'Synced live USD/GHS exchange rate.')
      );
      await loadDashboard();
    } finally {
      setSyncingFx(false);
    }
  };

  // Multi-Currency Settlement Accounts & Invoice Stamps Persistence
  const saveSettlementAccountsConfig = async (
    nextConfig: SettlementAccountsConfig,
    successMessage = 'Saved multi-currency settlement accounts and invoice stamp settings.'
  ): Promise<boolean> => {
    if (!canManage) return false;
    const normalized = normalizeSettlementAccountsConfig(nextConfig);
    setSavingSettlement(true);
    try {
      const res = await callAdminApi<{ settlement_accounts_config?: unknown }>('/api/finance', {
        action: 'save_settlement_accounts',
        settlement_accounts_config: normalized,
      });

      if (!res.ok) {
        const { data: fallbackRow, error } = await supabase
          .from('site_settings')
          .update({ settlement_accounts_config: normalized as unknown as Json })
          .eq('singleton_key', 'default')
          .select('id')
          .maybeSingle();

        if (error || !fallbackRow) {
          notify(
            'error',
            res.error ||
              error?.message ||
              'Unable to save settlement accounts and invoice stamp settings.'
          );
          return false;
        }

        await logAudit(actor, {
          action: 'finance.settlement_accounts_updated',
          entityType: 'site_settings',
          entityId: fallbackRow.id,
          summary: `Updated ${normalized.accounts.length} settlement account(s) and invoice stamp configuration`,
          metadata: {
            account_count: normalized.accounts.length,
            currencies: Array.from(new Set(normalized.accounts.map((a) => a.currency))),
            show_status_stamp: normalized.stamps.show_status_stamp,
          },
        });
      }

      const persisted = res.data?.settlement_accounts_config
        ? normalizeSettlementAccountsConfig(res.data.settlement_accounts_config)
        : normalized;
      setSettlementConfig(persisted);
      notify('success', successMessage);
      void refreshAll();
      await loadDashboard();
      return true;
    } finally {
      setSavingSettlement(false);
    }
  };

  const openAddSettlementAccount = () => {
    setEditingAccountId(null);
    setAccountDraft({
      ...EMPTY_SETTLEMENT_ACCOUNT,
      currency: 'GHS',
      account_name: settings.org_name ? `${settings.org_name} Ltd` : 'TSL Sustainability Ltd',
      is_default: false,
    });
    setAccountModalOpen(true);
  };

  const openEditSettlementAccount = (acct: SettlementAccountItem) => {
    setEditingAccountId(acct.id);
    setAccountDraft({ ...acct });
    setAccountModalOpen(true);
  };

  const handleSaveAccountDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const currency = (accountDraft.currency || 'GHS').trim().toUpperCase().slice(0, 8);
    const label = accountDraft.label.trim() || `${currency} Settlement Account`;
    const bankName = accountDraft.bank_name.trim();
    const momoNumber = accountDraft.momo_number.trim();
    const momoMerchantId = accountDraft.momo_merchant_id.trim();

    if (!bankName && !momoNumber && !momoMerchantId) {
      notify(
        'error',
        'Provide at least a bank name or Mobile Money settlement number / Merchant ID.'
      );
      return;
    }

    const nextId =
      editingAccountId ||
      `${currency.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const existingOthers = settlementConfig.accounts.filter((a) => a.id !== nextId);
    const hasCurrencyDefault = existingOthers.some(
      (a) => a.currency.toUpperCase() === currency && a.is_default
    );
    const shouldBeDefault = accountDraft.is_default || !hasCurrencyDefault;

    const preparedItem: SettlementAccountItem = {
      ...accountDraft,
      id: nextId,
      currency,
      label,
      bank_name: bankName,
      branch: accountDraft.branch.trim(),
      account_name: accountDraft.account_name.trim() || 'TSL Sustainability Ltd',
      account_number: accountDraft.account_number.trim(),
      swift_code: accountDraft.swift_code.trim().toUpperCase(),
      momo_network: accountDraft.momo_network.trim(),
      momo_number: momoNumber,
      momo_merchant_id: momoMerchantId,
      is_default: shouldBeDefault,
    };

    const nextAccounts = (
      editingAccountId
        ? settlementConfig.accounts.map((a) => (a.id === editingAccountId ? preparedItem : a))
        : [...settlementConfig.accounts, preparedItem]
    ).map((a) => {
      if (shouldBeDefault && a.currency.toUpperCase() === currency && a.id !== nextId) {
        return { ...a, is_default: false };
      }
      return a;
    });

    const ok = await saveSettlementAccountsConfig(
      { ...settlementConfig, accounts: nextAccounts },
      editingAccountId
        ? `Updated ${currency} settlement account "${label}".`
        : `Added ${currency} settlement account "${label}".`
    );
    if (ok) {
      setAccountModalOpen(false);
      setEditingAccountId(null);
    }
  };

  const handleSetDefaultAccount = async (target: SettlementAccountItem) => {
    if (!canManage || target.is_default) return;
    const targetCurrency = target.currency.toUpperCase();
    const nextAccounts = settlementConfig.accounts.map((a) =>
      a.currency.toUpperCase() === targetCurrency
        ? { ...a, is_default: a.id === target.id }
        : a
    );
    await saveSettlementAccountsConfig(
      { ...settlementConfig, accounts: nextAccounts },
      `Set "${target.label}" as the default ${targetCurrency} settlement account.`
    );
  };

  const handleConfirmRemoveAccount = async () => {
    if (!canManage || !removeAccountTarget) return;
    if (settlementConfig.accounts.length <= 1) {
      notify('error', 'At least one settlement account must remain configured.');
      setRemoveAccountTarget(null);
      return;
    }

    const removed = removeAccountTarget;
    const remaining = settlementConfig.accounts.filter((a) => a.id !== removed.id);
    const removedCurrency = removed.currency.toUpperCase();
    const needsFallbackDefault =
      removed.is_default &&
      !remaining.some((a) => a.currency.toUpperCase() === removedCurrency && a.is_default);

    let promoted = false;
    const nextAccounts = remaining.map((a) => {
      if (needsFallbackDefault && !promoted && a.currency.toUpperCase() === removedCurrency) {
        promoted = true;
        return { ...a, is_default: true };
      }
      return a;
    });

    const ok = await saveSettlementAccountsConfig(
      { ...settlementConfig, accounts: nextAccounts },
      `Removed settlement account "${removed.label}".`
    );
    if (ok) {
      setRemoveAccountTarget(null);
    }
  };

  const updateStampField = <K extends keyof InvoiceStampsConfig>(
    key: K,
    value: InvoiceStampsConfig[K]
  ) => {
    setSettlementConfig((prev) => ({
      ...prev,
      stamps: {
        ...prev.stamps,
        [key]: value,
      },
    }));
  };

  const handleResetStampDefaults = () => {
    setSettlementConfig((prev) => ({
      ...prev,
      stamps: { ...DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG.stamps },
    }));
    notify(
      'info',
      'Restored default invoice status stamp labels and footer terms. Select Save Stamps & Footer Terms to apply.'
    );
  };

  // Corporate PO Review Actions
  const openPoReviewModal = (inv: InvoiceRow) => {
    setPoReviewInvoice(inv);
    setPoReviewNotes(inv.po_review_notes ?? '');
  };

  const handlePoDecision = async (decision: 'approve_po' | 'reject_po') => {
    if (!poReviewInvoice || !canManage) return;
    const notes = poReviewNotes.trim();
    if (decision === 'reject_po' && !notes) {
      notify('error', 'Provide clear rejection notes so the corporate client knows how to resubmit.');
      return;
    }

    setSavingPoReview(true);
    try {
      const res = await callAdminApi<{
        message?: string;
        seats_confirmed?: number;
        email_sent?: boolean;
      }>('/api/finance', {
        action: decision,
        invoice_id: poReviewInvoice.id,
        review_notes: notes || undefined,
        ...(decision === 'approve_po' ? { send_email: true } : {}),
      });
      if (!res.ok) {
        notify(
          'error',
          res.error ||
            (decision === 'approve_po' ? 'Unable to approve Corporate PO.' : 'Unable to reject Corporate PO.')
        );
        return;
      }

      notify(
        'success',
        res.data?.message ||
          (decision === 'approve_po'
            ? `Approved PO ${poReviewInvoice.po_number || ''} for ${poReviewInvoice.invoice_number}, confirmed delegate seats, and emailed official Net invoice PDF.`
            : `Rejected PO for ${poReviewInvoice.invoice_number}.`)
      );
      setPoReviewInvoice(null);
      setPoReviewNotes('');
      await loadDashboard();
    } finally {
      setSavingPoReview(false);
    }
  };

  // Download Official Server-Generated Invoice PDF (pdf-lib)
  const handleDownloadServerPdf = async (inv: InvoiceRow) => {
    setDownloadingPdfId(inv.id);
    try {
      const token = await getAccessToken();
      const response = await fetch(
        `/api/invoices?action=download_pdf&id=${encodeURIComponent(inv.id)}`,
        {
          method: 'GET',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!response.ok) {
        let errText = `Server PDF failed (${response.status}).`;
        try {
          const json = (await response.json()) as { error?: string };
          if (json?.error) errText = json.error;
        } catch {
          // non-JSON response
        }
        throw new Error(errText);
      }
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/pdf')) {
        throw new Error('Server PDF endpoint is unavailable in standalone dev mode. Use View / A4 print.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tsl-invoice-${inv.invoice_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      notify('success', `Downloaded official PDF for ${inv.invoice_number}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to download server PDF.');
    } finally {
      setDownloadingPdfId(null);
    }
  };

  // Email Invoice from InvoiceModal
  const handleEmailActiveInvoice = async () => {
    if (!viewInvoice?.id) return;
    setEmailingInvoice(true);
    setInvoiceEmailStatus(null);
    try {
      const res = await callAdminApi<{ message?: string }>('/api/notifications', {
        action: 'send_invoice_email',
        invoice_id: viewInvoice.id,
      });
      if (res.ok) {
        const msg = res.data?.message || `Dispatched invoice ${viewInvoice.invoice_number} to ${viewInvoice.bill_to_email}.`;
        setInvoiceEmailStatus(msg);
        notify('success', msg);
      } else {
        notify('error', res.error || 'Failed to email invoice.');
      }
    } finally {
      setEmailingInvoice(false);
    }
  };

  // Filtered, sorted & paginated Official Receipts
  const filteredReceipts = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    const list = receipts.filter((r) => {
      if (recSourceFilter !== 'all' && r.receipt_source !== recSourceFilter) return false;
      if (recStatusFilter !== 'all' && r.status !== recStatusFilter) return false;
      if (!matchesIsoDateRange(r.issued_at || r.payment_date, recDateFrom, recDateTo)) return false;
      if (!q) return true;
      const linkedInv = r.invoice_id ? invoiceMap.get(r.invoice_id) : undefined;
      const linkedEv = r.event_id ? eventMap.get(r.event_id) : undefined;
      const hay = [
        r.receipt_number,
        r.invoice_number ?? linkedInv?.invoice_number ?? '',
        r.registration_code ?? linkedInv?.registration_code ?? '',
        r.payer_name,
        r.payer_email ?? '',
        r.payer_organization ?? '',
        r.gateway_reference ?? '',
        r.payment_method ?? '',
        r.support_reason ?? '',
        r.event_title ?? linkedEv?.title ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) => {
      switch (recSort) {
        case 'issued_asc':
          return (a.issued_at || a.created_at).localeCompare(b.issued_at || b.created_at);
        case 'amount_desc':
          return Number(b.amount_paid ?? 0) - Number(a.amount_paid ?? 0);
        case 'amount_asc':
          return Number(a.amount_paid ?? 0) - Number(b.amount_paid ?? 0);
        case 'number_asc':
          return a.receipt_number.localeCompare(b.receipt_number);
        case 'issued_desc':
        default:
          return (b.issued_at || b.created_at).localeCompare(a.issued_at || a.created_at);
      }
    });
  }, [
    receipts,
    recSearch,
    recSourceFilter,
    recStatusFilter,
    recDateFrom,
    recDateTo,
    recSort,
    invoiceMap,
    eventMap,
  ]);

  const recSlice = useMemo(
    () => paginateItems(filteredReceipts, recPage, recPageSize),
    [filteredReceipts, recPage, recPageSize]
  );

  // Open Official Receipt Modal (either directly from a row or fetching/ensuring via /api/invoices)
  const openOfficialReceiptModal = async (params: {
    receiptRow?: ReceiptRow;
    receiptId?: string;
    invoiceId?: string;
    registrationId?: string;
  }) => {
    setReceiptModalOpen(true);
    setReceiptModalError(null);
    setReceiptEmailStatus(null);

    if (params.receiptRow) {
      setReceiptModalLoading(false);
      setViewReceipt(
        normalizeFinanceReceiptRecord(params.receiptRow as unknown as Record<string, unknown>, {
          eventMap,
          invoiceMap,
          orgTin,
        })
      );
      return;
    }

    setReceiptModalLoading(true);
    setViewReceipt(null);
    try {
      const res = await callAdminApi<{
        receipt?: Record<string, unknown>;
        event?: Record<string, unknown> | null;
        site?: Record<string, unknown> | null;
      }>('/api/invoices', {
        action: 'get_receipt',
        ...(params.receiptId ? { receipt_id: params.receiptId } : {}),
        ...(params.invoiceId ? { invoice_id: params.invoiceId } : {}),
        ...(params.registrationId ? { registration_id: params.registrationId } : {}),
      });
      if (!res.ok || !res.data?.receipt) {
        setReceiptModalError(res.error || 'Unable to load official payment receipt.');
        return;
      }
      setViewReceipt(
        normalizeFinanceReceiptRecord(res.data.receipt, {
          eventMap,
          invoiceMap,
          orgTin,
          eventObj: res.data.event ?? null,
          siteObj: res.data.site ?? null,
        })
      );
    } finally {
      setReceiptModalLoading(false);
    }
  };

  // Direct Server Receipt PDF Download
  const handleDownloadReceiptPdf = async (rec: ReceiptRow) => {
    setDownloadingReceiptPdfId(rec.id);
    try {
      const token = await getAccessToken();
      const response = await fetch(
        `/api/invoices?action=download_receipt_pdf&receipt_id=${encodeURIComponent(rec.id)}`,
        {
          method: 'GET',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!response.ok) {
        let errText = `Server Receipt PDF failed (${response.status}).`;
        try {
          const json = (await response.json()) as { error?: string };
          if (json?.error) errText = json.error;
        } catch {
          // ignore
        }
        throw new Error(errText);
      }
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/pdf')) {
        throw new Error('Server Receipt PDF endpoint is unavailable in standalone dev mode. Use View / Print.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tsl-receipt-${rec.receipt_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      notify('success', `Downloaded official PDF for ${rec.receipt_number}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloadingReceiptPdfId(null);
    }
  };

  // Email Official Receipt from OfficialReceiptModal
  const handleEmailActiveReceipt = async () => {
    if (!viewReceipt || !canManage) return;
    setEmailingReceipt(true);
    setReceiptEmailStatus(null);
    try {
      const res = await callAdminApi<{ receipt_number?: string; recipient?: string; message?: string }>(
        '/api/notifications',
        {
          action: 'send_receipt_email',
          ...(viewReceipt.id ? { receipt_id: viewReceipt.id } : {}),
          ...(viewReceipt.invoice_id ? { invoice_id: viewReceipt.invoice_id } : {}),
          ...(viewReceipt.registration_id ? { registration_id: viewReceipt.registration_id } : {}),
        }
      );
      if (res.ok) {
        const msg =
          res.data?.message ||
          `Dispatched official receipt ${res.data?.receipt_number || viewReceipt.receipt_number} to ${res.data?.recipient || viewReceipt.payer_email || 'client'}.`;
        setReceiptEmailStatus(msg);
        notify('success', msg);
      } else {
        notify('error', res.error || 'Failed to email official receipt.');
      }
    } finally {
      setEmailingReceipt(false);
    }
  };

  // Manual Official Receipt Issuance (Finance / Support Desk)
  const applyInvoiceToManualReceiptForm = (invoiceId: string) => {
    if (!invoiceId) {
      setManualReceiptForm((prev) => ({
        ...prev,
        selectedInvoiceId: '',
        registrationId: '',
      }));
      return;
    }
    const inv = invoiceMap.get(invoiceId);
    if (!inv) return;
    const isUnsettled = inv.status !== 'paid' && inv.status !== 'void';
    const balance = Math.max(0, Number(inv.total_amount ?? 0) - Number(inv.amount_paid ?? 0));
    const method = (inv.payment_method || 'bank_transfer').toLowerCase();
    const source: PaymentReceiptSource =
      method === 'bank_transfer'
        ? 'bank_transfer'
        : method === 'mobile_money'
          ? 'mobile_money'
          : method === 'paystack' || method === 'stripe' || method === 'hubtel' || method === 'flutterwave'
            ? 'gateway'
            : 'manual_support';
    setManualReceiptForm({
      selectedInvoiceId: inv.id,
      registrationId: inv.registration_id ?? '',
      payerName: inv.bill_to_name || '',
      payerEmail: inv.bill_to_email || '',
      payerPhone: inv.bill_to_phone || '',
      payerOrganization: inv.bill_to_organization || '',
      payerTin: inv.bill_to_tin || '',
      currency: (inv.currency || 'GHS').toUpperCase(),
      amountPaid: String(isUnsettled && balance > 0 ? balance : Number(inv.amount_paid || inv.total_amount || 0)),
      paymentDate: toLocalDateTimeInput(inv.paid_at || new Date().toISOString()),
      receiptSource: source,
      paymentMethod: inv.payment_method || 'bank_transfer',
      gatewayProvider:
        method === 'paystack' || method === 'stripe' || method === 'hubtel' || method === 'flutterwave'
          ? method
          : '',
      gatewayReference: inv.payment_reference || '',
      supportReason: isUnsettled ? 'Bank transfer settled' : 'Client support request',
      notes: '',
      confirmPayment: isUnsettled,
    });
  };

  const openFinanceManualReceiptModal = (preselectInvoice?: InvoiceRow) => {
    setManualReceiptForm({
      ...EMPTY_FINANCE_MANUAL_RECEIPT,
      paymentDate: toLocalDateTimeInput(new Date().toISOString()),
    });
    if (preselectInvoice) {
      applyInvoiceToManualReceiptForm(preselectInvoice.id);
    }
    setManualReceiptOpen(true);
  };

  const handleSubmitFinanceManualReceipt = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to issue official receipts.');
      return;
    }
    const amt = Number(manualReceiptForm.amountPaid);
    if (!Number.isFinite(amt) || amt < 0) {
      notify('error', 'Enter a valid non-negative amount paid.');
      return;
    }
    if (!manualReceiptForm.payerName.trim()) {
      notify('error', 'Payer name is required.');
      return;
    }

    setSavingManualReceipt(true);
    try {
      const res = await callAdminApi<{
        created?: boolean;
        receipt?: Record<string, unknown>;
        event?: Record<string, unknown> | null;
        site?: Record<string, unknown> | null;
      }>('/api/invoices', {
        action: 'issue_manual_receipt',
        ...(manualReceiptForm.selectedInvoiceId
          ? { invoice_id: manualReceiptForm.selectedInvoiceId }
          : {}),
        ...(manualReceiptForm.registrationId
          ? { registration_id: manualReceiptForm.registrationId }
          : {}),
        payer_name: manualReceiptForm.payerName.trim(),
        payer_email: manualReceiptForm.payerEmail.trim() || null,
        payer_phone: manualReceiptForm.payerPhone.trim() || null,
        payer_organization: manualReceiptForm.payerOrganization.trim() || null,
        payer_tin: manualReceiptForm.payerTin.trim() || null,
        currency: manualReceiptForm.currency.trim().toUpperCase() || 'GHS',
        amount_paid: amt,
        payment_date:
          fromLocalDateTimeInput(manualReceiptForm.paymentDate) || new Date().toISOString(),
        receipt_source: manualReceiptForm.receiptSource,
        payment_method: manualReceiptForm.paymentMethod.trim() || 'bank_transfer',
        gateway_provider: manualReceiptForm.gatewayProvider.trim() || null,
        gateway_reference: manualReceiptForm.gatewayReference.trim() || null,
        support_reason: manualReceiptForm.supportReason.trim() || null,
        notes: manualReceiptForm.notes.trim() || null,
        confirm_payment: manualReceiptForm.confirmPayment,
      });

      if (!res.ok || !res.data?.receipt) {
        notify('error', res.error || 'Unable to issue official receipt.');
        return;
      }

      const normalized = normalizeFinanceReceiptRecord(res.data.receipt, {
        eventMap,
        invoiceMap,
        orgTin,
        eventObj: res.data.event ?? null,
        siteObj: res.data.site ?? null,
      });

      await logAudit(actor, {
        action: 'payment_receipt.manual_issue',
        entityType: 'payment_receipts',
        entityId: normalized.id ?? null,
        summary: `Issued official receipt ${normalized.receipt_number} (${formatCurrency(normalized.amount_paid, normalized.currency)}) for ${normalized.payer_name}`,
      });

      setManualReceiptOpen(false);
      notify('success', `Official receipt ${normalized.receipt_number} issued.`);
      await loadDashboard({ silent: true });

      setReceiptModalError(null);
      setReceiptEmailStatus(null);
      setReceiptModalLoading(false);
      setViewReceipt(normalized);
      setReceiptModalOpen(true);
    } finally {
      setSavingManualReceipt(false);
    }
  };

  // Void Official Receipt
  const handleConfirmVoidReceipt = async () => {
    if (!voidReceiptTarget || !canManage) return;
    const reason = voidReasonDraft.trim();
    if (reason.length < 4) {
      notify('error', 'Provide a brief reason (at least 4 characters) before voiding a receipt.');
      return;
    }
    setVoidingReceipt(true);
    try {
      const res = await callAdminApi<{ receipt?: ReceiptRow }>('/api/invoices', {
        action: 'void_receipt',
        receipt_id: voidReceiptTarget.id,
        void_reason: reason,
      });
      if (!res.ok) {
        notify('error', res.error || 'Unable to void official receipt.');
        return;
      }
      await logAudit(actor, {
        action: 'payment_receipt.void',
        entityType: 'payment_receipts',
        entityId: voidReceiptTarget.id,
        summary: `Voided official receipt ${voidReceiptTarget.receipt_number}: ${reason}`,
      });
      notify('success', `Receipt ${voidReceiptTarget.receipt_number} marked as void.`);
      setVoidReceiptTarget(null);
      setVoidReasonDraft('');
      await loadDashboard({ silent: true });
    } finally {
      setVoidingReceipt(false);
    }
  };

  // Print Case Dossier
  const printChallengeDossier = (c: ChallengeRow) => {
    const linkedInv = c.invoice_id ? invoiceMap.get(c.invoice_id) : undefined;
    const typeMeta = PAYMENT_CHALLENGE_TYPE_LABELS[c.challenge_type];
    const statusMeta = PAYMENT_CHALLENGE_STATUS_META[c.status];
    const orgName = settings.org_name || 'TSL Sustainability Ltd.';
    const logoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;

    const html = `
      <div style="max-width:780px;margin:0 auto;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
        <div style="height:8px;background:linear-gradient(90deg,#024526,#0C6460,#B45309);"></div>
        <div style="padding:24px 28px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e2e8f0;padding-bottom:16px;gap:16px;">
            <div style="display:flex;gap:12px;align-items:center;">
              <img src="${escapePrintHtml(logoUrl)}" alt="" style="width:48px;height:48px;object-fit:contain;border:1px solid #e2e8f0;border-radius:8px;padding:4px;" />
              <div>
                <div style="font-size:17px;font-weight:800;color:#024526;">${escapePrintHtml(orgName)}</div>
                <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#0C6460;text-transform:uppercase;">Finance &amp; Payment Reconciliation Desk</div>
                ${orgTin ? `<div style="font-size:11px;color:#475569;font-family:monospace;">GRA TIN: ${escapePrintHtml(orgTin)}</div>` : ''}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;color:#0C6460;text-transform:uppercase;">Payment Challenge Dossier</div>
              <div style="font-size:18px;font-weight:800;font-family:monospace;color:#0f172a;">${escapePrintHtml(c.case_number)}</div>
              <div style="font-size:11px;font-weight:700;color:#024526;margin-top:4px;">STATUS: ${escapePrintHtml(statusMeta.label.toUpperCase())} · PRIORITY: ${escapePrintHtml(c.priority.toUpperCase())}</div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;font-size:12px;">
            <div>
              <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Reporter Details</div>
              <div style="font-weight:700;font-size:13px;margin-top:4px;">${escapePrintHtml(c.reporter_name)}</div>
              <div>${escapePrintHtml(c.reporter_email)}</div>
              ${c.reporter_phone ? `<div>${escapePrintHtml(c.reporter_phone)}</div>` : ''}
            </div>
            <div>
              <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Transaction &amp; Claim Details</div>
              <div style="margin-top:4px;"><strong>Category:</strong> ${escapePrintHtml(typeMeta.label)}</div>
              <div><strong>Amount Claimed:</strong> ${escapePrintHtml(formatCurrency(c.amount_claimed, c.currency))}</div>
              <div><strong>Provider:</strong> ${escapePrintHtml(formatMethodLabel(c.payment_provider))}</div>
              <div><strong>Transaction Ref:</strong> <span style="font-family:monospace;">${escapePrintHtml(c.transaction_reference || '—')}</span></div>
              <div><strong>Registration / Invoice:</strong> <span style="font-family:monospace;">${escapePrintHtml(c.registration_code || '—')} / ${escapePrintHtml(linkedInv?.invoice_number || c.invoice_number || '—')}</span></div>
              <div><strong>Deducted At:</strong> ${escapePrintHtml(c.deducted_at ? formatDate(c.deducted_at, true) : '—')}</div>
            </div>
          </div>

          <div style="margin-top:16px;font-size:12px;">
            <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">Reported Incident Statement</div>
            <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;white-space:pre-wrap;background:#ffffff;">${escapePrintHtml(c.description)}</div>
          </div>

          ${
            activeChallengeEligibility?.result
              ? `<div style="margin-top:14px;border:1px solid #bae6fd;background:#f0f9ff;border-radius:8px;padding:12px;font-size:12px;">
                  <div style="font-weight:700;color:#0c4a6e;">Refund Policy Assessment: ${escapePrintHtml(activeChallengeEligibility.result.label)}</div>
                  <div style="color:#0369a1;margin-top:3px;">${escapePrintHtml(activeChallengeEligibility.result.explanation)}</div>
                </div>`
              : ''
          }

          <div style="margin-top:16px;font-size:12px;">
            <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">Finance Investigation &amp; Resolution Notes</div>
            <div style="border:1px solid #e2e8f0;border-radius:8px;padding:12px;min-height:60px;white-space:pre-wrap;background:#ffffff;">${escapePrintHtml(caseResolutionNotes || c.resolution_notes || 'Pending investigation notes.')}</div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;">
            <div>
              <div style="border-bottom:1px solid #334155;height:28px;margin-bottom:6px;"></div>
              <strong>Reviewed By (Finance Officer / Accounts)</strong>
            </div>
            <div>
              <div style="border-bottom:1px solid #334155;height:28px;margin-bottom:6px;"></div>
              <strong>Approved By (Chief Financial Officer)</strong>
            </div>
          </div>
          <div style="margin-top:16px;font-size:10px;color:#64748b;">
            Case Logged: ${escapePrintHtml(formatDate(c.created_at, true))} · Resolved: ${escapePrintHtml(c.resolved_at ? formatDate(c.resolved_at, true) : 'Open')} · Printed: ${escapePrintHtml(formatDate(new Date().toISOString(), true))}
          </div>
        </div>
      </div>
    `;
    triggerA4HtmlPrint('tsl-case-dossier-print-portal', html);
  };

  // Print Official A4 Credit Note
  const printCreditNoteDocument = (cn: CreditNoteRow) => {
    const inv = invoiceMap.get(cn.invoice_id);
    const orgName = settings.org_name || 'TSL Sustainability Ltd.';
    const logoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
    const tierLabel = CREDIT_NOTE_POLICY_TIER_LABELS[cn.policy_tier] ?? cn.policy_tier;
    const statusLabel = CREDIT_NOTE_STATUS_META[cn.status]?.label ?? cn.status;

    const html = `
      <div style="max-width:780px;margin:0 auto;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
        <div style="height:8px;background:linear-gradient(90deg,#024526,#0C6460,#B45309);"></div>
        <div style="padding:26px 30px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e2e8f0;padding-bottom:18px;gap:16px;">
            <div style="display:flex;gap:14px;align-items:flex-start;">
              <img src="${escapePrintHtml(logoUrl)}" alt="" style="width:52px;height:52px;object-fit:contain;border:1px solid #e2e8f0;border-radius:10px;padding:4px;" />
              <div>
                <div style="font-size:18px;font-weight:800;color:#024526;">${escapePrintHtml(orgName)}</div>
                <div style="font-size:11px;font-weight:700;letter-spacing:0.11em;color:#0C6460;text-transform:uppercase;">TSL Academy · Official Finance Credit Note</div>
                ${settings.address ? `<div style="font-size:11px;color:#475569;margin-top:4px;">${escapePrintHtml(settings.address)}</div>` : ''}
                ${orgTin ? `<div style="font-size:11px;color:#475569;font-family:monospace;margin-top:2px;">GRA TIN: ${escapePrintHtml(orgTin)}</div>` : ''}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#B45309;text-transform:uppercase;">Official Credit Note</div>
              <div style="font-size:19px;font-weight:800;font-family:monospace;color:#0f172a;">${escapePrintHtml(cn.credit_note_number)}</div>
              <div style="display:inline-block;margin-top:6px;padding:4px 10px;border:2px solid #0C6460;border-radius:6px;background:#EFFDFC;color:#024526;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;">${escapePrintHtml(statusLabel)}</div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;font-size:12px;">
            <div>
              <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Credited To</div>
              <div style="font-weight:700;font-size:14px;margin-top:4px;">${escapePrintHtml(cn.bill_to_name || inv?.bill_to_name || 'Client')}</div>
              ${cn.bill_to_organization || inv?.bill_to_organization ? `<div style="font-weight:600;">${escapePrintHtml(cn.bill_to_organization || inv?.bill_to_organization)}</div>` : ''}
              <div style="color:#475569;">${escapePrintHtml(cn.bill_to_email || inv?.bill_to_email || '')}</div>
            </div>
            <div>
              <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;">Credit Reference Details</div>
              <div style="margin-top:4px;"><strong>Original Invoice:</strong> <span style="font-family:monospace;">${escapePrintHtml(cn.invoice_number || inv?.invoice_number || cn.invoice_id)}</span></div>
              <div><strong>Policy Tier:</strong> ${escapePrintHtml(tierLabel)}</div>
              <div><strong>Refund Rail:</strong> ${escapePrintHtml(formatMethodLabel(cn.refund_method))}</div>
              <div><strong>Gateway Refund Ref:</strong> <span style="font-family:monospace;">${escapePrintHtml(cn.gateway_refund_ref || 'Manual / Bank Settlement')}</span></div>
              <div><strong>Issue Date:</strong> ${escapePrintHtml(formatDate(cn.issued_at, true))}</div>
            </div>
          </div>

          <table style="width:100%;border-collapse:collapse;margin-top:20px;font-size:12px;border:1px solid #e2e8f0;">
            <thead>
              <tr style="background:#024526;color:#ffffff;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;">
                <th style="padding:10px 14px;">Adjustment Description &amp; Policy Basis</th>
                <th style="padding:10px 14px;text-align:right;">Credit Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="padding:14px;border-bottom:1px solid #e2e8f0;">
                  <div style="font-weight:700;color:#0f172a;">${escapePrintHtml(cn.reason)}</div>
                  <div style="color:#475569;margin-top:4px;">Policy Tier: ${escapePrintHtml(tierLabel)}</div>
                  ${cn.notes ? `<div style="color:#475569;margin-top:4px;white-space:pre-wrap;">${escapePrintHtml(cn.notes)}</div>` : ''}
                </td>
                <td style="padding:14px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:15px;font-weight:800;color:#024526;white-space:nowrap;">
                  -${escapePrintHtml(formatCurrency(cn.amount, cn.currency))}
                </td>
              </tr>
            </tbody>
          </table>

          <div style="margin-top:18px;padding:12px 14px;background:#EFFDFC;border:1px solid #99f6e4;border-radius:8px;font-size:11px;color:#024526;">
            <strong>Refund Settlement Policy:</strong> ${escapePrintHtml(refundPolicy.policy_summary)}
          </div>

          <div style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
            Computer-generated institutional Credit Note from ${escapePrintHtml(orgName)}. Valid without wet signature.
          </div>
        </div>
      </div>
    `;
    triggerA4HtmlPrint('tsl-credit-note-print-portal', html);
  };

  // Date-Range Financial Report CSV Exports
  const inDateRange = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return !reportFrom && !reportTo;
      const d = iso.slice(0, 10);
      if (reportFrom && d < reportFrom) return false;
      if (reportTo && d > reportTo) return false;
      return true;
    },
    [reportFrom, reportTo]
  );

  const reportStats = useMemo(() => {
    const rInv = invoices.filter((i) => inDateRange(i.issued_at || i.created_at));
    const rPay = payments.filter((p) => inDateRange(p.received_at || p.created_at));
    const rCn = creditNotes.filter((c) => inDateRange(c.issued_at || c.created_at));
    const rCh = challenges.filter((c) => inDateRange(c.created_at));
    return { rInv, rPay, rCn, rCh };
  }, [invoices, payments, creditNotes, challenges, inDateRange]);

  const dateSuffix = `${reportFrom || 'all'}-to-${reportTo || 'present'}`;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Finance & Disputes' },
        ]}
        eyebrow="CFO & Financial Operations Desk"
        title="Finance, Installments, Payment Challenges & GRA Tax Policies"
        description="Manage corporate invoices, partial installments, delegate payment challenges and reconciliations, official credit notes, Ghana GRA statutory tax levies, and payment gateway webhook logs."
        badge={
          !canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <button
                type="button"
                onClick={() => setLogChallengeOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
              >
                <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Log Payment Challenge
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Refresh Ledger
            </button>
          </div>
        }
      />

      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5"
        >
          <AlertTriangle
            className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            Live Finance API warning: {loadError}. Showing direct database snapshot where permitted.
          </span>
        </div>
      )}

      {/* Executive 6-KPI Strip */}
      <AdminKpiGrid columns={3} ariaLabel="Executive finance performance metrics">
        <AdminKpiCard
          label="Total Billed"
          value={formatCurrency(kpis.totalBilled, 'GHS')}
          hint={`${formatNumber(invoices.length)} invoices (${formatNumber(kpis.paidCount)} paid · ${formatNumber(kpis.partialCount)} partial)`}
          icon={<Receipt className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Total Collected"
          value={formatCurrency(kpis.totalCollected, 'GHS')}
          hint={`${formatNumber(payments.length)} recorded installment receipts`}
          icon={<Wallet className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Outstanding Balance"
          value={formatCurrency(kpis.totalOutstanding, 'GHS')}
          hint={formatDualCurrency(kpis.totalOutstanding, 'GHS', fxUsdRate)}
          icon={<Landmark className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpis.totalOutstanding > 0 ? 'amber' : 'forest'}
          loading={loading}
        />
        <AdminKpiCard
          label="Total Refunded / Credited"
          value={formatCurrency(kpis.totalRefunded, 'GHS')}
          hint={`${formatNumber(creditNotes.length)} official CN-TSL credit notes`}
          icon={<RotateCcw className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Open Payment Challenges"
          value={formatNumber(kpis.openChallenges)}
          hint={
            kpis.urgentChallenges > 0
              ? `${formatNumber(kpis.urgentChallenges)} URGENT cases requiring SLA response`
              : `${formatNumber(challenges.length)} total cases logged`
          }
          icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpis.openChallenges > 0 ? 'rose' : 'emerald'}
          loading={loading}
        />
        <AdminKpiCard
          label="Overdue Invoices"
          value={formatNumber(kpis.overdueCount)}
          hint={
            taxConfig.enabled
              ? `GRA Tax ON (${sampleTaxPreview.effective_tax_rate}% eff.)`
              : 'GRA Tax currently off (configure in Policies)'
          }
          icon={<AlertCircle className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpis.overdueCount > 0 ? 'rose' : 'slate'}
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Accessible 5-Tab Bar */}
      <div
        role="tablist"
        aria-label="Finance Desk Modules"
        className="tsl-tablist gap-1 border-b border-slate-200"
      >
        {[
          {
            key: 'invoices' as const,
            label: `Invoices & Installments (${formatNumber(invoices.length)})`,
            icon: Receipt,
          },
          {
            key: 'receipts' as const,
            label: `Official Receipts (${formatNumber(receipts.length)})`,
            icon: FileCheck2,
          },
          {
            key: 'challenges' as const,
            label: `Payment Challenges (${formatNumber(kpis.openChallenges)} open)`,
            icon: ShieldAlert,
          },
          {
            key: 'credit-notes' as const,
            label: `Credit Notes & Refunds (${formatNumber(creditNotes.length)})`,
            icon: RotateCcw,
          },
          {
            key: 'policies' as const,
            label: 'Refund, Dispute & GRA Tax Policies',
            icon: Scale,
          },
          {
            key: 'webhooks' as const,
            label: `Webhooks & Reports (${formatNumber(webhooks.length)})`,
            icon: Webhook,
          },
        ].map((t, idx) => {
          const Icon = t.icon;
          const isSelected = activeTab === t.key;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[t.key] = el;
              }}
              id={`${fid}-tab-${t.key}`}
              type="button"
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                isSelected
                  ? 'text-[#0C6460] bg-[#EFFDFC]/70'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: INVOICES & INSTALLMENTS
         ===================================================================== */}
      {activeTab === 'invoices' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-invoices`} className="space-y-4">
          <AdminSectionCard
            title={`Corporate Invoices & Partial Installments Ledger (${formatNumber(filteredInvoices.length)})`}
            description="Review issued proforma and tax invoices, print official A4 documents, allocate partial payments, and issue credit notes."
            padding="none"
          >
            {/* Pending Corporate PO Alert Strip */}
            {kpis.pendingPoCount > 0 && invPoFilter !== 'pending_review' && (
              <div className="px-4 py-2.5 border-b border-amber-200 bg-amber-50/90 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-semibold">
                  <FileText className="w-4 h-4 text-[#B45309] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {formatNumber(kpis.pendingPoCount)} corporate Purchase Order
                    {kpis.pendingPoCount === 1 ? '' : 's'} awaiting Finance approval (Net-15 / Net-30 terms).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInvPoFilter('pending_review');
                    setInvPage(1);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
                >
                  Filter Pending PO Queue
                </button>
              </div>
            )}

            {/* Search, Filter, Date Range & Sort Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <label htmlFor={`${fid}-inv-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-inv-search`}
                    type="search"
                    value={invSearch}
                    onChange={(e) => {
                      setInvSearch(e.target.value);
                      setInvPage(1);
                    }}
                    placeholder="Invoice #, PO #, client, org, ref…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-inv-status`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  id={`${fid}-inv-status`}
                  value={invStatusFilter}
                  onChange={(e) => {
                    setInvStatusFilter(e.target.value as 'all' | InvoiceStatus);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  {(Object.keys(INVOICE_STATUS_META) as InvoiceStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {INVOICE_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-inv-po`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  PO Approval
                </label>
                <select
                  id={`${fid}-inv-po`}
                  value={invPoFilter}
                  onChange={(e) => {
                    setInvPoFilter(e.target.value as 'all' | 'has_po' | PoApprovalStatus);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Invoices</option>
                  <option value="pending_review">Pending PO Review ({formatNumber(kpis.pendingPoCount)})</option>
                  <option value="approved">PO Approved</option>
                  <option value="rejected">PO Rejected</option>
                  <option value="has_po">Any Corporate PO</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-inv-method`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Payment Method
                </label>
                <select
                  id={`${fid}-inv-method`}
                  value={invMethodFilter}
                  onChange={(e) => {
                    setInvMethodFilter(e.target.value);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Methods</option>
                  {INSTALLMENT_METHOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="unassigned">Unassigned</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-inv-from`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Issued From
                </label>
                <input
                  id={`${fid}-inv-from`}
                  type="date"
                  value={invDateFrom}
                  onChange={(e) => {
                    setInvDateFrom(e.target.value);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-inv-to`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Issued To
                </label>
                <input
                  id={`${fid}-inv-to`}
                  type="date"
                  value={invDateTo}
                  onChange={(e) => {
                    setInvDateTo(e.target.value);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-inv-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sort By
                </label>
                <select
                  id={`${fid}-inv-sort`}
                  value={invSort}
                  onChange={(e) => {
                    setInvSort(e.target.value as InvoiceSortOption);
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="issued_desc">Newest Issued</option>
                  <option value="issued_asc">Oldest Issued</option>
                  <option value="due_asc">Due Date (Soonest)</option>
                  <option value="total_desc">Total Billed (High–Low)</option>
                  <option value="total_asc">Total Billed (Low–High)</option>
                  <option value="balance_desc">Balance Due (High–Low)</option>
                  <option value="number_asc">Invoice # (A–Z)</option>
                </select>
              </div>

              {(invSearch ||
                invStatusFilter !== 'all' ||
                invPoFilter !== 'all' ||
                invMethodFilter !== 'all' ||
                invDateFrom ||
                invDateTo ||
                invSort !== 'issued_desc') && (
                <button
                  type="button"
                  onClick={() => {
                    setInvSearch('');
                    setInvStatusFilter('all');
                    setInvPoFilter('all');
                    setInvMethodFilter('all');
                    setInvDateFrom('');
                    setInvDateTo('');
                    setInvSort('issued_desc');
                    setInvPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Reset
                </button>
              )}
            </div>

            {filteredInvoices.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<Receipt className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No invoices match the current filter"
                description="Issued proforma invoices and paid event receipts appear here automatically upon registration or staff issuance."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <caption className="visually-hidden">Invoices and Installment Payments</caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-4 py-3">Invoice &amp; Date</th>
                      <th scope="col" className="px-3 py-3">Billed Contact / Organization</th>
                      <th scope="col" className="px-3 py-3 text-right">Total Billed</th>
                      <th scope="col" className="px-3 py-3 text-right">Collected</th>
                      <th scope="col" className="px-3 py-3 text-right">Balance</th>
                      <th scope="col" className="px-3 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {invSlice.items.map((inv) => {
                      const total = Number(inv.total_amount ?? 0);
                      const paid = Number(inv.amount_paid ?? 0);
                      const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
                      const statusMeta = INVOICE_STATUS_META[inv.status] ?? {
                        label: inv.status,
                        tone: 'slate' as AdminTone,
                      };
                      const instList = installmentsByInvoice.get(inv.id) ?? [];
                      const poStatus: PoApprovalStatus = inv.po_approval_status ?? 'not_required';
                      const poMeta = PO_APPROVAL_META[poStatus] ?? PO_APPROVAL_META.not_required;
                      const safePoUrl = inv.po_document_url
                        ? safeCmsHref(inv.po_document_url, null)
                        : null;
                      const hasCorporatePo = Boolean(
                        inv.po_number || safePoUrl || poStatus !== 'not_required'
                      );
                      const termsLabel =
                        inv.payment_terms && inv.payment_terms !== 'immediate'
                          ? PAYMENT_TERMS_LABELS[inv.payment_terms]
                          : null;
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <th scope="row" className="px-4 py-3 font-normal align-top">
                            <p className="font-mono font-bold text-[#0C6460]" translate="no">
                              {inv.invoice_number}
                            </p>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              Issued {formatDate(inv.issued_at)}
                            </p>
                            {inv.due_date && (
                              <p className="text-[11px] text-slate-500">
                                Due {formatDate(inv.due_date)}
                              </p>
                            )}
                            {(inv.po_number || termsLabel) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {termsLabel && <AdminStatusPill label={termsLabel} tone="sky" />}
                                {inv.po_number && (
                                  <span
                                    className="font-mono text-[10px] font-semibold text-slate-800 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded"
                                    translate="no"
                                  >
                                    PO: {inv.po_number}
                                  </span>
                                )}
                              </div>
                            )}
                          </th>
                          <td className="px-3 py-3 align-top max-w-[240px]">
                            <p className="font-semibold text-slate-900 truncate" title={inv.bill_to_name}>
                              {inv.bill_to_name}
                            </p>
                            {inv.bill_to_organization && (
                              <p className="text-slate-700 truncate">{inv.bill_to_organization}</p>
                            )}
                            <p className="text-[11px] text-slate-500 truncate">
                              {inv.bill_to_email || '—'}
                            </p>
                            {inv.payment_reference && (
                              <p className="font-mono text-[10px] text-slate-500 truncate mt-0.5">
                                Ref: {inv.payment_reference}
                              </p>
                            )}
                            {safePoUrl && (
                              <a
                                href={safePoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                              >
                                <FileText className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                PO PDF
                                <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              </a>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-900 align-top whitespace-nowrap">
                            {formatCurrency(total, inv.currency)}
                            {Number(inv.tax_amount ?? 0) > 0 && (
                              <span className="block text-[10px] font-normal text-slate-500">
                                incl. {formatCurrency(inv.tax_amount, inv.currency)} tax
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-emerald-800 align-top whitespace-nowrap">
                            {formatCurrency(paid, inv.currency)}
                            {instList.length > 0 && (
                              <span className="block text-[10px] font-normal text-slate-500">
                                {instList.length} installment{instList.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-bold align-top whitespace-nowrap">
                            <span className={balance > 0 ? 'text-[#B45309]' : 'text-slate-500'}>
                              {formatCurrency(balance, inv.currency)}
                            </span>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <div className="flex flex-col items-start gap-1">
                              <AdminStatusPill label={statusMeta.label} tone={statusMeta.tone} dot />
                              {poStatus !== 'not_required' && (
                                <AdminStatusPill label={poMeta.label} tone={poMeta.tone} />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {canManage && hasCorporatePo && (
                                <button
                                  type="button"
                                  onClick={() => openPoReviewModal(inv)}
                                  className={`inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309] ${
                                    poStatus === 'pending_review'
                                      ? 'text-white bg-[#B45309] hover:bg-[#92400E]'
                                      : 'text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-[#d8f8f5]'
                                  }`}
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  Review PO
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={downloadingPdfId === inv.id}
                                onClick={() => void handleDownloadServerPdf(inv)}
                                title="Download archival server-generated PDF"
                                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-[#d8f8f5] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                {downloadingPdfId === inv.id ? (
                                  <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                  <FileDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                )}
                                Server PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setInvoiceEmailStatus(null);
                                  const invCreditNotes = creditNotes.filter(
                                    (cn) => cn.invoice_id === inv.id
                                  );
                                  setViewInvoice(
                                    normalizeInvoiceToModalRecord(
                                      inv,
                                      eventMap,
                                      instList,
                                      invCreditNotes,
                                      orgTin,
                                      refundPolicy.policy_summary
                                    )
                                  );
                                }}
                                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <Printer className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                View / A4
                              </button>
                              {inv.status === 'paid' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openOfficialReceiptModal({
                                      invoiceId: inv.id,
                                      registrationId: inv.registration_id ?? undefined,
                                    })
                                  }
                                  title="View or download Official Payment Receipt"
                                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01361E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  Official Receipt
                                </button>
                              )}
                              {canManage && inv.status !== 'void' && balance > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openInstallmentModal(inv)}
                                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                >
                                  <Banknote className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  Installment
                                </button>
                              )}
                              {canManage && inv.status !== 'void' && (
                                <button
                                  type="button"
                                  onClick={() => openCreditNoteModal({ invoice: inv })}
                                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-[#92400E] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  Credit Note
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={filteredInvoices.length}
              page={invSlice.page}
              pageSize={invSlice.pageSize}
              onPageChange={setInvPage}
              onPageSizeChange={setInvPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="invoices"
              ariaLabel="Invoices pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 1B: OFFICIAL PAYMENT RECEIPTS REGISTRY
         ===================================================================== */}
      {activeTab === 'receipts' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-receipts`} className="space-y-4">
          <AdminSectionCard
            title={`Official Payment Receipts Ledger (${formatNumber(filteredReceipts.length)})`}
            description="Gateway-settled and manual support-issued payment receipts with instant A4 print, archival server PDF, 300 DPI PNG export, client email delivery, and void audit tracking."
            padding="none"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToCsv(
                      'tsl-official-receipts.csv',
                      [
                        'Receipt No',
                        'Invoice No',
                        'Registration Code',
                        'Payer Name',
                        'Payer Email',
                        'Organisation',
                        'Source',
                        'Method',
                        'Gateway / Bank Ref',
                        'Currency',
                        'Amount Paid',
                        'Status',
                        'Issued By',
                        'Support Reason',
                        'Issued At',
                      ],
                      filteredReceipts.map((r) => [
                        r.receipt_number,
                        r.invoice_number ??
                          (r.invoice_id ? invoiceMap.get(r.invoice_id)?.invoice_number ?? '' : ''),
                        r.registration_code ??
                          (r.invoice_id
                            ? invoiceMap.get(r.invoice_id)?.registration_code ?? ''
                            : ''),
                        r.payer_name,
                        r.payer_email ?? '',
                        r.payer_organization ?? '',
                        r.receipt_source,
                        r.payment_method,
                        r.gateway_reference ?? '',
                        r.currency,
                        Number(r.amount_paid ?? 0),
                        r.status,
                        r.issued_by_name ?? 'Automated Gateway',
                        r.support_reason ?? '',
                        formatDate(r.issued_at, true),
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Export CSV
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openFinanceManualReceiptModal()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Issue Manual Official Receipt
                  </button>
                )}
              </div>
            }
          >
            {/* Search, Filter, Date Range & Sort Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label
                  htmlFor={`${fid}-rec-search`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-rec-search`}
                    type="search"
                    value={recSearch}
                    onChange={(e) => {
                      setRecSearch(e.target.value);
                      setRecPage(1);
                    }}
                    placeholder="TSL-RCP-…, invoice, payer, ref…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-rec-source`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Source
                </label>
                <select
                  id={`${fid}-rec-source`}
                  value={recSourceFilter}
                  onChange={(e) => {
                    setRecSourceFilter(e.target.value as 'all' | PaymentReceiptSource);
                    setRecPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Sources</option>
                  <option value="gateway">Online Gateway</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="manual_support">Manual Support</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="waived">Fee Waived</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-rec-status`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Status
                </label>
                <select
                  id={`${fid}-rec-status`}
                  value={recStatusFilter}
                  onChange={(e) => {
                    setRecStatusFilter(e.target.value as 'all' | PaymentReceiptStatus);
                    setRecPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  <option value="issued">Issued</option>
                  <option value="void">Void</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-rec-from`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Issued From
                </label>
                <input
                  id={`${fid}-rec-from`}
                  type="date"
                  value={recDateFrom}
                  onChange={(e) => {
                    setRecDateFrom(e.target.value);
                    setRecPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-rec-to`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Issued To
                </label>
                <input
                  id={`${fid}-rec-to`}
                  type="date"
                  value={recDateTo}
                  onChange={(e) => {
                    setRecDateTo(e.target.value);
                    setRecPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-rec-sort`}
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Sort By
                </label>
                <select
                  id={`${fid}-rec-sort`}
                  value={recSort}
                  onChange={(e) => {
                    setRecSort(e.target.value as ReceiptSortOption);
                    setRecPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="issued_desc">Issued (Newest)</option>
                  <option value="issued_asc">Issued (Oldest)</option>
                  <option value="amount_desc">Amount (Highest)</option>
                  <option value="amount_asc">Amount (Lowest)</option>
                  <option value="number_asc">Receipt # (A–Z)</option>
                </select>
              </div>
            </div>

            {filteredReceipts.length === 0 ? (
              <div className="p-6">
                <AdminEmptyState
                  icon={<FileCheck2 className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />}
                  title="No official payment receipts found"
                  description="Confirmed gateway settlements and manual support-issued payment receipts appear here automatically."
                  action={
                    canManage ? (
                      <button
                        type="button"
                        onClick={() => openFinanceManualReceiptModal()}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Issue Manual Official Receipt
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Receipt &amp; Linkage</th>
                      <th className="px-3 py-3">Payer &amp; Event</th>
                      <th className="px-3 py-3">Source &amp; Reference</th>
                      <th className="px-3 py-3 text-right">Amount Paid</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {recSlice.items.map((rec) => {
                      const linkedInv = rec.invoice_id ? invoiceMap.get(rec.invoice_id) : undefined;
                      const linkedEv = rec.event_id ? eventMap.get(rec.event_id) : undefined;
                      const srcMeta =
                        RECEIPT_SOURCE_META[rec.receipt_source] ?? RECEIPT_SOURCE_META.gateway;
                      const stMeta =
                        RECEIPT_STATUS_META[rec.status] ?? RECEIPT_STATUS_META.issued;
                      const invNum = rec.invoice_number ?? linkedInv?.invoice_number ?? null;
                      const regCode =
                        rec.registration_code ??
                        linkedInv?.registration_code ??
                        linkedInv?.registration?.registration_code ??
                        null;
                      const evTitle = rec.event_title ?? linkedEv?.title ?? linkedInv?.event_title ?? null;

                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 align-top">
                            <p
                              className="font-mono font-bold text-[#024526] whitespace-nowrap"
                              translate="no"
                            >
                              {rec.receipt_number}
                            </p>
                            {invNum && (
                              <p className="font-mono text-[11px] text-slate-600 mt-0.5" translate="no">
                                Inv: {invNum}
                              </p>
                            )}
                            {regCode && (
                              <p className="font-mono text-[11px] text-slate-500" translate="no">
                                Reg: {regCode}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              Issued {formatDate(rec.issued_at, true)}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top max-w-[230px]">
                            <p className="font-semibold text-slate-900 truncate" title={rec.payer_name}>
                              {rec.payer_name}
                            </p>
                            {rec.payer_organization && (
                              <p
                                className="text-slate-700 truncate"
                                title={rec.payer_organization}
                              >
                                {rec.payer_organization}
                              </p>
                            )}
                            {rec.payer_email && (
                              <p className="text-slate-500 truncate" title={rec.payer_email}>
                                {rec.payer_email}
                              </p>
                            )}
                            {evTitle && (
                              <p
                                className="text-[11px] font-medium text-[#0C6460] truncate mt-0.5"
                                title={evTitle}
                              >
                                {evTitle}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top max-w-[220px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <AdminStatusPill label={srcMeta.label} tone={srcMeta.tone} />
                              <span className="text-[11px] text-slate-600 capitalize">
                                {formatMethodLabel(rec.payment_method)}
                              </span>
                            </div>
                            {rec.gateway_reference && (
                              <p
                                className="font-mono text-[11px] text-slate-700 truncate mt-1"
                                title={rec.gateway_reference}
                                translate="no"
                              >
                                Ref: {rec.gateway_reference}
                              </p>
                            )}
                            {rec.issued_by_name && (
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                By: {rec.issued_by_name}
                              </p>
                            )}
                            {rec.support_reason && (
                              <p
                                className="text-[11px] text-amber-900 truncate mt-0.5"
                                title={rec.support_reason}
                              >
                                {rec.support_reason}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right align-top whitespace-nowrap">
                            <p className="font-bold text-[#024526] tabular-nums">
                              {formatCurrency(Number(rec.amount_paid ?? 0), rec.currency)}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              Paid {formatDate(rec.payment_date)}
                            </p>
                            {Number(rec.reprint_count ?? 0) > 0 && (
                              <p className="text-[10px] text-slate-500 tabular-nums">
                                {formatNumber(rec.reprint_count)} download(s)
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <div className="flex flex-col items-start gap-1">
                              <AdminStatusPill label={stMeta.label} tone={stMeta.tone} dot />
                              {rec.void_reason && (
                                <span
                                  className="text-[11px] text-slate-500 max-w-[140px] truncate"
                                  title={rec.void_reason}
                                >
                                  {rec.void_reason}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openOfficialReceiptModal({ receiptRow: rec })}
                                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01361E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <Printer className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                View / Print
                              </button>
                              <button
                                type="button"
                                disabled={downloadingReceiptPdfId === rec.id}
                                onClick={() => void handleDownloadReceiptPdf(rec)}
                                title="Download official server-generated Receipt PDF"
                                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-[#d8f8f5] disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                {downloadingReceiptPdfId === rec.id ? (
                                  <Loader2
                                    className="w-3.5 h-3.5 motion-safe:animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <FileDown
                                    className="w-3.5 h-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                )}
                                PDF
                              </button>
                              {canManage && rec.status === 'issued' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVoidReceiptTarget(rec);
                                    setVoidReasonDraft('');
                                  }}
                                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                                >
                                  <XCircle
                                    className="w-3.5 h-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  Void
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={filteredReceipts.length}
              page={recSlice.page}
              pageSize={recSlice.pageSize}
              onPageChange={setRecPage}
              onPageSizeChange={setRecPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="receipts"
              ariaLabel="Official receipts pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 2: PAYMENT CHALLENGES & DISPUTES (USER PRIORITY)
         ===================================================================== */}
      {activeTab === 'challenges' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-challenges`} className="space-y-5">
          {kpis.urgentChallenges > 0 && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-950 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert
                  className="w-5 h-5 text-red-700 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold text-sm">
                    {formatNumber(kpis.urgentChallenges)} Urgent Payment Challenge
                    {kpis.urgentChallenges === 1 ? '' : 's'} Awaiting Reconciliation
                  </p>
                  <p>
                    Deducted-not-reflected debits, duplicate charges, and chargebacks carry a{' '}
                    <strong>{refundPolicy.deducted_not_reflected_sla_hours}-hour investigation SLA</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChalStatusFilter('active');
                  setChalPriorityFilter('urgent');
                  setChalPage(1);
                }}
                className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                Show Urgent Cases Only
              </button>
            </div>
          )}

          <AdminSectionCard
            title={`Payment Challenges & Dispute Resolution Desk (${formatNumber(filteredChallenges.length)})`}
            description="Investigate deducted-not-reflected debits, duplicate charges, refund requests, bank transfer proofs, and chargebacks with 1-click reconciliation or Paystack refunds."
            padding="none"
            actions={
              canManage ? (
                <button
                  type="button"
                  onClick={() => setLogChallengeOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Log Staff Challenge
                </button>
              ) : undefined
            }
          >
            {/* Search, Filters, Date Range & Sort Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor={`${fid}-ch-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-ch-search`}
                    type="search"
                    value={chalSearch}
                    onChange={(e) => {
                      setChalSearch(e.target.value);
                      setChalPage(1);
                    }}
                    placeholder="PC-TSL-…, reporter, ref…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-ch-status`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  id={`${fid}-ch-status`}
                  value={chalStatusFilter}
                  onChange={(e) => {
                    setChalStatusFilter(
                      e.target.value as 'all' | 'active' | PaymentChallengeStatus
                    );
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active / Unresolved Only</option>
                  {PAYMENT_CHALLENGE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {PAYMENT_CHALLENGE_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-ch-type`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Challenge Type
                </label>
                <select
                  id={`${fid}-ch-type`}
                  value={chalTypeFilter}
                  onChange={(e) => {
                    setChalTypeFilter(e.target.value as 'all' | PaymentChallengeType);
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Challenge Types</option>
                  {PAYMENT_CHALLENGE_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {PAYMENT_CHALLENGE_TYPE_LABELS[ct].shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-ch-prio`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Priority
                </label>
                <select
                  id={`${fid}-ch-prio`}
                  value={chalPriorityFilter}
                  onChange={(e) => {
                    setChalPriorityFilter(e.target.value as 'all' | PaymentChallengePriority);
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-ch-from`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Logged From
                </label>
                <input
                  id={`${fid}-ch-from`}
                  type="date"
                  value={chalDateFrom}
                  onChange={(e) => {
                    setChalDateFrom(e.target.value);
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-ch-to`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Logged To
                </label>
                <input
                  id={`${fid}-ch-to`}
                  type="date"
                  value={chalDateTo}
                  onChange={(e) => {
                    setChalDateTo(e.target.value);
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-ch-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sort By
                </label>
                <select
                  id={`${fid}-ch-sort`}
                  value={chalSort}
                  onChange={(e) => {
                    setChalSort(e.target.value as ChallengeSortOption);
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="created_desc">Newest Logged</option>
                  <option value="created_asc">Oldest Logged</option>
                  <option value="priority_desc">Highest Priority</option>
                  <option value="amount_desc">Claimed Amount (High–Low)</option>
                  <option value="amount_asc">Claimed Amount (Low–High)</option>
                  <option value="case_asc">Case # (A–Z)</option>
                </select>
              </div>

              {(chalSearch ||
                chalStatusFilter !== 'all' ||
                chalTypeFilter !== 'all' ||
                chalPriorityFilter !== 'all' ||
                chalDateFrom ||
                chalDateTo ||
                chalSort !== 'created_desc') && (
                <button
                  type="button"
                  onClick={() => {
                    setChalSearch('');
                    setChalStatusFilter('all');
                    setChalTypeFilter('all');
                    setChalPriorityFilter('all');
                    setChalDateFrom('');
                    setChalDateTo('');
                    setChalSort('created_desc');
                    setChalPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Reset
                </button>
              )}
            </div>

            {filteredChallenges.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No payment challenges found"
                description="Cases filed by delegates on /my-pass, Paystack dispute webhooks, or staff phone escalations will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <caption className="visually-hidden">Payment Challenges and Disputes</caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-4 py-3">Case &amp; Priority</th>
                      <th scope="col" className="px-3 py-3">Reporter</th>
                      <th scope="col" className="px-3 py-3">Challenge Type &amp; Ref</th>
                      <th scope="col" className="px-3 py-3 text-right">Claimed</th>
                      <th scope="col" className="px-3 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {chalSlice.items.map((c) => {
                      const typeMeta = PAYMENT_CHALLENGE_TYPE_LABELS[c.challenge_type];
                      const statusMeta = PAYMENT_CHALLENGE_STATUS_META[c.status];
                      const prioMeta = PAYMENT_CHALLENGE_PRIORITY_META[c.priority];
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <th scope="row" className="px-4 py-3 font-normal align-top">
                            <p className="font-mono font-bold text-[#024526]" translate="no">
                              {c.case_number}
                            </p>
                            <div className="mt-1">
                              <AdminStatusPill label={prioMeta.label} tone={prioMeta.tone} />
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">
                              {formatDate(c.created_at, true)}
                            </p>
                          </th>
                          <td className="px-3 py-3 align-top max-w-[220px]">
                            <p className="font-semibold text-slate-900 truncate">{c.reporter_name}</p>
                            <p className="text-[11px] text-slate-600 truncate">{c.reporter_email}</p>
                            {c.reporter_phone && (
                              <p className="text-[11px] text-slate-500">{c.reporter_phone}</p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top max-w-[260px]">
                            <p className="font-semibold text-slate-900">{typeMeta.shortLabel}</p>
                            <p className="text-[11px] text-slate-600">
                              {formatMethodLabel(c.payment_provider)}
                              {c.transaction_reference ? ` · ${c.transaction_reference}` : ''}
                            </p>
                            {c.registration_code && (
                              <p className="font-mono text-[11px] text-[#0C6460] mt-0.5">
                                Reg: {c.registration_code}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-slate-900 align-top whitespace-nowrap">
                            {formatCurrency(c.amount_claimed, c.currency)}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <AdminStatusPill
                              label={statusMeta.label}
                              tone={policyToneToAdminTone(statusMeta.tone)}
                              dot
                            />
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <button
                              type="button"
                              onClick={() => openChallengeDrawer(c)}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Review &amp; Resolve
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={filteredChallenges.length}
              page={chalSlice.page}
              pageSize={chalSlice.pageSize}
              onPageChange={setChalPage}
              onPageSizeChange={setChalPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="challenges"
              ariaLabel="Payment challenges pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 3: CREDIT NOTES & REFUNDS
         ===================================================================== */}
      {activeTab === 'credit-notes' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-credit-notes`} className="space-y-4">
          <AdminSectionCard
            title={`Credit Notes & Refunds Registry (${formatNumber(filteredCreditNotes.length)})`}
            description="Official CN-TSL-YYYY-NNNN credit notes linked to invoices, policy tiers, and Paystack or bank settlement references."
            padding="none"
            actions={
              canManage ? (
                <button
                  type="button"
                  onClick={() => openCreditNoteModal({})}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Issue Credit Note
                </button>
              ) : undefined
            }
          >
            {/* Search, Filters, Date Range & Sort Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor={`${fid}-cn-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-cn-search`}
                    type="search"
                    value={cnSearch}
                    onChange={(e) => {
                      setCnSearch(e.target.value);
                      setCnPage(1);
                    }}
                    placeholder="CN-TSL-…, invoice, client, reason…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-cn-status`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  id={`${fid}-cn-status`}
                  value={cnStatusFilter}
                  onChange={(e) => {
                    setCnStatusFilter(e.target.value as 'all' | CreditNoteRow['status']);
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  {(Object.keys(CREDIT_NOTE_STATUS_META) as CreditNoteRow['status'][]).map((st) => (
                    <option key={st} value={st}>
                      {CREDIT_NOTE_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-cn-tier-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Policy Tier
                </label>
                <select
                  id={`${fid}-cn-tier-filter`}
                  value={cnTierFilter}
                  onChange={(e) => {
                    setCnTierFilter(e.target.value as 'all' | CreditNotePolicyTier);
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Policy Tiers</option>
                  {CREDIT_NOTE_POLICY_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {CREDIT_NOTE_POLICY_TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-cn-from`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Issued From
                </label>
                <input
                  id={`${fid}-cn-from`}
                  type="date"
                  value={cnDateFrom}
                  onChange={(e) => {
                    setCnDateFrom(e.target.value);
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-cn-to`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Issued To
                </label>
                <input
                  id={`${fid}-cn-to`}
                  type="date"
                  value={cnDateTo}
                  onChange={(e) => {
                    setCnDateTo(e.target.value);
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-cn-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sort By
                </label>
                <select
                  id={`${fid}-cn-sort`}
                  value={cnSort}
                  onChange={(e) => {
                    setCnSort(e.target.value as CreditNoteSortOption);
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="issued_desc">Newest Issued</option>
                  <option value="issued_asc">Oldest Issued</option>
                  <option value="amount_desc">Amount (High–Low)</option>
                  <option value="amount_asc">Amount (Low–High)</option>
                  <option value="number_asc">Credit Note # (A–Z)</option>
                </select>
              </div>

              {(cnSearch ||
                cnStatusFilter !== 'all' ||
                cnTierFilter !== 'all' ||
                cnDateFrom ||
                cnDateTo ||
                cnSort !== 'issued_desc') && (
                <button
                  type="button"
                  onClick={() => {
                    setCnSearch('');
                    setCnStatusFilter('all');
                    setCnTierFilter('all');
                    setCnDateFrom('');
                    setCnDateTo('');
                    setCnSort('issued_desc');
                    setCnPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Reset
                </button>
              )}
            </div>

            {filteredCreditNotes.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<RotateCcw className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No credit notes match the current filter"
                description="Approved refunds and invoice adjustments appear here with printable A4 documentation."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <caption className="visually-hidden">Credit Notes and Refunds</caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-4 py-3">Credit Note #</th>
                      <th scope="col" className="px-3 py-3">Invoice &amp; Client</th>
                      <th scope="col" className="px-3 py-3">Policy Tier &amp; Rail</th>
                      <th scope="col" className="px-3 py-3 text-right">Amount</th>
                      <th scope="col" className="px-3 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Document</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {cnSlice.items.map((cn) => {
                      const inv = invoiceMap.get(cn.invoice_id);
                      const statusMeta = CREDIT_NOTE_STATUS_META[cn.status];
                      return (
                        <tr key={cn.id} className="hover:bg-slate-50/70">
                          <th scope="row" className="px-4 py-3 font-normal align-top">
                            <p className="font-mono font-bold text-[#024526]" translate="no">
                              {cn.credit_note_number}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {formatDate(cn.issued_at, true)}
                            </p>
                          </th>
                          <td className="px-3 py-3 align-top max-w-[230px]">
                            <p className="font-mono text-[11px] font-semibold text-[#0C6460]">
                              {cn.invoice_number || inv?.invoice_number || cn.invoice_id.slice(0, 8)}
                            </p>
                            <p className="font-semibold text-slate-900 truncate">
                              {cn.bill_to_name || inv?.bill_to_name || '—'}
                            </p>
                            <p className="text-[11px] text-slate-600 truncate" title={cn.reason}>
                              {cn.reason}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <p className="font-semibold text-slate-800">
                              {CREDIT_NOTE_POLICY_TIER_LABELS[cn.policy_tier] ?? cn.policy_tier}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {formatMethodLabel(cn.refund_method)}
                              {cn.gateway_refund_ref ? ` · Ref: ${cn.gateway_refund_ref}` : ''}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-slate-900 align-top whitespace-nowrap">
                            {formatCurrency(cn.amount, cn.currency)}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <AdminStatusPill label={statusMeta.label} tone={statusMeta.tone} dot />
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <button
                              type="button"
                              onClick={() => printCreditNoteDocument(cn)}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <Printer className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Print A4 Credit Note
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={filteredCreditNotes.length}
              page={cnSlice.page}
              pageSize={cnSlice.pageSize}
              onPageChange={setCnPage}
              onPageSizeChange={setCnPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="credit notes"
              ariaLabel="Credit notes pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 4: REFUND, DISPUTE & GHANA GRA TAX POLICIES
         ===================================================================== */}
      {activeTab === 'policies' && (
        <div
          role="tabpanel"
          aria-labelledby={`${fid}-tab-policies`}
          className="space-y-6"
        >
          <form
            onSubmit={(e) => void handleSaveFinancePolicy(e)}
            className="space-y-6"
          >
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Refund & Payment Dispute Policy Editor */}
            <AdminSectionCard
              className="xl:col-span-7"
              title="Refund & Payment Dispute Policy"
              description="Governs delegate cancellation tiers, deducted-not-reflected SLA commitments, and public policy disclosures on checkout, invoices, and /my-pass."
              icon={<Scale className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <fieldset disabled={!canManage || savingPolicy} className="space-y-4 disabled:opacity-75">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor={`${fid}-full-days`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Refund Cutoff (Days)
                    </label>
                    <input
                      id={`${fid}-full-days`}
                      type="number"
                      min={0}
                      max={365}
                      value={refundPolicy.full_refund_days_before}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          full_refund_days_before: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-part-days`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Partial Refund Cutoff (Days)
                    </label>
                    <input
                      id={`${fid}-part-days`}
                      type="number"
                      min={0}
                      max={365}
                      value={refundPolicy.partial_refund_days_before}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          partial_refund_days_before: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-part-pct`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Partial Refund Rate (%)
                    </label>
                    <input
                      id={`${fid}-part-pct`}
                      type="number"
                      min={0}
                      max={100}
                      value={refundPolicy.partial_refund_percent}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          partial_refund_percent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor={`${fid}-cred-mo`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Credit Transfer Validity (Months)
                    </label>
                    <input
                      id={`${fid}-cred-mo`}
                      type="number"
                      min={0}
                      max={36}
                      value={refundPolicy.allow_credit_transfer_months}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          allow_credit_transfer_months: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-sla-hr`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Deducted-Not-Reflected SLA (Hrs)
                    </label>
                    <input
                      id={`${fid}-sla-hr`}
                      type="number"
                      min={1}
                      max={240}
                      value={refundPolicy.deducted_not_reflected_sla_hours}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          deducted_not_reflected_sla_hours: Math.max(1, Number(e.target.value) || 48),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-win`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Refund Settlement Window
                    </label>
                    <input
                      id={`${fid}-win`}
                      type="text"
                      value={refundPolicy.refund_processing_business_days}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({
                          ...p,
                          refund_processing_business_days: e.target.value,
                        }))
                      }
                      placeholder="5–10 business days"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={refundPolicy.allow_delegate_substitution}
                    onChange={(e) =>
                      setRefundPolicy((p) => ({
                        ...p,
                        allow_delegate_substitution: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Allow free delegate colleague substitution prior to event start
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={`${fid}-demail`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Dispute Desk Email
                    </label>
                    <input
                      id={`${fid}-demail`}
                      type="email"
                      value={refundPolicy.dispute_contact_email}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({ ...p, dispute_contact_email: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-dphone`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Dispute Desk Phone
                    </label>
                    <input
                      id={`${fid}-dphone`}
                      type="tel"
                      value={refundPolicy.dispute_contact_phone}
                      onChange={(e) =>
                        setRefundPolicy((p) => ({ ...p, dispute_contact_phone: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={`${fid}-psummary`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Public Policy Summary (Displayed on Checkout, Invoices &amp; /my-pass)
                  </label>
                  <textarea
                    id={`${fid}-psummary`}
                    rows={5}
                    value={refundPolicy.policy_summary}
                    onChange={(e) =>
                      setRefundPolicy((p) => ({ ...p, policy_summary: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
                  />
                </div>
              </fieldset>
            </AdminSectionCard>

            {/* Ghana GRA Tax, TIN & Multi-Currency FX Config + Live Calculator */}
            <AdminSectionCard
              className="xl:col-span-5"
              title="Ghana GRA Tax, TIN & FX Configuration"
              description="Configure GRA TIN, statutory NHIL/GETFund/COVID-19 levies, standard VAT, and indicative USD exchange rate."
              icon={<Calculator className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <fieldset disabled={!canManage || savingPolicy} className="space-y-4 disabled:opacity-75">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={`${fid}-tin`} className="block text-xs font-semibold text-slate-700 mb-1">
                      TSL GRA TIN / Tax Reg.
                    </label>
                    <input
                      id={`${fid}-tin`}
                      type="text"
                      spellCheck={false}
                      value={orgTin}
                      onChange={(e) => setOrgTin(e.target.value)}
                      placeholder="C00XXXXXXXX"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-fx`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Indicative USD Rate (GHS / 1 USD)
                    </label>
                    <input
                      id={`${fid}-fx`}
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={fxUsdRate}
                      onChange={(e) => setFxUsdRate(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taxConfig.enabled}
                      onChange={(e) =>
                        setTaxConfig((p) => ({ ...p, enabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Enable Ghana GRA VAT &amp; Statutory Levies on Invoices
                  </label>
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taxConfig.tax_inclusive}
                      onChange={(e) =>
                        setTaxConfig((p) => ({ ...p, tax_inclusive: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Published programme fees are tax-inclusive (back-calculate net base)
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor={`${fid}-vat`} className="block text-[11px] font-semibold text-slate-700 mb-1">
                      VAT (%)
                    </label>
                    <input
                      id={`${fid}-vat`}
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={taxConfig.vat_rate}
                      onChange={(e) =>
                        setTaxConfig((p) => ({ ...p, vat_rate: Number(e.target.value) || 0 }))
                      }
                      className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-nhil`} className="block text-[11px] font-semibold text-slate-700 mb-1">
                      NHIL (%)
                    </label>
                    <input
                      id={`${fid}-nhil`}
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={taxConfig.nhil_rate}
                      onChange={(e) =>
                        setTaxConfig((p) => ({ ...p, nhil_rate: Number(e.target.value) || 0 }))
                      }
                      className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-getf`} className="block text-[11px] font-semibold text-slate-700 mb-1">
                      GETFund (%)
                    </label>
                    <input
                      id={`${fid}-getf`}
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={taxConfig.getfund_rate}
                      onChange={(e) =>
                        setTaxConfig((p) => ({ ...p, getfund_rate: Number(e.target.value) || 0 }))
                      }
                      className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${fid}-covid`} className="block text-[11px] font-semibold text-slate-700 mb-1">
                      COVID Levy (%)
                    </label>
                    <input
                      id={`${fid}-covid`}
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={taxConfig.covid_levy_rate}
                      onChange={(e) =>
                        setTaxConfig((p) => ({
                          ...p,
                          covid_levy_rate: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                {/* Live GRA Tax Calculation Preview (Sample GHS 5,000) */}
                <div className="rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/55 p-4 space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#0C6460]/20">
                    <span className="font-bold text-[#024526]">
                      Live GRA Sample Preview (GHS 5,000.00)
                    </span>
                    <AdminStatusPill
                      label={
                        sampleTaxPreview.enabled
                          ? `${sampleTaxPreview.effective_tax_rate}% Eff. Rate`
                          : 'Tax Disabled'
                      }
                      tone={sampleTaxPreview.enabled ? 'teal' : 'slate'}
                    />
                  </div>
                  <dl className="space-y-1 text-slate-700">
                    <div className="flex justify-between">
                      <dt>Net Supply Base</dt>
                      <dd className="font-semibold text-slate-900">
                        {formatCurrency(sampleTaxPreview.base_amount, 'GHS')}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>NHIL ({sampleTaxPreview.nhil_rate}%)</dt>
                      <dd>{formatCurrency(sampleTaxPreview.nhil_amount, 'GHS')}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>GETFund Levy ({sampleTaxPreview.getfund_rate}%)</dt>
                      <dd>{formatCurrency(sampleTaxPreview.getfund_amount, 'GHS')}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>COVID-19 Health Recovery ({sampleTaxPreview.covid_levy_rate}%)</dt>
                      <dd>{formatCurrency(sampleTaxPreview.covid_levy_amount, 'GHS')}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>VAT Taxable Base</dt>
                      <dd className="font-medium">
                        {formatCurrency(sampleTaxPreview.vat_taxable_base, 'GHS')}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Standard VAT ({sampleTaxPreview.vat_rate}%)</dt>
                      <dd>{formatCurrency(sampleTaxPreview.vat_amount, 'GHS')}</dd>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-[#0C6460]/20 font-bold text-[#024526] text-sm">
                      <dt>Gross Payable</dt>
                      <dd>{formatCurrency(sampleTaxPreview.gross_total, 'GHS')}</dd>
                    </div>
                  </dl>
                  <p className="text-[11px] text-slate-600 pt-1">
                    Indicative dual-currency display:{' '}
                    <strong className="text-slate-900">
                      {formatDualCurrency(sampleTaxPreview.gross_total, 'GHS', fxUsdRate)}
                    </strong>
                  </p>
                </div>
              </fieldset>
            </AdminSectionCard>
          </div>

          {/* Live Multi-Currency FX Feed Card */}
          <AdminSectionCard
            title="Live Multi-Currency FX Feed (USD / GHS)"
            description="Synchronize indicative USD/GHS rates automatically via daily cron or lock an explicit Bank of Ghana / institutional treasury rate."
            icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingFxSettings || syncingFx}
                    onClick={() => void handleSaveFxSettings()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {savingFxSettings ? 'Saving FX…' : 'Save FX Settings'}
                  </button>
                  <button
                    type="button"
                    disabled={syncingFx || savingFxSettings}
                    onClick={() => void handleSyncLiveFxNow()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01331c] rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingFx ? 'motion-safe:animate-spin' : ''}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {syncingFx ? 'Syncing Live USD/GHS…' : 'Sync Live USD/GHS Now'}
                  </button>
                </div>
              ) : undefined
            }
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/55 p-4 space-y-2 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#0C6460]">
                    Active Reference Rate
                  </span>
                  <AdminStatusPill
                    label={
                      fxLockedManual
                        ? 'Locked Manual'
                        : fxAutoSyncEnabled
                          ? 'Auto-Sync Daily'
                          : 'Manual Mode'
                    }
                    tone={fxLockedManual ? 'amber' : fxAutoSyncEnabled ? 'emerald' : 'slate'}
                    dot
                  />
                </div>
                <p className="text-2xl font-bold text-[#024526]">
                  1 USD = GHS {Number.isFinite(fxUsdRate) ? fxUsdRate.toFixed(2) : DEFAULT_FX_USD_RATE.toFixed(2)}
                </p>
                <div className="text-xs text-slate-700 space-y-1 pt-1 border-t border-[#0C6460]/15">
                  <p>
                    <strong className="text-slate-900">Source:</strong> {fxSourceLabel}
                  </p>
                  <p>
                    <strong className="text-slate-900">Last Synced:</strong>{' '}
                    {fxLastSyncedAt ? formatDate(fxLastSyncedAt, true) : 'Not synced via live feed yet'}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-start gap-3 min-h-[44px] p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={fxAutoSyncEnabled}
                    onChange={(e) => setFxAutoSyncEnabled(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                  />
                  <span className="text-xs leading-snug">
                    <strong className="block text-slate-900">Auto-Sync Daily</strong>
                    <span className="text-slate-600">
                      Refresh USD/GHS automatically each day from open exchange rate feeds during scheduled cron runs.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 min-h-[44px] p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={fxLockedManual}
                    onChange={(e) => setFxLockedManual(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#B45309] shrink-0"
                  />
                  <span className="text-xs leading-snug">
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Lock className="w-3 h-3 text-[#B45309]" strokeWidth={2} aria-hidden="true" />
                      Lock Manual Rate
                    </strong>
                    <span className="block text-slate-600">
                      Prevent automated cron jobs from overwriting the manual GHS/USD rate set above.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </AdminSectionCard>

          {canManage && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex items-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg shadow-xs disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {savingPolicy ? 'Saving Finance Policy…' : 'Save Refund, GRA Tax & FX Policies'}
              </button>
            </div>
          )}
          </form>

          {/* Multi-Currency Settlement Accounts (GHS, USD, EUR, GBP + Mobile Money) */}
          <AdminSectionCard
            title="Multi-Currency Settlement Accounts (GHS, USD, EUR, GBP & Mobile Money)"
            description="Configure official bank wire and Mobile Money settlement instructions printed automatically on proforma, official tax, and corporate PO invoices based on invoice currency."
            icon={<Landmark className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              canManage ? (
                <button
                  type="button"
                  disabled={savingSettlement || settlementConfig.accounts.length >= 12}
                  onClick={openAddSettlementAccount}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Add Settlement Account
                </button>
              ) : undefined
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {settlementConfig.accounts.map((acct) => {
                  const currencyCode = acct.currency.toUpperCase();
                  const currencyTone = CURRENCY_BADGE_TONES[currencyCode] ?? 'slate';
                  const isLastRemaining = settlementConfig.accounts.length <= 1;
                  return (
                    <div
                      key={acct.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                        acct.is_default
                          ? 'border-[#0C6460]/40 bg-[#EFFDFC]/35'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <AdminStatusPill label={currencyCode} tone={currencyTone} />
                              {acct.is_default && (
                                <AdminStatusPill
                                  label={`Default for ${currencyCode}`}
                                  tone="emerald"
                                  dot
                                />
                              )}
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 mt-2">
                              {acct.label}
                            </h3>
                          </div>
                        </div>

                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs border-t border-slate-200/80 pt-3">
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Bank Name
                            </dt>
                            <dd className="text-slate-900 font-medium mt-0.5">
                              {acct.bank_name || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Branch
                            </dt>
                            <dd className="text-slate-800 mt-0.5">{acct.branch || '—'}</dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Account Name
                            </dt>
                            <dd className="text-slate-900 font-medium mt-0.5">
                              {acct.account_name || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Account Number
                            </dt>
                            <dd className="font-mono text-slate-900 mt-0.5 break-all" translate="no">
                              {acct.account_number || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              SWIFT / BIC
                            </dt>
                            <dd className="font-mono text-slate-800 mt-0.5" translate="no">
                              {acct.swift_code || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Mobile Money Network
                            </dt>
                            <dd className="text-slate-800 mt-0.5">
                              {acct.momo_network || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              MoMo Number
                            </dt>
                            <dd className="font-mono text-slate-900 mt-0.5 tabular-nums" translate="no">
                              {acct.momo_number || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1">
                              <Smartphone className="w-3 h-3 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              Mobile Money Merchant ID
                            </dt>
                            <dd className="font-mono font-semibold text-[#024526] mt-0.5 tabular-nums" translate="no">
                              {acct.momo_merchant_id || '—'}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200/80">
                          {!acct.is_default && (
                            <button
                              type="button"
                              disabled={savingSettlement}
                              onClick={() => void handleSetDefaultAccount(acct)}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <Star className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Set as Default for {currencyCode}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={savingSettlement}
                            onClick={() => openEditSettlementAccount(acct)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={savingSettlement || isLastRemaining}
                            onClick={() => setRemoveAccountTarget(acct)}
                            title={
                              isLastRemaining
                                ? 'At least one settlement account must remain configured.'
                                : `Remove ${acct.label}`
                            }
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-600">
                Server-generated PDFs and interactive A4 invoice modals automatically match the default settlement account for each invoice currency ({settlementConfig.accounts.length} of 12 configured).
              </p>
            </div>
          </AdminSectionCard>

          {/* Official Invoice Status Stamps & Custom Footer Terms */}
          <AdminSectionCard
            title="Official Invoice Status Stamps & Custom Footer Terms"
            description="Control diagonal status stamps and tailored payment footer disclosures printed across Proforma, Official Tax, and Corporate PO invoices."
            icon={<Stamp className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingSettlement}
                    onClick={handleResetStampDefaults}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Reset Stamp Defaults
                  </button>
                  <button
                    type="button"
                    disabled={savingSettlement}
                    onClick={() => void saveSettlementAccountsConfig(settlementConfig)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01331c] rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {savingSettlement ? (
                      <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {savingSettlement ? 'Saving…' : 'Save Stamps & Footer Terms'}
                  </button>
                </div>
              ) : undefined
            }
          >
            <fieldset disabled={!canManage || savingSettlement} className="space-y-5 disabled:opacity-75">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/80">
                <label className="inline-flex items-center gap-3 min-h-[44px] text-sm font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settlementConfig.stamps.show_status_stamp}
                    onChange={(e) => updateStampField('show_status_stamp', e.target.checked)}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Show Status Stamp on Invoices
                </label>

                <div
                  className={`flex flex-wrap items-center gap-2 ${
                    settlementConfig.stamps.show_status_stamp ? 'opacity-100' : 'opacity-40'
                  }`}
                  aria-label="Invoice status stamp label preview"
                >
                  <span className="px-2.5 py-1 text-[11px] font-extrabold tracking-widest uppercase border-2 border-emerald-700 text-emerald-800 rounded">
                    {settlementConfig.stamps.paid_label || 'PAID'}
                  </span>
                  <span className="px-2.5 py-1 text-[11px] font-extrabold tracking-widest uppercase border-2 border-amber-700 text-amber-800 rounded">
                    {settlementConfig.stamps.proforma_label || 'PROFORMA INVOICE'}
                  </span>
                  <span className="px-2.5 py-1 text-[11px] font-extrabold tracking-widest uppercase border-2 border-[#0C6460] text-[#024526] rounded">
                    {settlementConfig.stamps.approved_po_label || 'APPROVED CORPORATE PO'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor={`${fid}-stamp-paid`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Paid Invoice Stamp Label
                  </label>
                  <input
                    id={`${fid}-stamp-paid`}
                    type="text"
                    maxLength={48}
                    value={settlementConfig.stamps.paid_label}
                    onChange={(e) => updateStampField('paid_label', e.target.value)}
                    placeholder="PAID"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold uppercase tracking-wide border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-stamp-proforma`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Proforma Invoice Stamp Label
                  </label>
                  <input
                    id={`${fid}-stamp-proforma`}
                    type="text"
                    maxLength={48}
                    value={settlementConfig.stamps.proforma_label}
                    onChange={(e) => updateStampField('proforma_label', e.target.value)}
                    placeholder="PROFORMA INVOICE"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold uppercase tracking-wide border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-stamp-po`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Approved Corporate PO Stamp Label
                  </label>
                  <input
                    id={`${fid}-stamp-po`}
                    type="text"
                    maxLength={48}
                    value={settlementConfig.stamps.approved_po_label}
                    onChange={(e) => updateStampField('approved_po_label', e.target.value)}
                    placeholder="APPROVED CORPORATE PO"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-semibold uppercase tracking-wide border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor={`${fid}-footer-proforma`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Proforma Invoice Footer Terms
                  </label>
                  <textarea
                    id={`${fid}-footer-proforma`}
                    rows={4}
                    maxLength={500}
                    value={settlementConfig.stamps.footer_terms_proforma}
                    onChange={(e) => updateStampField('footer_terms_proforma', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-footer-tax`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Official Tax Invoice Footer Terms
                  </label>
                  <textarea
                    id={`${fid}-footer-tax`}
                    rows={4}
                    maxLength={500}
                    value={settlementConfig.stamps.footer_terms_tax}
                    onChange={(e) => updateStampField('footer_terms_tax', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-footer-po`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Corporate PO Invoice Footer Terms
                  </label>
                  <textarea
                    id={`${fid}-footer-po`}
                    rows={4}
                    maxLength={500}
                    value={settlementConfig.stamps.footer_terms_po}
                    onChange={(e) => updateStampField('footer_terms_po', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>
            </fieldset>
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 5: WEBHOOKS & FINANCIAL REPORTS
         ===================================================================== */}
      {activeTab === 'webhooks' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-webhooks`} className="space-y-6">
          {/* Date-Range Financial Summary Export */}
          <AdminSectionCard
            title="Date-Range Financial Summary Export (Excel-Compatible CSV)"
            description="Filter invoices, installment receipts, credit notes, and payment challenges by date range and download audit-ready CSV ledgers."
            icon={<FileSpreadsheet className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label htmlFor={`${fid}-rfrom`} className="block text-xs font-semibold text-slate-700 mb-1">
                    From Date
                  </label>
                  <input
                    id={`${fid}-rfrom`}
                    type="date"
                    value={reportFrom}
                    onChange={(e) => setReportFrom(e.target.value)}
                    className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-rto`} className="block text-xs font-semibold text-slate-700 mb-1">
                    To Date
                  </label>
                  <input
                    id={`${fid}-rto`}
                    type="date"
                    value={reportTo}
                    onChange={(e) => setReportTo(e.target.value)}
                    className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                {(reportFrom || reportTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportFrom('');
                      setReportTo('');
                    }}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Clear Range
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    exportToCsv(
                      `tsl-invoices-${dateSuffix}.csv`,
                      [
                        'Invoice Number',
                        'Issued Date',
                        'Due Date',
                        'Bill To Name',
                        'Organization',
                        'Email',
                        'Currency',
                        'Subtotal',
                        'Discount',
                        'Tax Amount',
                        'Total Amount',
                        'Amount Paid',
                        'Outstanding',
                        'Status',
                        'Payment Method',
                        'Payment Reference',
                      ],
                      reportStats.rInv.map((i) => [
                        i.invoice_number,
                        i.issued_at,
                        i.due_date ?? '',
                        i.bill_to_name,
                        i.bill_to_organization ?? '',
                        i.bill_to_email ?? '',
                        i.currency,
                        i.subtotal,
                        i.discount_total,
                        i.tax_amount,
                        i.total_amount,
                        i.amount_paid,
                        Math.max(0, Number(i.total_amount) - Number(i.amount_paid)),
                        i.status,
                        i.payment_method ?? '',
                        i.payment_reference ?? '',
                      ])
                    )
                  }
                  className="inline-flex items-center justify-between gap-2 min-h-[48px] px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 hover:border-[#0C6460] hover:bg-[#EFFDFC]/60 rounded-xl transition-colors"
                >
                  <span className="text-left">
                    <span className="block font-bold text-slate-900">Invoices Ledger</span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      {formatNumber(reportStats.rInv.length)} rows
                    </span>
                  </span>
                  <Download className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportToCsv(
                      `tsl-installment-receipts-${dateSuffix}.csv`,
                      [
                        'Payment ID',
                        'Invoice Number',
                        'Received At',
                        'Amount',
                        'Currency',
                        'Method',
                        'Reference',
                        'Notes',
                      ],
                      reportStats.rPay.map((p) => [
                        p.id,
                        invoiceMap.get(p.invoice_id)?.invoice_number ?? p.invoice_id,
                        p.received_at,
                        p.amount,
                        p.currency,
                        p.payment_method,
                        p.reference ?? '',
                        p.notes ?? '',
                      ])
                    )
                  }
                  className="inline-flex items-center justify-between gap-2 min-h-[48px] px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 hover:border-[#0C6460] hover:bg-[#EFFDFC]/60 rounded-xl transition-colors"
                >
                  <span className="text-left">
                    <span className="block font-bold text-slate-900">Installment Receipts</span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      {formatNumber(reportStats.rPay.length)} rows
                    </span>
                  </span>
                  <Download className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportToCsv(
                      `tsl-credit-notes-${dateSuffix}.csv`,
                      [
                        'Credit Note Number',
                        'Invoice Number',
                        'Issued At',
                        'Policy Tier',
                        'Amount',
                        'Currency',
                        'Refund Method',
                        'Gateway Refund Ref',
                        'Status',
                        'Reason',
                      ],
                      reportStats.rCn.map((c) => [
                        c.credit_note_number,
                        c.invoice_number ?? invoiceMap.get(c.invoice_id)?.invoice_number ?? c.invoice_id,
                        c.issued_at,
                        c.policy_tier,
                        c.amount,
                        c.currency,
                        c.refund_method,
                        c.gateway_refund_ref ?? '',
                        c.status,
                        c.reason,
                      ])
                    )
                  }
                  className="inline-flex items-center justify-between gap-2 min-h-[48px] px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 hover:border-[#0C6460] hover:bg-[#EFFDFC]/60 rounded-xl transition-colors"
                >
                  <span className="text-left">
                    <span className="block font-bold text-slate-900">Credit Notes &amp; Refunds</span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      {formatNumber(reportStats.rCn.length)} rows
                    </span>
                  </span>
                  <Download className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportToCsv(
                      `tsl-payment-challenges-${dateSuffix}.csv`,
                      [
                        'Case Number',
                        'Created At',
                        'Challenge Type',
                        'Priority',
                        'Status',
                        'Reporter Name',
                        'Reporter Email',
                        'Reporter Phone',
                        'Registration Code',
                        'Provider',
                        'Transaction Reference',
                        'Amount Claimed',
                        'Currency',
                        'Deducted At',
                        'Resolved At',
                        'Resolution Notes',
                      ],
                      reportStats.rCh.map((c) => [
                        c.case_number,
                        c.created_at,
                        c.challenge_type,
                        c.priority,
                        c.status,
                        c.reporter_name,
                        c.reporter_email,
                        c.reporter_phone ?? '',
                        c.registration_code ?? '',
                        c.payment_provider ?? '',
                        c.transaction_reference ?? '',
                        c.amount_claimed,
                        c.currency,
                        c.deducted_at ?? '',
                        c.resolved_at ?? '',
                        c.resolution_notes ?? '',
                      ])
                    )
                  }
                  className="inline-flex items-center justify-between gap-2 min-h-[48px] px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 hover:border-[#0C6460] hover:bg-[#EFFDFC]/60 rounded-xl transition-colors"
                >
                  <span className="text-left">
                    <span className="block font-bold text-slate-900">Payment Challenges</span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      {formatNumber(reportStats.rCh.length)} rows
                    </span>
                  </span>
                  <Download className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          </AdminSectionCard>

          {/* Live Payment Webhook Events Audit Table */}
          <AdminSectionCard
            title={`Payment Gateway Webhook Audit Log (${formatNumber(filteredWebhooks.length)})`}
            description="Immutable idempotency log of incoming Paystack, Stripe, Flutterwave, and Hubtel server-to-server webhook deliveries."
            padding="none"
          >
            {/* Search, Filters, Date Range & Sort Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor={`${fid}-wh-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-wh-search`}
                    type="search"
                    value={whSearch}
                    onChange={(e) => {
                      setWhSearch(e.target.value);
                      setWhPage(1);
                    }}
                    placeholder="Event type, reference, error…"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-wh-prov`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Gateway
                </label>
                <select
                  id={`${fid}-wh-prov`}
                  value={whProviderFilter}
                  onChange={(e) => {
                    setWhProviderFilter(e.target.value);
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Gateways</option>
                  <option value="paystack">Paystack</option>
                  <option value="stripe">Stripe</option>
                  <option value="flutterwave">Flutterwave</option>
                  <option value="hubtel">Hubtel</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-wh-status`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  id={`${fid}-wh-status`}
                  value={whStatusFilter}
                  onChange={(e) => {
                    setWhStatusFilter(e.target.value);
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  <option value="processed">Processed</option>
                  <option value="received">Received</option>
                  <option value="ignored">Ignored</option>
                  <option value="failed">Failed</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-wh-sig`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Signature
                </label>
                <select
                  id={`${fid}-wh-sig`}
                  value={whSigFilter}
                  onChange={(e) => {
                    setWhSigFilter(e.target.value as 'all' | 'valid' | 'invalid');
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Signatures</option>
                  <option value="valid">Valid Signature</option>
                  <option value="invalid">Invalid Signature</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fid}-wh-from`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Received From
                </label>
                <input
                  id={`${fid}-wh-from`}
                  type="date"
                  value={whDateFrom}
                  onChange={(e) => {
                    setWhDateFrom(e.target.value);
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-wh-to`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Received To
                </label>
                <input
                  id={`${fid}-wh-to`}
                  type="date"
                  value={whDateTo}
                  onChange={(e) => {
                    setWhDateTo(e.target.value);
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label htmlFor={`${fid}-wh-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sort By
                </label>
                <select
                  id={`${fid}-wh-sort`}
                  value={whSort}
                  onChange={(e) => {
                    setWhSort(e.target.value as WebhookSortOption);
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="created_desc">Newest First</option>
                  <option value="created_asc">Oldest First</option>
                  <option value="provider_asc">Gateway (A–Z)</option>
                  <option value="status_asc">Status (A–Z)</option>
                </select>
              </div>

              {(whSearch ||
                whProviderFilter !== 'all' ||
                whStatusFilter !== 'all' ||
                whSigFilter !== 'all' ||
                whDateFrom ||
                whDateTo ||
                whSort !== 'created_desc') && (
                <button
                  type="button"
                  onClick={() => {
                    setWhSearch('');
                    setWhProviderFilter('all');
                    setWhStatusFilter('all');
                    setWhSigFilter('all');
                    setWhDateFrom('');
                    setWhDateTo('');
                    setWhSort('created_desc');
                    setWhPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Reset
                </button>
              )}
            </div>

            {filteredWebhooks.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<Webhook className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No webhook events match the current filter"
                description="Live Paystack, Stripe, Flutterwave, and Hubtel callbacks appear here automatically with HMAC signature checks."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <caption className="visually-hidden">Payment Webhook Audit Events</caption>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-4 py-3">Timestamp</th>
                      <th scope="col" className="px-3 py-3">Gateway &amp; Event</th>
                      <th scope="col" className="px-3 py-3">Reference</th>
                      <th scope="col" className="px-3 py-3">Signature</th>
                      <th scope="col" className="px-3 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Payload</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {whSlice.items.map((w) => (
                      <tr key={w.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {formatDate(w.created_at, true)}
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-bold text-slate-900 uppercase">{w.provider}</span>
                          <span className="block font-mono text-[11px] text-slate-600">
                            {w.event_type}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                          {w.reference || w.external_event_id || '—'}
                        </td>
                        <td className="px-3 py-3">
                          <AdminStatusPill
                            label={w.signature_valid ? 'Valid Signature' : 'Invalid Signature'}
                            tone={w.signature_valid ? 'emerald' : 'rose'}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <AdminStatusPill
                            label={w.status}
                            tone={
                              w.status === 'processed'
                                ? 'emerald'
                                : w.status === 'failed'
                                  ? 'rose'
                                  : w.status === 'ignored'
                                    ? 'slate'
                                    : 'sky'
                            }
                          />
                          {w.error_message && (
                            <p className="text-[10px] text-red-700 mt-0.5 max-w-[200px] truncate">
                              {w.error_message}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedWebhook(w)}
                            className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={filteredWebhooks.length}
              page={whSlice.page}
              pageSize={whSlice.pageSize}
              onPageChange={setWhPage}
              onPageSizeChange={setWhPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="webhook events"
              ariaLabel="Webhook events pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          DIALOG 1: RECORD INSTALLMENT / PARTIAL PAYMENT
         ===================================================================== */}
      <AdminDialog
        open={Boolean(installmentInvoice)}
        onClose={() => setInstallmentInvoice(null)}
        title={`Record Payment — ${installmentInvoice?.invoice_number ?? ''}`}
        description={
          installmentInvoice
            ? `${installmentInvoice.bill_to_name}${installmentInvoice.bill_to_organization ? ` · ${installmentInvoice.bill_to_organization}` : ''}`
            : undefined
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInstallmentInvoice(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="record-installment-form"
              disabled={savingInstallment}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Banknote className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {savingInstallment ? 'Recording…' : 'Record Payment'}
            </button>
          </>
        }
      >
        {installmentInvoice && (
          <form
            id="record-installment-form"
            onSubmit={(e) => void handleRecordInstallment(e)}
            className="space-y-4"
          >
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs tabular-nums">
              <div>
                <span className="text-slate-500 block">Invoice Total</span>
                <strong className="text-slate-900">
                  {formatCurrency(installmentInvoice.total_amount, installmentInvoice.currency)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Paid So Far</span>
                <strong className="text-emerald-800">
                  {formatCurrency(installmentInvoice.amount_paid, installmentInvoice.currency)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Remaining Due</span>
                <strong className="text-[#B45309]">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(installmentInvoice.total_amount) -
                        Number(installmentInvoice.amount_paid)
                    ),
                    installmentInvoice.currency
                  )}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor={`${fid}-inst-amt`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount Received ({installmentInvoice.currency})
                </label>
                <input
                  id={`${fid}-inst-amt`}
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={instForm.amount}
                  onChange={(e) => setInstForm((p) => ({ ...p, amount: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label htmlFor={`${fid}-inst-method`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  id={`${fid}-inst-method`}
                  value={instForm.payment_method}
                  onChange={(e) => setInstForm((p) => ({ ...p, payment_method: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {INSTALLMENT_METHOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${fid}-inst-ref`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment / Transfer Reference
                </label>
                <input
                  id={`${fid}-inst-ref`}
                  type="text"
                  value={instForm.reference}
                  onChange={(e) => setInstForm((p) => ({ ...p, reference: e.target.value }))}
                  placeholder="EFT / MoMo / Cheque ref…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor={`${fid}-inst-date`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Received Date &amp; Time
                </label>
                <input
                  id={`${fid}-inst-date`}
                  type="datetime-local"
                  value={instForm.received_at}
                  onChange={(e) => setInstForm((p) => ({ ...p, received_at: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor={`${fid}-inst-notes`} className="block text-xs font-semibold text-slate-700 mb-1">
                Remittance Notes (Optional)
              </label>
              <textarea
                id={`${fid}-inst-notes`}
                rows={2}
                value={instForm.notes}
                onChange={(e) => setInstForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Bank slip confirmed, withholding tax note, installment #1…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {(installmentsByInvoice.get(installmentInvoice.id)?.length ?? 0) > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">Previous Installments</p>
                <ul className="space-y-1 text-xs text-slate-600 max-h-32 overflow-y-auto">
                  {(installmentsByInvoice.get(installmentInvoice.id) ?? []).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                      <span>
                        {formatDate(p.received_at, true)} · {formatMethodLabel(p.payment_method)}
                        {p.reference ? ` (${p.reference})` : ''}
                      </span>
                      <strong className="text-emerald-800 tabular-nums">
                        {formatCurrency(p.amount, p.currency)}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        )}
      </AdminDialog>

      {/* =====================================================================
          DIALOG 2: ISSUE CREDIT NOTE & REFUND
         ===================================================================== */}
      <AdminDialog
        open={creditModalOpen}
        onClose={() => setCreditModalOpen(false)}
        title="Issue Official Credit Note & Refund"
        description="Generates an auditable CN-TSL credit note and optionally initiates a live Paystack refund to the original card or Mobile Money rail."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreditModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="issue-credit-note-form"
              disabled={savingCreditNote}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg disabled:opacity-60"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {savingCreditNote ? 'Issuing Credit Note…' : 'Issue Credit Note'}
            </button>
          </>
        }
      >
        <form
          id="issue-credit-note-form"
          onSubmit={(e) => void handleIssueCreditNote(e)}
          className="space-y-4"
        >
          <div>
            <label htmlFor={`${fid}-cn-inv`} className="block text-xs font-semibold text-slate-700 mb-1">
              Target Invoice
            </label>
            <select
              id={`${fid}-cn-inv`}
              required
              value={creditForm.invoice_id}
              onChange={(e) => {
                const inv = invoiceMap.get(e.target.value);
                setCreditForm((p) => ({
                  ...p,
                  invoice_id: e.target.value,
                  amount: inv ? String(inv.amount_paid || inv.total_amount) : p.amount,
                }));
              }}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="">Select invoice…</option>
              {invoices
                .filter((i) => i.status !== 'void')
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoice_number} — {i.bill_to_name} ({formatCurrency(i.amount_paid || i.total_amount, i.currency)})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-cn-amt`} className="block text-xs font-semibold text-slate-700 mb-1">
                Credit / Refund Amount ({selectedCreditInvoice?.currency || 'GHS'})
              </label>
              <input
                id={`${fid}-cn-amt`}
                type="number"
                step="0.01"
                min="0.01"
                required
                value={creditForm.amount}
                onChange={(e) => setCreditForm((p) => ({ ...p, amount: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cn-tier`} className="block text-xs font-semibold text-slate-700 mb-1">
                Policy Tier
              </label>
              <select
                id={`${fid}-cn-tier`}
                value={creditForm.policy_tier}
                onChange={(e) =>
                  setCreditForm((p) => ({
                    ...p,
                    policy_tier: e.target.value as CreditNotePolicyTier,
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {CREDIT_NOTE_POLICY_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {CREDIT_NOTE_POLICY_TIER_LABELS[tier]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={`${fid}-cn-rail`} className="block text-xs font-semibold text-slate-700 mb-1">
              Refund Settlement Rail
            </label>
            <select
              id={`${fid}-cn-rail`}
              value={creditForm.refund_method}
              onChange={(e) => setCreditForm((p) => ({ ...p, refund_method: e.target.value }))}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {REFUND_RAIL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {selectedCreditInvoiceHasPaystack && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
              <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-bold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={creditForm.trigger_paystack_refund}
                  onChange={(e) =>
                    setCreditForm((p) => ({ ...p, trigger_paystack_refund: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#B45309]"
                />
                Trigger live Paystack Refund API for ref{' '}
                <code className="font-mono">{selectedCreditInvoice?.payment_reference}</code>
              </label>
              <p className="text-[11px] text-amber-900">
                Calls Paystack&apos;s refund endpoint immediately using your server secret key. Uncheck to record a manual offline bank/MoMo refund only.
              </p>
            </div>
          )}

          <div>
            <label htmlFor={`${fid}-cn-reason`} className="block text-xs font-semibold text-slate-700 mb-1">
              Official Credit Note Reason
            </label>
            <input
              id={`${fid}-cn-reason`}
              type="text"
              required
              value={creditForm.reason}
              onChange={(e) => setCreditForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Cancellation received 16 days prior to workshop start…"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor={`${fid}-cn-notes`} className="block text-xs font-semibold text-slate-700 mb-1">
              Internal Finance Notes (Optional)
            </label>
            <textarea
              id={`${fid}-cn-notes`}
              rows={2}
              value={creditForm.notes}
              onChange={(e) => setCreditForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </AdminDialog>

      {/* =====================================================================
          DIALOG 3: LOG STAFF PAYMENT CHALLENGE (PHONE / EMAIL / WALK-IN)
         ===================================================================== */}
      <AdminDialog
        open={logChallengeOpen}
        onClose={() => setLogChallengeOpen(false)}
        title="Log Staff Payment Challenge"
        description="Record a phone, email, or walk-in delegate payment challenge directly into the tracked PC-TSL case queue."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLogChallengeOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="staff-challenge-form"
              disabled={savingStaffChallenge}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {savingStaffChallenge ? 'Logging Case…' : 'Create Tracked Case'}
            </button>
          </>
        }
      >
        <form
          id="staff-challenge-form"
          onSubmit={(e) => void handleCreateStaffChallenge(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-sc-type`} className="block text-xs font-semibold text-slate-700 mb-1">
                Challenge Category
              </label>
              <select
                id={`${fid}-sc-type`}
                value={staffChallengeForm.challenge_type}
                onChange={(e) => {
                  const nextType = e.target.value as PaymentChallengeType;
                  setStaffChallengeForm((p) => ({
                    ...p,
                    challenge_type: nextType,
                    priority: PAYMENT_CHALLENGE_TYPE_LABELS[nextType].defaultPriority,
                  }));
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {PAYMENT_CHALLENGE_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {PAYMENT_CHALLENGE_TYPE_LABELS[ct].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${fid}-sc-prio`} className="block text-xs font-semibold text-slate-700 mb-1">
                Priority Level
              </label>
              <select
                id={`${fid}-sc-prio`}
                value={staffChallengeForm.priority}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({
                    ...p,
                    priority: e.target.value as PaymentChallengePriority,
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="urgent">Urgent (Immediate SLA)</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
              </select>
            </div>
            <div>
              <label htmlFor={`${fid}-sc-name`} className="block text-xs font-semibold text-slate-700 mb-1">
                Reporter Full Name
              </label>
              <input
                id={`${fid}-sc-name`}
                type="text"
                required
                value={staffChallengeForm.reporter_name}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, reporter_name: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-email`} className="block text-xs font-semibold text-slate-700 mb-1">
                Reporter Email
              </label>
              <input
                id={`${fid}-sc-email`}
                type="email"
                required
                value={staffChallengeForm.reporter_email}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, reporter_email: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-phone`} className="block text-xs font-semibold text-slate-700 mb-1">
                Reporter Phone
              </label>
              <input
                id={`${fid}-sc-phone`}
                type="tel"
                value={staffChallengeForm.reporter_phone}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, reporter_phone: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-reg`} className="block text-xs font-semibold text-slate-700 mb-1">
                Registration Code (Optional)
              </label>
              <input
                id={`${fid}-sc-reg`}
                type="text"
                value={staffChallengeForm.registration_code}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, registration_code: e.target.value }))
                }
                placeholder="TSL-REG-2026-…"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-prov`} className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Provider / Rail
              </label>
              <select
                id={`${fid}-sc-prov`}
                value={staffChallengeForm.payment_provider}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, payment_provider: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${fid}-sc-ref`} className="block text-xs font-semibold text-slate-700 mb-1">
                Gateway / MoMo / Bank Reference
              </label>
              <input
                id={`${fid}-sc-ref`}
                type="text"
                value={staffChallengeForm.transaction_reference}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, transaction_reference: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-amt`} className="block text-xs font-semibold text-slate-700 mb-1">
                Claimed Amount
              </label>
              <input
                id={`${fid}-sc-amt`}
                type="number"
                step="0.01"
                min="0"
                value={staffChallengeForm.amount_claimed}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, amount_claimed: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-sc-ded`} className="block text-xs font-semibold text-slate-700 mb-1">
                Deduction Date &amp; Time (Optional)
              </label>
              <input
                id={`${fid}-sc-ded`}
                type="datetime-local"
                value={staffChallengeForm.deducted_at}
                onChange={(e) =>
                  setStaffChallengeForm((p) => ({ ...p, deducted_at: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${fid}-sc-inv`} className="block text-xs font-semibold text-slate-700 mb-1">
              Link Existing Invoice (Optional)
            </label>
            <select
              id={`${fid}-sc-inv`}
              value={staffChallengeForm.invoice_id}
              onChange={(e) =>
                setStaffChallengeForm((p) => ({ ...p, invoice_id: e.target.value }))
              }
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="">None / Auto-resolve via registration code</option>
              {invoices.slice(0, 100).map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} — {inv.bill_to_name} ({formatCurrency(inv.total_amount, inv.currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${fid}-sc-desc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Incident Details
            </label>
            <textarea
              id={`${fid}-sc-desc`}
              rows={3}
              required
              value={staffChallengeForm.description}
              onChange={(e) =>
                setStaffChallengeForm((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="Summarize delegate call/email details, MoMo SMS receipt, bank remittance slip…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </AdminDialog>

      {/* =====================================================================
          DIALOG 4: CASE REVIEW & RESOLUTION DRAWER
         ===================================================================== */}
      <AdminDialog
        open={Boolean(activeChallenge)}
        onClose={() => setActiveChallenge(null)}
        title={
          activeChallenge
            ? `Case ${activeChallenge.case_number} — ${PAYMENT_CHALLENGE_TYPE_LABELS[activeChallenge.challenge_type].shortLabel}`
            : 'Payment Challenge'
        }
        description={
          activeChallenge
            ? `Logged ${formatDate(activeChallenge.created_at, true)} · Reported by ${activeChallenge.reporter_name}`
            : undefined
        }
        size="xl"
        footer={
          activeChallenge ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <button
                type="button"
                onClick={() => printChallengeDossier(activeChallenge)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Print Case Dossier
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {canManage &&
                  !PAYMENT_CHALLENGE_STATUS_META[activeChallenge.status]?.isTerminal &&
                  Boolean(activeChallenge.registration_id || activeChallenge.registration_code) && (
                    <button
                      type="button"
                      disabled={savingCase}
                      onClick={() => setReconcileConfirmOpen(true)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                    >
                      <FileCheck2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Reconcile &amp; Mark Registration Paid
                    </button>
                  )}

                {canManage &&
                  !PAYMENT_CHALLENGE_STATUS_META[activeChallenge.status]?.isTerminal && (
                    <button
                      type="button"
                      disabled={savingCase}
                      onClick={() => openCreditNoteModal({ challenge: activeChallenge })}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg disabled:opacity-60"
                    >
                      <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Approve Refund &amp; Issue Credit Note
                    </button>
                  )}

                {canManage && (
                  <button
                    type="button"
                    disabled={savingCase}
                    onClick={() => void handleUpdateChallenge(false)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingCase ? 'Saving…' : 'Save Case Update'}
                  </button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {activeChallenge && (
          <div className="space-y-5 text-sm">
            {/* Case Summary Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <p className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                  Reporter &amp; Registration
                </p>
                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Full Name</dt>
                    <dd className="font-semibold text-slate-900">{activeChallenge.reporter_name}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="font-medium text-slate-800">{activeChallenge.reporter_email}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="text-slate-800">{activeChallenge.reporter_phone || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Registration Code</dt>
                    <dd className="font-mono font-bold text-[#0C6460]">
                      {activeChallenge.registration_code || 'Unlinked'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Linked Invoice</dt>
                    <dd className="font-mono font-semibold text-slate-900">
                      {(activeChallenge.invoice_id
                        ? invoiceMap.get(activeChallenge.invoice_id)?.invoice_number
                        : null) ||
                        activeChallenge.invoice?.invoice_number ||
                        activeChallenge.invoice_number ||
                        'Not linked'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <p className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                  Claim &amp; Payment Proof
                </p>
                <dl className="space-y-1.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Amount Claimed</dt>
                    <dd className="font-bold text-slate-900">
                      {formatCurrency(activeChallenge.amount_claimed, activeChallenge.currency)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Provider / Rail</dt>
                    <dd className="font-semibold text-slate-800">
                      {formatMethodLabel(activeChallenge.payment_provider)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Transaction Reference</dt>
                    <dd className="font-mono font-semibold text-slate-900 break-all">
                      {activeChallenge.transaction_reference || '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Deduction Timestamp</dt>
                    <dd className="text-slate-800">
                      {activeChallenge.deducted_at
                        ? formatDate(activeChallenge.deducted_at, true)
                        : '—'}
                    </dd>
                  </div>
                  {activeChallenge.evidence_url &&
                    safeCmsHref(activeChallenge.evidence_url, null) && (
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                        <dt className="text-slate-500">Supporting Evidence</dt>
                        <dd>
                          <a
                            href={safeCmsHref(activeChallenge.evidence_url, null) ?? '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0C6460] hover:underline"
                          >
                            View Attachment
                            <ExternalLink className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                          </a>
                        </dd>
                      </div>
                    )}
                </dl>
              </div>
            </div>

            {/* Incident Statement */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5">
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Delegate Statement
              </p>
              <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {activeChallenge.description}
              </p>
            </div>

            {/* Policy Eligibility Evaluator */}
            <div className="p-4 rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/55 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#024526]">
                  <ShieldCheck className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  Refund &amp; Dispute Policy Eligibility Calculator
                </span>
                {activeChallenge.challenge_type === 'deducted_not_reflected' ||
                activeChallenge.challenge_type === 'duplicate_charge' ? (
                  <AdminStatusPill label="100% Reconciliation / Reversal Eligible" tone="emerald" />
                ) : activeChallengeEligibility?.result ? (
                  <AdminStatusPill
                    label={activeChallengeEligibility.result.label}
                    tone={
                      activeChallengeEligibility.result.tier === 'full_refund'
                        ? 'emerald'
                        : activeChallengeEligibility.result.tier === 'partial_refund'
                          ? 'amber'
                          : 'sky'
                    }
                  />
                ) : (
                  <AdminStatusPill label="Event Date Not Linked" tone="slate" />
                )}
              </div>

              {activeChallenge.challenge_type === 'deducted_not_reflected' ||
              activeChallenge.challenge_type === 'duplicate_charge' ? (
                <p className="text-slate-700 leading-relaxed">
                  Under TSL&apos;s Payment Dispute Policy, confirmed{' '}
                  <strong>{PAYMENT_CHALLENGE_TYPE_LABELS[activeChallenge.challenge_type].label}</strong>{' '}
                  claims qualify for immediate 100% registration reconciliation or full refund
                  within {refundPolicy.deducted_not_reflected_sla_hours} business hours,
                  independent of cancellation cutoff dates.
                </p>
              ) : activeChallengeEligibility?.result ? (
                <div className="space-y-1 text-slate-700">
                  <p>{activeChallengeEligibility.result.explanation}</p>
                  <p className="font-semibold text-[#024526] tabular-nums">
                    Computed Refundable Amount:{' '}
                    {formatCurrency(
                      activeChallengeEligibility.result.refundable_amount,
                      activeChallenge.currency
                    )}{' '}
                    ({activeChallengeEligibility.result.refund_percent}% of{' '}
                    {formatCurrency(
                      activeChallengeEligibility.basisAmount,
                      activeChallenge.currency
                    )}
                    )
                  </p>
                </div>
              ) : (
                <p className="text-slate-600">
                  Link this case to an event or invoice to calculate automated days-until-event refund tiers.
                </p>
              )}
            </div>

            {/* Resolution Controls */}
            <fieldset disabled={!canManage || savingCase} className="space-y-4 disabled:opacity-75">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fid}-case-st`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Case Status
                  </label>
                  <select
                    id={`${fid}-case-st`}
                    value={caseStatusDraft}
                    onChange={(e) =>
                      setCaseStatusDraft(e.target.value as PaymentChallengeStatus)
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {PAYMENT_CHALLENGE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {PAYMENT_CHALLENGE_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${fid}-case-pr`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Case Priority
                  </label>
                  <select
                    id={`${fid}-case-pr`}
                    value={casePriorityDraft}
                    onChange={(e) =>
                      setCasePriorityDraft(e.target.value as PaymentChallengePriority)
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor={`${fid}-case-notes`} className="block text-xs font-semibold text-slate-700 mb-1">
                  Investigation &amp; Resolution Notes (Visible on Case Status Tracker when resolved)
                </label>
                <textarea
                  id={`${fid}-case-notes`}
                  rows={3}
                  value={caseResolutionNotes}
                  onChange={(e) => setCaseResolutionNotes(e.target.value)}
                  placeholder="Confirmed Paystack settlement batch / bank statement credit; confirmed seat and dispatched receipt…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </fieldset>
          </div>
        )}
      </AdminDialog>

      {/* =====================================================================
          DIALOG 5: WEBHOOK JSON PAYLOAD VIEWER
         ===================================================================== */}
      <AdminDialog
        open={Boolean(selectedWebhook)}
        onClose={() => setSelectedWebhook(null)}
        title={`Webhook Payload — ${selectedWebhook?.provider.toUpperCase() ?? ''} (${selectedWebhook?.event_type ?? ''})`}
        description={
          selectedWebhook ? formatDate(selectedWebhook.created_at, true) : undefined
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedWebhook(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedWebhook && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <AdminStatusPill
                label={selectedWebhook.signature_valid ? 'Valid Signature' : 'Invalid Signature'}
                tone={selectedWebhook.signature_valid ? 'emerald' : 'rose'}
              />
              <AdminStatusPill label={`Status: ${selectedWebhook.status}`} tone="sky" />
              {selectedWebhook.reference && (
                <span className="font-mono text-slate-700">Ref: {selectedWebhook.reference}</span>
              )}
            </div>
            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-100 text-xs font-mono overflow-x-auto max-h-[55dvh]">
              {JSON.stringify((selectedWebhook.payload ?? {}) as Json, null, 2)}
            </pre>
          </div>
        )}
      </AdminDialog>

      {/* =====================================================================
          CONFIRM DIALOG: 1-CLICK RECONCILE & MARK REGISTRATION PAID
         ===================================================================== */}
      <ConfirmDialog
        open={reconcileConfirmOpen}
        onClose={() => setReconcileConfirmOpen(false)}
        onConfirm={() => handleUpdateChallenge(true)}
        busy={savingCase}
        variant="primary"
        title="Reconcile & Mark Registration Paid"
        message={
          activeChallenge
            ? `Confirm that funds for case ${activeChallenge.case_number} (${formatCurrency(activeChallenge.amount_claimed, activeChallenge.currency)}) have been confirmed on your gateway or bank statement? This marks registration ${activeChallenge.registration_code || ''} as Paid & Confirmed, settles the invoice, dispatches the official receipt email/SMS, and resolves this case.`
            : ''
        }
        confirmLabel="Confirm Reconciliation & Mark Paid"
      />

      {/* =====================================================================
          DIALOG 6: CORPORATE PURCHASE ORDER (PO) REVIEW & APPROVAL
         ===================================================================== */}
      <AdminDialog
        open={Boolean(poReviewInvoice)}
        onClose={() => {
          if (!savingPoReview) setPoReviewInvoice(null);
        }}
        lightDismiss={!savingPoReview}
        title={
          poReviewInvoice
            ? `Review Corporate PO — ${poReviewInvoice.invoice_number}`
            : 'Review Corporate Purchase Order'
        }
        description="Verify the client Purchase Order document and payment terms, then approve to confirm delegate seats and dispatch the Net invoice PDF."
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingPoReview}
              onClick={() => setPoReviewInvoice(null)}
              className="mr-auto min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
            {canManage && poReviewInvoice && (
              <>
                <button
                  type="button"
                  disabled={savingPoReview}
                  onClick={() => void handlePoDecision('reject_po')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <XCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Reject PO
                </button>
                <button
                  type="button"
                  disabled={savingPoReview}
                  onClick={() => void handlePoDecision('approve_po')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#024526] hover:bg-[#01331c] rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {savingPoReview ? (
                    <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  Approve PO &amp; Confirm Seats
                </button>
              </>
            )}
          </>
        }
      >
        {poReviewInvoice && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Organization &amp; Contact</p>
                <p className="font-bold text-slate-900 text-sm mt-0.5">
                  {poReviewInvoice.bill_to_organization || poReviewInvoice.bill_to_name}
                </p>
                <p className="text-slate-600">{poReviewInvoice.bill_to_name}</p>
                <p className="text-slate-500">{poReviewInvoice.bill_to_email || '—'}</p>
              </div>
              <div className="tabular-nums">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Invoice &amp; Terms</p>
                <p className="font-bold text-[#024526] text-sm mt-0.5">
                  {formatCurrency(poReviewInvoice.total_amount, poReviewInvoice.currency)}
                </p>
                <p className="text-slate-700 mt-0.5">
                  Terms:{' '}
                  <strong>
                    {PAYMENT_TERMS_LABELS[poReviewInvoice.payment_terms ?? 'immediate']}
                  </strong>
                  {poReviewInvoice.due_date ? ` · Due ${formatDate(poReviewInvoice.due_date)}` : ''}
                </p>
                <div className="mt-1">
                  <AdminStatusPill
                    label={
                      PO_APPROVAL_META[poReviewInvoice.po_approval_status ?? 'not_required'].label
                    }
                    tone={
                      PO_APPROVAL_META[poReviewInvoice.po_approval_status ?? 'not_required'].tone
                    }
                    dot
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/55">
              <div>
                <p className="text-[11px] font-semibold uppercase text-[#0C6460]">Purchase Order Number</p>
                <p className="font-mono text-sm font-bold text-slate-900 mt-0.5" translate="no">
                  {poReviewInvoice.po_number || 'Not supplied'}
                </p>
              </div>
              {poReviewInvoice.po_document_url && safeCmsHref(poReviewInvoice.po_document_url, null) ? (
                <a
                  href={safeCmsHref(poReviewInvoice.po_document_url, '#') ?? '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Open PO Document (PDF)
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
              ) : (
                <AdminStatusPill label="No PDF Attached" tone="slate" />
              )}
            </div>

            {poReviewInvoice.po_reviewed_at && (
              <p className="text-[11px] text-slate-500">
                Last reviewed on {formatDate(poReviewInvoice.po_reviewed_at, true)}.
              </p>
            )}

            <div>
              <label
                htmlFor={`${fid}-po-notes`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Finance Review Notes (Required when rejecting; optional when approving)
              </label>
              <textarea
                id={`${fid}-po-notes`}
                rows={3}
                value={poReviewNotes}
                onChange={(e) => setPoReviewNotes(e.target.value)}
                placeholder="Confirmed authorized procurement signature and Net-30 billing terms…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>
        )}
      </AdminDialog>

      {/* ADD / EDIT SETTLEMENT ACCOUNT MODAL */}
      <AdminDialog
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          setEditingAccountId(null);
        }}
        title={
          editingAccountId
            ? `Edit Settlement Account: ${accountDraft.label || accountDraft.currency}`
            : 'Add Multi-Currency Settlement Account'
        }
        description="Configure bank wire and Mobile Money settlement details printed on official invoices for the selected currency."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setAccountModalOpen(false);
                setEditingAccountId(null);
              }}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form={`${fid}-settlement-acct-form`}
              disabled={savingSettlement}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {savingSettlement ? (
                <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {savingSettlement
                ? 'Saving Account…'
                : editingAccountId
                  ? 'Save Account Changes'
                  : 'Add Settlement Account'}
            </button>
          </>
        }
      >
        <form
          id={`${fid}-settlement-acct-form`}
          onSubmit={(e) => void handleSaveAccountDraft(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${fid}-acct-curr`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Currency
              </label>
              <select
                id={`${fid}-acct-curr`}
                value={accountDraft.currency}
                onChange={(e) =>
                  setAccountDraft((p) => ({ ...p, currency: e.target.value.toUpperCase() }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {SETTLEMENT_CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor={`${fid}-acct-label`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Account Display Label
              </label>
              <input
                id={`${fid}-acct-label`}
                type="text"
                required
                maxLength={140}
                value={accountDraft.label}
                onChange={(e) => setAccountDraft((p) => ({ ...p, label: e.target.value }))}
                placeholder="e.g. Primary Ghana Cedis Settlement Account"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-acct-bank`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Bank Name
              </label>
              <input
                id={`${fid}-acct-bank`}
                type="text"
                maxLength={160}
                value={accountDraft.bank_name}
                onChange={(e) => setAccountDraft((p) => ({ ...p, bank_name: e.target.value }))}
                placeholder="e.g. Standard Chartered Bank Ghana"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-acct-branch`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Branch
              </label>
              <input
                id={`${fid}-acct-branch`}
                type="text"
                maxLength={120}
                value={accountDraft.branch}
                onChange={(e) => setAccountDraft((p) => ({ ...p, branch: e.target.value }))}
                placeholder="e.g. Airport City, Accra"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${fid}-acct-name`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Account Name
              </label>
              <input
                id={`${fid}-acct-name`}
                type="text"
                maxLength={160}
                value={accountDraft.account_name}
                onChange={(e) => setAccountDraft((p) => ({ ...p, account_name: e.target.value }))}
                placeholder="TSL Sustainability Ltd"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-acct-num`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Account Number / IBAN
              </label>
              <input
                id={`${fid}-acct-num`}
                type="text"
                spellCheck={false}
                maxLength={120}
                value={accountDraft.account_number}
                onChange={(e) => setAccountDraft((p) => ({ ...p, account_number: e.target.value }))}
                placeholder="0100123456789"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-acct-swift`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                SWIFT / BIC Code
              </label>
              <input
                id={`${fid}-acct-swift`}
                type="text"
                spellCheck={false}
                maxLength={32}
                value={accountDraft.swift_code}
                onChange={(e) =>
                  setAccountDraft((p) => ({ ...p, swift_code: e.target.value.toUpperCase() }))
                }
                placeholder="SCBLGHAC"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Mobile Money Settlement Details (Optional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-acct-momo-net`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Mobile Money Network
                </label>
                <input
                  id={`${fid}-acct-momo-net`}
                  type="text"
                  maxLength={64}
                  value={accountDraft.momo_network}
                  onChange={(e) => setAccountDraft((p) => ({ ...p, momo_network: e.target.value }))}
                  placeholder="MTN MoMo / Telecel Cash"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-acct-momo-num`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  MoMo Number
                </label>
                <input
                  id={`${fid}-acct-momo-num`}
                  type="tel"
                  maxLength={48}
                  value={accountDraft.momo_number}
                  onChange={(e) => setAccountDraft((p) => ({ ...p, momo_number: e.target.value }))}
                  placeholder="+233 24 000 0000"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-acct-momo-mid`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Mobile Money Merchant ID
                </label>
                <input
                  id={`${fid}-acct-momo-mid`}
                  type="text"
                  spellCheck={false}
                  maxLength={64}
                  value={accountDraft.momo_merchant_id}
                  onChange={(e) =>
                    setAccountDraft((p) => ({ ...p, momo_merchant_id: e.target.value }))
                  }
                  placeholder="e.g. 482910"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={accountDraft.is_default}
              onChange={(e) => setAccountDraft((p) => ({ ...p, is_default: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460]"
            />
            Set as Default settlement account for {accountDraft.currency || 'GHS'} invoices
          </label>
        </form>
      </AdminDialog>

      {/* REMOVE SETTLEMENT ACCOUNT CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(removeAccountTarget)}
        onClose={() => setRemoveAccountTarget(null)}
        onConfirm={() => void handleConfirmRemoveAccount()}
        busy={savingSettlement}
        confirmDisabled={settlementConfig.accounts.length <= 1}
        title="Remove Settlement Account"
        message={
          removeAccountTarget
            ? `Remove "${removeAccountTarget.label}" (${removeAccountTarget.currency.toUpperCase()}) from official invoice settlement instructions?`
            : ''
        }
        confirmLabel="Remove Account"
      />

      {/* ISSUE MANUAL OFFICIAL RECEIPT DIALOG */}
      <AdminDialog
        open={manualReceiptOpen}
        onClose={() => setManualReceiptOpen(false)}
        title="Issue Manual Official Payment Receipt"
        description="Link an existing invoice or issue a standalone official payment receipt for bank transfers, Mobile Money settlements, gateway reconciliations, or support desk requests."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setManualReceiptOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="finance-manual-receipt-form"
              disabled={savingManualReceipt}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {savingManualReceipt ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <FileCheck2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {savingManualReceipt ? 'Issuing Official Receipt…' : 'Issue Official Receipt'}
            </button>
          </>
        }
      >
        <form
          id="finance-manual-receipt-form"
          onSubmit={(e) => void handleSubmitFinanceManualReceipt(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor={`${fid}-fm-inv`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Link Existing Invoice / Registration (Optional)
            </label>
            <select
              id={`${fid}-fm-inv`}
              value={manualReceiptForm.selectedInvoiceId}
              onChange={(e) => applyInvoiceToManualReceiptForm(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="">Standalone / Custom Manual Receipt (No linked invoice)</option>
              {invoices
                .filter((i) => i.status !== 'void')
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoice_number} — {i.bill_to_name} (
                    {formatCurrency(i.total_amount, i.currency)} · {i.status.toUpperCase()})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor={`${fid}-fm-name`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Payer Name *
              </label>
              <input
                id={`${fid}-fm-name`}
                type="text"
                required
                value={manualReceiptForm.payerName}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, payerName: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-org`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Organisation
              </label>
              <input
                id={`${fid}-fm-org`}
                type="text"
                value={manualReceiptForm.payerOrganization}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, payerOrganization: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-email`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Payer Email
              </label>
              <input
                id={`${fid}-fm-email`}
                type="email"
                value={manualReceiptForm.payerEmail}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, payerEmail: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-phone`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Payer Phone
              </label>
              <input
                id={`${fid}-fm-phone`}
                type="tel"
                value={manualReceiptForm.payerPhone}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, payerPhone: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-amount`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Amount Paid *
              </label>
              <input
                id={`${fid}-fm-amount`}
                type="number"
                step="0.01"
                min={0}
                required
                value={manualReceiptForm.amountPaid}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, amountPaid: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-curr`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Currency
              </label>
              <select
                id={`${fid}-fm-curr`}
                value={manualReceiptForm.currency}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, currency: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="GHS">GHS — Ghana Cedi</option>
                <option value="USD">USD — US Dollar</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
              </select>
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-source`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Receipt Source
              </label>
              <select
                id={`${fid}-fm-source`}
                value={manualReceiptForm.receiptSource}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({
                    ...p,
                    receiptSource: e.target.value as PaymentReceiptSource,
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="manual_support">Manual Support Desk</option>
                <option value="gateway">Online Gateway (Paystack / Stripe)</option>
                <option value="bank_transfer">Bank Transfer / Corporate EFT</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="cash">Cash Receipt</option>
                <option value="cheque">Corporate Cheque</option>
                <option value="waived">Fee Waived / Complimentary</option>
              </select>
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-method`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Payment Method / Channel
              </label>
              <input
                id={`${fid}-fm-method`}
                type="text"
                value={manualReceiptForm.paymentMethod}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, paymentMethod: e.target.value }))
                }
                placeholder="e.g. bank_transfer, paystack, mobile_money"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-ref`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Gateway / Bank / MoMo Reference
              </label>
              <input
                id={`${fid}-fm-ref`}
                type="text"
                spellCheck={false}
                value={manualReceiptForm.gatewayReference}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, gatewayReference: e.target.value }))
                }
                placeholder="e.g. TSL-PAY-... or EFT-2026-0091"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-date`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Payment Date &amp; Time
              </label>
              <input
                id={`${fid}-fm-date`}
                type="datetime-local"
                value={manualReceiptForm.paymentDate}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, paymentDate: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-tin`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Client GRA TIN (Optional)
              </label>
              <input
                id={`${fid}-fm-tin`}
                type="text"
                spellCheck={false}
                value={manualReceiptForm.payerTin}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, payerTin: e.target.value }))
                }
                placeholder="e.g. C00XXXXXXXX"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-fm-reason`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Support / Issuance Reason
              </label>
              <input
                id={`${fid}-fm-reason`}
                type="text"
                value={manualReceiptForm.supportReason}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, supportReason: e.target.value }))
                }
                placeholder="Client support request"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUPPORT_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() =>
                  setManualReceiptForm((p) => ({ ...p, supportReason: preset }))
                }
                className="min-h-[36px] px-2.5 py-1 text-[11px] font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {preset}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor={`${fid}-fm-notes`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Receipt Notes (Optional)
            </label>
            <textarea
              id={`${fid}-fm-notes`}
              rows={2}
              value={manualReceiptForm.notes}
              onChange={(e) =>
                setManualReceiptForm((p) => ({ ...p, notes: e.target.value }))
              }
              placeholder="Optional receipt remarks…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {manualReceiptForm.selectedInvoiceId && (
            <label className="flex items-start gap-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={manualReceiptForm.confirmPayment}
                onChange={(e) =>
                  setManualReceiptForm((p) => ({ ...p, confirmPayment: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs text-slate-800 leading-relaxed">
                <strong className="text-[#024526]">
                  Confirm linked invoice &amp; registration as Paid
                </strong>{' '}
                — marks pending balances paid, confirms the delegate booking, and records an
                installment ledger entry if needed.
              </span>
            </label>
          )}
        </form>
      </AdminDialog>

      {/* VOID OFFICIAL RECEIPT DIALOG */}
      <AdminDialog
        open={Boolean(voidReceiptTarget)}
        onClose={() => {
          if (!voidingReceipt) {
            setVoidReceiptTarget(null);
            setVoidReasonDraft('');
          }
        }}
        title={`Void Official Receipt ${voidReceiptTarget?.receipt_number ?? ''}`}
        description="Voiding preserves the receipt number in the audit trail while marking it invalid on all exports and delegate lookups."
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={voidingReceipt}
              onClick={() => {
                setVoidReceiptTarget(null);
                setVoidReasonDraft('');
              }}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={voidingReceipt || voidReasonDraft.trim().length < 4}
              onClick={() => void handleConfirmVoidReceipt()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              {voidingReceipt ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <XCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {voidingReceipt ? 'Voiding…' : 'Confirm Void Receipt'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-700 leading-relaxed">
            Provide the audit reason for voiding receipt{' '}
            <code className="font-mono font-bold text-slate-900" translate="no">
              {voidReceiptTarget?.receipt_number}
            </code>{' '}
            ({voidReceiptTarget?.payer_name}).
          </p>
          <div>
            <label
              htmlFor={`${fid}-void-reason`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Mandatory Void Reason *
            </label>
            <textarea
              id={`${fid}-void-reason`}
              rows={3}
              required
              value={voidReasonDraft}
              onChange={(e) => setVoidReasonDraft(e.target.value)}
              placeholder="e.g. Duplicate manual entry superseded by gateway settlement…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>
        </div>
      </AdminDialog>

      {/* OFFICIAL A4 INVOICE MODAL */}
      <InvoiceModal
        open={Boolean(viewInvoice)}
        invoice={viewInvoice}
        onClose={() => {
          setViewInvoice(null);
          setInvoiceEmailStatus(null);
        }}
        orgName={settings.org_name || 'TSL Sustainability Ltd'}
        orgAddress={settings.address}
        orgGhanaPostGps={settings.ghana_post_gps}
        orgEmail={settings.primary_email}
        orgPhone={settings.support_phone}
        orgSecondaryPhone={settings.secondary_phone}
        orgTertiaryPhone={settings.tertiary_phone}
        orgLogoUrl={settings.logo_url}
        orgTin={orgTin || settings.org_tin || undefined}
        settlementAccountsConfig={settlementConfig}
        contactVisibility={contactVisibility}
        onEmailInvoice={viewInvoice?.id && canManage ? handleEmailActiveInvoice : undefined}
        emailing={emailingInvoice}
        emailStatus={invoiceEmailStatus}
        onOpenReceipt={
          viewInvoice &&
          (viewInvoice.status === 'paid' || viewInvoice.status === 'waived')
            ? () => {
                const invId = viewInvoice.id;
                const regId = viewInvoice.registration_id ?? undefined;
                setViewInvoice(null);
                void openOfficialReceiptModal({
                  invoiceId: invId,
                  registrationId: regId,
                });
              }
            : undefined
        }
      />

      {/* OFFICIAL PAYMENT RECEIPT MODAL */}
      <OfficialReceiptModal
        open={receiptModalOpen}
        receipt={viewReceipt}
        loading={receiptModalLoading}
        error={receiptModalError}
        onClose={() => {
          setReceiptModalOpen(false);
          setReceiptEmailStatus(null);
        }}
        orgName={settings.org_name || 'TSL Sustainability Ltd'}
        orgAddress={settings.address}
        orgGhanaPostGps={settings.ghana_post_gps}
        orgEmail={settings.primary_email}
        orgPhone={settings.support_phone}
        orgSecondaryPhone={settings.secondary_phone}
        orgTertiaryPhone={settings.tertiary_phone}
        orgLogoUrl={settings.logo_url}
        orgTin={viewReceipt?.org_tin || orgTin || settings.org_tin || undefined}
        contactVisibility={contactVisibility}
        onEmailReceipt={viewReceipt && canManage ? handleEmailActiveReceipt : undefined}
        emailing={emailingReceipt}
        emailStatus={receiptEmailStatus}
      />
    </div>
  );
}

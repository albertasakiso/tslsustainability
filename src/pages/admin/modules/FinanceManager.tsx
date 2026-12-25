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
  ExternalLink,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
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
  Wallet,
  Webhook,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type {
  CreditNotePolicyTier,
  InvoiceStatus,
  Json,
  PaymentChallengePriority,
  PaymentChallengeStatus,
  PaymentChallengeType,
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
import { TSL_DEFAULT_LOGO_URL } from '../../../lib/mediaDefaults';
import { useCms } from '../../../context/CmsContext';
import { InvoiceModal, type InvoiceRecord } from '../../../components/shared/InvoiceModal';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  exportToCsv,
  formatCurrency,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';

type FinanceTab = 'invoices' | 'challenges' | 'credit-notes' | 'policies' | 'webhooks';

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
}

interface FinanceDashboardResponse extends Record<string, unknown> {
  ok?: boolean;
  summary?: Partial<DashboardSummary>;
  invoices?: InvoiceRow[];
  payments?: InstallmentRow[];
  credit_notes?: CreditNoteRow[];
  challenges?: ChallengeRow[];
  webhook_events?: WebhookEventRow[];
  tax_config?: unknown;
  org_tin?: string | null;
  refund_policy_config?: unknown;
  fx_usd_rate?: number | null;
}

const TAB_KEYS: readonly FinanceTab[] = [
  'invoices',
  'challenges',
  'credit-notes',
  'policies',
  'webhooks',
] as const;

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
  };
}

export function FinanceManager() {
  const { settings } = useCms();
  const { hasPermission, isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const fid = useId();
  const tabRefs = useRef<Partial<Record<FinanceTab, HTMLButtonElement | null>>>({});

  const canManage = isSuperAdmin || hasPermission('finance.manage');

  const rawTab = searchParams.get('tab');
  const activeTab: FinanceTab =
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
  const [payments, setPayments] = useState<InstallmentRow[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNoteRow[]>([]);
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEventRow[]>([]);
  const [eventsLookup, setEventsLookup] = useState<
    { id: string; title: string; start_date: string; end_date: string; location_name: string | null }[]
  >([]);

  // Policy & GRA Tax state
  const [orgTin, setOrgTin] = useState('');
  const [fxUsdRate, setFxUsdRate] = useState<number>(DEFAULT_FX_USD_RATE);
  const [taxConfig, setTaxConfig] = useState<TaxConfig>({ ...DEFAULT_TAX_CONFIG });
  const [refundPolicy, setRefundPolicy] = useState<RefundPolicyConfig>({
    ...DEFAULT_REFUND_POLICY_CONFIG,
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Filters: Tab 1 (Invoices)
  const [invSearch, setInvSearch] = useState('');
  const [invStatusFilter, setInvStatusFilter] = useState<'all' | InvoiceStatus>('all');

  // Filters: Tab 2 (Challenges)
  const [chalSearch, setChalSearch] = useState('');
  const [chalStatusFilter, setChalStatusFilter] = useState<'all' | 'active' | PaymentChallengeStatus>('all');
  const [chalTypeFilter, setChalTypeFilter] = useState<'all' | PaymentChallengeType>('all');
  const [chalPriorityFilter, setChalPriorityFilter] = useState<'all' | PaymentChallengePriority>('all');

  // Filters: Tab 3 (Credit Notes)
  const [cnSearch, setCnSearch] = useState('');
  const [cnTierFilter, setCnTierFilter] = useState<'all' | CreditNotePolicyTier>('all');

  // Filters: Tab 5 (Webhooks & Reports)
  const [whProviderFilter, setWhProviderFilter] = useState('all');
  const [whStatusFilter, setWhStatusFilter] = useState('all');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [inspectWebhook, setInspectWebhook] = useState<WebhookEventRow | null>(null);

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

  // Case Inspection & Resolution Drawer/Modal
  const [activeChallenge, setActiveChallenge] = useState<ChallengeRow | null>(null);
  const [caseStatusDraft, setCaseStatusDraft] = useState<PaymentChallengeStatus>('open');
  const [casePriorityDraft, setCasePriorityDraft] = useState<PaymentChallengePriority>('normal');
  const [caseResolutionNotes, setCaseResolutionNotes] = useState('');
  const [savingCase, setSavingCase] = useState(false);
  const [reconcileConfirmOpen, setReconcileConfirmOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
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
        setOrgTin(typeof d.org_tin === 'string' ? d.org_tin : '');
        setTaxConfig(parseTaxConfig(d.tax_config));
        setRefundPolicy(parseRefundPolicyConfig(d.refund_policy_config));
        setFxUsdRate(
          typeof d.fx_usd_rate === 'number' && Number.isFinite(d.fx_usd_rate) && d.fx_usd_rate > 0
            ? d.fx_usd_rate
            : DEFAULT_FX_USD_RATE
        );
        return;
      }

      // Direct RLS fallback when standalone Vite preview lacks serverless API middleware
      const [invRes, payRes, cnRes, chRes, whRes, setRes] = await Promise.all([
        supabase.from('invoices').select('*').order('created_at', { ascending: false }).limit(500),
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
          .select('org_tin, tax_config, refund_policy_config, fx_usd_rate')
          .limit(1)
          .maybeSingle(),
      ]);

      if (invRes.error && apiRes.error) {
        setLoadError(apiRes.error);
      }
      setInvoices((invRes.data ?? []) as InvoiceRow[]);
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
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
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
    };
  }, [invoices, creditNotes, challenges]);

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (invStatusFilter !== 'all' && inv.status !== invStatusFilter) return false;
      if (!q) return true;
      const evTitle = inv.event_title ?? (inv.event_id ? eventMap.get(inv.event_id)?.title ?? '' : '');
      return `${inv.invoice_number} ${inv.bill_to_name} ${inv.bill_to_email ?? ''} ${inv.bill_to_organization ?? ''} ${inv.payment_reference ?? ''} ${inv.registration_code ?? ''} ${evTitle}`
        .toLowerCase()
        .includes(q);
    });
  }, [invoices, invSearch, invStatusFilter, eventMap]);

  // Filtered Payment Challenges
  const filteredChallenges = useMemo(() => {
    const q = chalSearch.trim().toLowerCase();
    return challenges.filter((c) => {
      if (chalStatusFilter === 'active') {
        if (PAYMENT_CHALLENGE_STATUS_META[c.status]?.isTerminal) return false;
      } else if (chalStatusFilter !== 'all' && c.status !== chalStatusFilter) {
        return false;
      }
      if (chalTypeFilter !== 'all' && c.challenge_type !== chalTypeFilter) return false;
      if (chalPriorityFilter !== 'all' && c.priority !== chalPriorityFilter) return false;
      if (!q) return true;
      return `${c.case_number} ${c.reporter_name} ${c.reporter_email} ${c.reporter_phone ?? ''} ${c.registration_code ?? ''} ${c.transaction_reference ?? ''} ${c.description}`
        .toLowerCase()
        .includes(q);
    });
  }, [challenges, chalSearch, chalStatusFilter, chalTypeFilter, chalPriorityFilter]);

  // Filtered Credit Notes
  const filteredCreditNotes = useMemo(() => {
    const q = cnSearch.trim().toLowerCase();
    return creditNotes.filter((cn) => {
      if (cnTierFilter !== 'all' && cn.policy_tier !== cnTierFilter) return false;
      if (!q) return true;
      const inv = invoiceMap.get(cn.invoice_id);
      return `${cn.credit_note_number} ${cn.invoice_number ?? inv?.invoice_number ?? ''} ${cn.bill_to_name ?? inv?.bill_to_name ?? ''} ${cn.bill_to_organization ?? inv?.bill_to_organization ?? ''} ${cn.reason} ${cn.gateway_refund_ref ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [creditNotes, cnSearch, cnTierFilter, invoiceMap]);

  // Filtered Webhooks
  const filteredWebhooks = useMemo(() => {
    return webhooks.filter((w) => {
      if (whProviderFilter !== 'all' && w.provider.toLowerCase() !== whProviderFilter) return false;
      if (whStatusFilter !== 'all' && w.status !== whStatusFilter) return false;
      return true;
    });
  }, [webhooks, whProviderFilter, whStatusFilter]);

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

  // Open Challenge Inspection Drawer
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
      const res = await callAdminApi('/api/finance', {
        action: 'update_finance_policy',
        org_tin: orgTin.trim() || null,
        tax_config: taxConfig,
        refund_policy_config: refundPolicy,
        fx_usd_rate: Number(fxUsdRate),
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to save finance and tax policy.');
        return;
      }

      notify('success', 'Saved Refund, Payment Dispute, Ghana GRA Tax, and FX configuration live.');
      await loadDashboard();
    } finally {
      setSavingPolicy(false);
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
            title="Corporate Invoices & Partial Installments Ledger"
            description="Inspect issued proforma and tax invoices, print official A4 documents, allocate partial payments, and issue credit notes."
            padding="none"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <label htmlFor={`${fid}-inv-search`} className="sr-only">
                    Search invoices
                  </label>
                  <input
                    id={`${fid}-inv-search`}
                    type="search"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    placeholder="Invoice #, client, org, ref…"
                    className="min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <label htmlFor={`${fid}-inv-status`} className="sr-only">
                  Filter invoice status
                </label>
                <select
                  id={`${fid}-inv-status`}
                  value={invStatusFilter}
                  onChange={(e) => setInvStatusFilter(e.target.value as 'all' | InvoiceStatus)}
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
            }
          >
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
                    {filteredInvoices.map((inv) => {
                      const total = Number(inv.total_amount ?? 0);
                      const paid = Number(inv.amount_paid ?? 0);
                      const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
                      const statusMeta = INVOICE_STATUS_META[inv.status] ?? {
                        label: inv.status,
                        tone: 'slate' as AdminTone,
                      };
                      const instList = installmentsByInvoice.get(inv.id) ?? [];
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
                            <AdminStatusPill label={statusMeta.label} tone={statusMeta.tone} dot />
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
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
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <label htmlFor={`${fid}-ch-search`} className="sr-only">
                    Search payment challenges
                  </label>
                  <input
                    id={`${fid}-ch-search`}
                    type="search"
                    value={chalSearch}
                    onChange={(e) => setChalSearch(e.target.value)}
                    placeholder="PC-TSL-…, reporter, ref…"
                    className="min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <select
                  aria-label="Filter challenge status"
                  value={chalStatusFilter}
                  onChange={(e) =>
                    setChalStatusFilter(
                      e.target.value as 'all' | 'active' | PaymentChallengeStatus
                    )
                  }
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active / Unresolved Only</option>
                  {PAYMENT_CHALLENGE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {PAYMENT_CHALLENGE_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter challenge type"
                  value={chalTypeFilter}
                  onChange={(e) =>
                    setChalTypeFilter(e.target.value as 'all' | PaymentChallengeType)
                  }
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Challenge Types</option>
                  {PAYMENT_CHALLENGE_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {PAYMENT_CHALLENGE_TYPE_LABELS[ct].shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter challenge priority"
                  value={chalPriorityFilter}
                  onChange={(e) =>
                    setChalPriorityFilter(e.target.value as 'all' | PaymentChallengePriority)
                  }
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                </select>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setLogChallengeOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Log Staff Challenge
                  </button>
                )}
              </div>
            }
          >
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
                      <th scope="col" className="px-4 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {filteredChallenges.map((c) => {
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
                              Inspect &amp; Resolve
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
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
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search credit notes"
                    value={cnSearch}
                    onChange={(e) => setCnSearch(e.target.value)}
                    placeholder="CN-TSL-…, invoice, reason…"
                    className="min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <select
                  aria-label="Filter credit note policy tier"
                  value={cnTierFilter}
                  onChange={(e) =>
                    setCnTierFilter(e.target.value as 'all' | CreditNotePolicyTier)
                  }
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Policy Tiers</option>
                  {CREDIT_NOTE_POLICY_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {CREDIT_NOTE_POLICY_TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openCreditNoteModal({})}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Issue Credit Note
                  </button>
                )}
              </div>
            }
          >
            {filteredCreditNotes.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<RotateCcw className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No credit notes issued yet"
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
                    {filteredCreditNotes.map((cn) => {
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
          </AdminSectionCard>
        </div>
      )}

      {/* =====================================================================
          TAB 4: REFUND, DISPUTE & GHANA GRA TAX POLICIES
         ===================================================================== */}
      {activeTab === 'policies' && (
        <form
          role="tabpanel"
          aria-labelledby={`${fid}-tab-policies`}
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
                  <label className="inline-flex items-center gap-2.5 min-h-[40px] text-sm font-semibold text-slate-900 cursor-pointer">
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
                  <label className="inline-flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-slate-700 cursor-pointer">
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
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter webhook provider"
                  value={whProviderFilter}
                  onChange={(e) => setWhProviderFilter(e.target.value)}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Gateways</option>
                  <option value="paystack">Paystack</option>
                  <option value="stripe">Stripe</option>
                  <option value="flutterwave">Flutterwave</option>
                  <option value="hubtel">Hubtel</option>
                </select>
                <select
                  aria-label="Filter webhook processing status"
                  value={whStatusFilter}
                  onChange={(e) => setWhStatusFilter(e.target.value)}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">All Statuses</option>
                  <option value="processed">Processed</option>
                  <option value="received">Received</option>
                  <option value="ignored">Ignored</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            }
          >
            {filteredWebhooks.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<Webhook className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No webhook events recorded yet"
                description="Live Paystack, Stripe, Flutterwave, and Hubtel callbacks appear here automatically with HMAC verification status."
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
                    {filteredWebhooks.map((w) => (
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
                            onClick={() => setInspectWebhook(w)}
                            className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
              <label className="inline-flex items-center gap-2.5 min-h-[40px] text-xs font-bold text-amber-950 cursor-pointer">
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
          DIALOG 4: CASE INSPECTION & RESOLUTION DRAWER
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
          DIALOG 5: WEBHOOK JSON PAYLOAD INSPECTOR
         ===================================================================== */}
      <AdminDialog
        open={Boolean(inspectWebhook)}
        onClose={() => setInspectWebhook(null)}
        title={`Webhook Payload — ${inspectWebhook?.provider.toUpperCase() ?? ''} (${inspectWebhook?.event_type ?? ''})`}
        description={
          inspectWebhook ? formatDate(inspectWebhook.created_at, true) : undefined
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setInspectWebhook(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
          >
            Close
          </button>
        }
      >
        {inspectWebhook && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <AdminStatusPill
                label={inspectWebhook.signature_valid ? 'Valid Signature' : 'Invalid Signature'}
                tone={inspectWebhook.signature_valid ? 'emerald' : 'rose'}
              />
              <AdminStatusPill label={`Status: ${inspectWebhook.status}`} tone="sky" />
              {inspectWebhook.reference && (
                <span className="font-mono text-slate-700">Ref: {inspectWebhook.reference}</span>
              )}
            </div>
            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-100 text-xs font-mono overflow-x-auto max-h-[55dvh]">
              {JSON.stringify((inspectWebhook.payload ?? {}) as Json, null, 2)}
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

      {/* OFFICIAL A4 INVOICE MODAL */}
      <InvoiceModal
        open={Boolean(viewInvoice)}
        invoice={viewInvoice}
        onClose={() => {
          setViewInvoice(null);
          setInvoiceEmailStatus(null);
        }}
        orgName={settings.org_name || 'TSL Sustainability Ltd'}
        orgTin={orgTin || undefined}
        onEmailInvoice={viewInvoice?.id && canManage ? handleEmailActiveInvoice : undefined}
        emailing={emailingInvoice}
        emailStatus={invoiceEmailStatus}
      />
    </div>
  );
}

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  FileDown,
  FileText,
  Landmark,
  Mail,
  Printer,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useOptionalCms } from '../../context/CmsContext';
import { safeCmsHref } from '../../lib/cmsSafety';
import type { PaymentTerms, PoApprovalStatus } from '../../lib/database.types';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  CREDIT_NOTE_POLICY_TIER_LABELS,
  CREDIT_NOTE_STATUS_META,
  parseRefundPolicyConfig,
  type CreditNotePolicyTier,
  type CreditNoteStatus,
  type GhanaTaxBreakdown,
} from '../../lib/financePolicy';
import {
  normalizeSettlementAccountsConfig,
  resolveSettlementAccountForCurrency,
  type InvoiceStampsConfig,
  type SettlementAccountsConfig,
} from '../../lib/documentBranding';
import { formatCurrency, formatDate } from '../../lib/format';
import {
  DEFAULT_CONTACT_DISPLAY_CONFIG,
  normalizeGhanaPostGps,
  type ContactDisplayConfig,
} from '../../lib/ghanaPostGps';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import { Button } from '../ui';

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'void'
  | 'waived';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unit_price: number;
  total?: number;
  note?: string | null;
}

export interface InvoiceBankDetails {
  bank_name?: string;
  account_name?: string;
  account_number?: string;
  branch?: string;
  swift_code?: string;
  mobile_money?: string;
  instructions?: string;
  [key: string]: unknown;
}

export interface InvoicePaymentEntry {
  id?: string;
  amount: number;
  currency?: string;
  payment_method?: string | null;
  reference?: string | null;
  received_at?: string | null;
  notes?: string | null;
}

export interface InvoiceCreditNoteEntry {
  id?: string;
  credit_note_number: string;
  amount: number;
  currency?: string;
  reason?: string | null;
  policy_tier?: CreditNotePolicyTier | string | null;
  refund_method?: string | null;
  status?: CreditNoteStatus | string | null;
  issued_at?: string | null;
  refunded_at?: string | null;
}

export interface InvoiceRecord {
  id?: string;
  invoice_number: string;
  registration_id?: string | null;
  registration_code?: string | null;
  event_id?: string | null;
  event_title?: string | null;
  event_dates?: string | null;
  event_location?: string | null;
  bill_to_name: string;
  bill_to_email: string;
  bill_to_phone?: string | null;
  bill_to_organization?: string | null;
  bill_to_address?: string | null;
  bill_to_tin?: string | null;
  currency: string;
  line_items: InvoiceLineItem[];
  subtotal: number;
  discount_total: number;
  tax_rate?: number;
  tax_amount?: number;
  tax_breakdown?: Partial<GhanaTaxBreakdown> | Record<string, unknown> | null;
  total_amount: number;
  amount_paid?: number;
  status: InvoiceStatus | string;
  payment_method?: string | null;
  payment_reference?: string | null;
  due_date?: string | null;
  issued_at?: string | null;
  paid_at?: string | null;
  notes?: string | null;
  bank_details?: InvoiceBankDetails | null;
  payments?: InvoicePaymentEntry[] | null;
  credit_notes?: InvoiceCreditNoteEntry[] | null;
  org_tin?: string | null;
  refund_policy_summary?: string | null;
  po_number?: string | null;
  po_document_url?: string | null;
  payment_terms?: PaymentTerms | string | null;
  po_approval_status?: PoApprovalStatus | string | null;
  po_review_notes?: string | null;
}

export interface InvoiceDocumentProps {
  invoice: InvoiceRecord;
  orgName?: string;
  orgAddress?: string | null;
  orgGhanaPostGps?: string | null;
  orgEmail?: string | null;
  orgPhone?: string | null;
  orgSecondaryPhone?: string | null;
  orgTertiaryPhone?: string | null;
  orgLogoUrl?: string | null;
  orgTin?: string | null;
  refundPolicySummary?: string | null;
  settlementAccountsConfig?: SettlementAccountsConfig | unknown;
  contactVisibility?: ContactDisplayConfig;
  sheetId?: string;
}

export interface InvoiceModalProps {
  open: boolean;
  invoice: InvoiceRecord | null;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  orgName?: string;
  orgAddress?: string | null;
  orgGhanaPostGps?: string | null;
  orgEmail?: string | null;
  orgPhone?: string | null;
  orgSecondaryPhone?: string | null;
  orgTertiaryPhone?: string | null;
  orgLogoUrl?: string | null;
  orgTin?: string | null;
  refundPolicySummary?: string | null;
  settlementAccountsConfig?: SettlementAccountsConfig | unknown;
  contactVisibility?: ContactDisplayConfig;
  /** Optional admin callback to dispatch the official invoice email to the billing contact. */
  onEmailInvoice?: () => void | Promise<void>;
  emailing?: boolean;
  emailStatus?: string | null;
  /** Optional callback to open the Official Payment Receipt modal when paid or waived. */
  onOpenReceipt?: () => void;
  /** Optional authenticated alumni OTP session token for server-generated PDF download. */
  alumniToken?: string | null;
}

function getStatusPresentation(
  statusRaw: string,
  stamps: InvoiceStampsConfig,
  poApprovalStatus?: string | null
): {
  docTitle: string;
  sealLabel: string;
  sealClasses: string;
  bannerTone: string;
} {
  const s = (statusRaw || 'issued').trim().toLowerCase();
  const isApprovedPo = (poApprovalStatus || '').trim().toLowerCase() === 'approved';
  switch (s) {
    case 'paid':
      return {
        docTitle: 'Official Receipt & Invoice',
        sealLabel: stamps.paid_label || 'PAID',
        sealClasses: 'border-emerald-700 bg-emerald-50 text-emerald-900',
        bannerTone: 'bg-emerald-50 text-emerald-900 border-emerald-200',
      };
    case 'waived':
      return {
        docTitle: 'Complimentary Confirmation',
        sealLabel: 'FEE WAIVED',
        sealClasses: 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]',
        bannerTone: 'bg-[#EFFDFC] text-[#024526] border-[#0C6460]/30',
      };
    case 'partially_paid':
      return {
        docTitle: 'Tax / Interim Invoice',
        sealLabel: isApprovedPo ? stamps.approved_po_label || 'APPROVED CORPORATE PO' : 'PARTIALLY PAID',
        sealClasses: 'border-amber-700 bg-amber-50 text-amber-900',
        bannerTone: 'bg-amber-50 text-amber-900 border-amber-200',
      };
    case 'overdue':
      return {
        docTitle: 'Payment Due Invoice',
        sealLabel: 'OVERDUE',
        sealClasses: 'border-rose-700 bg-rose-50 text-rose-900',
        bannerTone: 'bg-rose-50 text-rose-900 border-rose-200',
      };
    case 'void':
      return {
        docTitle: 'Voided Invoice',
        sealLabel: 'VOID',
        sealClasses: 'border-slate-500 bg-slate-100 text-slate-700',
        bannerTone: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    case 'draft':
      return {
        docTitle: 'Draft Proforma Invoice',
        sealLabel: 'DRAFT',
        sealClasses: 'border-slate-500 bg-slate-100 text-slate-700',
        bannerTone: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    default:
      if (isApprovedPo) {
        return {
          docTitle: 'Corporate PO Invoice',
          sealLabel: stamps.approved_po_label || 'APPROVED CORPORATE PO',
          sealClasses: 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]',
          bannerTone: 'bg-[#EFFDFC] text-[#024526] border-[#0C6460]/30',
        };
      }
      return {
        docTitle: 'Proforma Invoice',
        sealLabel: stamps.proforma_label || 'PROFORMA INVOICE',
        sealClasses: 'border-[#B45309] bg-amber-50 text-[#92400E]',
        bannerTone: 'bg-amber-50 text-amber-950 border-amber-200',
      };
  }
}

function formatPaymentTermsLabel(terms: string | null | undefined): string {
  const clean = (terms || 'immediate').trim().toLowerCase();
  if (clean === 'net_15') return 'Net-15 Corporate PO';
  if (clean === 'net_30') return 'Net-30 Corporate PO';
  return 'Immediate Settlement';
}

function getPoStatusBadge(status: string | null | undefined): {
  label: string;
  classes: string;
} | null {
  const clean = (status || '').trim().toLowerCase();
  if (clean === 'pending_review') {
    return {
      label: 'PO Pending Review',
      classes: 'border-amber-300 bg-amber-50 text-amber-900',
    };
  }
  if (clean === 'approved') {
    return {
      label: 'PO Approved',
      classes: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    };
  }
  if (clean === 'rejected') {
    return {
      label: 'PO Rejected',
      classes: 'border-rose-300 bg-rose-50 text-rose-900',
    };
  }
  return null;
}

function formatPaymentMethod(method: string | null | undefined): string {
  if (!method) return 'Bank Transfer / Corporate EFT';
  const clean = method.trim().toLowerCase();
  if (clean === 'paystack') return 'Paystack Ghana (MoMo / Card)';
  if (clean === 'bank_transfer') return 'Corporate Bank Transfer / EFT';
  if (clean === 'hubtel') return 'Hubtel Online Checkout';
  if (clean === 'flutterwave') return 'Flutterwave Checkout';
  if (clean === 'stripe') return 'Stripe International Card';
  if (clean === 'waived' || clean === 'free') return 'Complimentary / Waived';
  return method.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Prints an institutional A4 portrait document (`InvoiceDocument` or `OfficialReceiptDocument`)
 * inside a clean isolated hidden `<iframe>` with all active stylesheets cloned, preserving
 * `<header>`, `<footer>`, SVG/PNG images, and exact backgrounds without top-layer `<dialog>`
 * collision or blank print sheets.
 */
export function triggerDocumentA4Print(
  sheetId: string,
  docTitle = 'TSL Official Document'
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const target = document.getElementById(sheetId);
  if (!target) return;

  const iframeId = 'tsl-dynamic-document-print-iframe';
  document.getElementById(iframeId)?.remove();

  const iframe = document.createElement('iframe');
  iframe.id = iframeId;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = docTitle;
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '210mm';
  iframe.style.height = '297mm';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-1';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    return;
  }

  // Collect all active stylesheets so Tailwind & custom tokens render identically inside iframe
  const headStyles: string[] = [];
  for (const node of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
    if (node.id === 'tsl-dynamic-invoice-print-style') continue;
    headStyles.push(node.outerHTML);
  }

  const clone = target.cloneNode(true) as HTMLElement;
  clone.id = `${sheetId}-print-clone`;
  clone.setAttribute('data-printable-document', 'true');

  const safeTitle = docTitle.replace(/[<>&"]/g, '');

  iframeDoc.open();
  iframeDoc.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  ${headStyles.join('\n  ')}
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #0f172a !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      width: 100% !important;
      min-height: auto !important;
    }
    [data-printable-document="true"] {
      width: 100% !important;
      max-width: none !important;
      margin: 0 !important;
      border: 1px solid #cbd5e1 !important;
      box-shadow: none !important;
      background: #ffffff !important;
    }
    [data-printable-document="true"] header,
    [data-printable-document="true"] footer {
      display: flex !important;
    }
    [data-printable-document="true"] .no-print,
    [data-printable-document="true"] [data-no-print="true"] {
      display: none !important;
    }
    img, svg {
      max-width: 100%;
      break-inside: avoid;
    }
  </style>
</head>
<body></body>
</html>`);
  iframeDoc.close();

  iframeDoc.body.appendChild(iframeDoc.importNode(clone, true));

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframeWin.removeEventListener('afterprint', cleanup);
    window.removeEventListener('afterprint', cleanup);
    iframe.remove();
  };

  iframeWin.addEventListener('afterprint', cleanup);
  window.addEventListener('afterprint', cleanup);

  const imgs = Array.from(iframeDoc.querySelectorAll('img'));
  const waitForImages = Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) {
        return typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    })
  );

  void Promise.race([
    waitForImages,
    new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
  ]).then(() => {
    if (cleaned) return;
    window.requestAnimationFrame(() => {
      if (cleaned) return;
      try {
        iframeWin.focus();
        iframeWin.print();
      } catch {
        window.print();
      }
      window.setTimeout(cleanup, 60_000);
    });
  });
}

/**
 * Prints the target A4 invoice sheet cleanly inside an isolated hidden print iframe.
 */
export function triggerInvoicePrint(sheetId: string): void {
  triggerDocumentA4Print(sheetId, 'TSL Sustainability Official Invoice');
}

export function InvoiceDocument({
  invoice,
  orgName = 'TSL Sustainability Ltd',
  orgAddress,
  orgGhanaPostGps,
  orgEmail,
  orgPhone,
  orgSecondaryPhone,
  orgTertiaryPhone,
  orgLogoUrl,
  orgTin,
  refundPolicySummary,
  settlementAccountsConfig,
  contactVisibility: contactVisibilityProp,
  sheetId,
}: InvoiceDocumentProps) {
  const cms = useOptionalCms();
  const captionId = useId();
  const [qrUrl, setQrUrl] = useState<string>('');

  const visibility =
    contactVisibilityProp ?? cms?.contactVisibility ?? DEFAULT_CONTACT_DISPLAY_CONFIG;

  const resolvedOrgTin =
    (orgTin ?? invoice.org_tin ?? cms?.settings.org_tin ?? '')?.trim() || null;

  const resolvedRefundPolicy = useMemo(() => {
    const explicit = (refundPolicySummary ?? invoice.refund_policy_summary ?? '')?.trim();
    if (explicit) return explicit;
    return parseRefundPolicyConfig(cms?.settings.refund_policy_config).policy_summary;
  }, [refundPolicySummary, invoice.refund_policy_summary, cms?.settings.refund_policy_config]);

  const parsedTaxBreakdown = useMemo<GhanaTaxBreakdown | null>(() => {
    const raw = invoice.tax_breakdown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rec = raw as Record<string, unknown>;
    const enabled = Boolean(rec.enabled);
    const totalTax = Number(rec.total_tax ?? 0);
    const vatAmt = Number(rec.vat_amount ?? 0);
    const nhilAmt = Number(rec.nhil_amount ?? 0);
    const getfundAmt = Number(rec.getfund_amount ?? 0);
    const covidAmt = Number(rec.covid_levy_amount ?? 0);
    if (!enabled && totalTax <= 0 && vatAmt <= 0 && nhilAmt <= 0 && getfundAmt <= 0 && covidAmt <= 0) {
      return null;
    }
    return {
      enabled: true,
      tax_inclusive: Boolean(rec.tax_inclusive),
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim()
          : 'Ghana GRA VAT & Statutory Levies',
      base_amount: Number(rec.base_amount ?? 0),
      nhil_rate: Number(rec.nhil_rate ?? 2.5),
      nhil_amount: nhilAmt,
      getfund_rate: Number(rec.getfund_rate ?? 2.5),
      getfund_amount: getfundAmt,
      covid_levy_rate: Number(rec.covid_levy_rate ?? 1),
      covid_levy_amount: covidAmt,
      levies_total: Number(rec.levies_total ?? nhilAmt + getfundAmt + covidAmt),
      vat_taxable_base: Number(rec.vat_taxable_base ?? 0),
      vat_rate: Number(rec.vat_rate ?? 15),
      vat_amount: vatAmt,
      total_tax: totalTax > 0 ? totalTax : nhilAmt + getfundAmt + covidAmt + vatAmt,
      effective_tax_rate: Number(rec.effective_tax_rate ?? 0),
      gross_total: Number(rec.gross_total ?? invoice.total_amount ?? 0),
    };
  }, [invoice.tax_breakdown, invoice.total_amount]);

  const paymentHistory = useMemo<InvoicePaymentEntry[]>(
    () => (Array.isArray(invoice.payments) ? invoice.payments : []),
    [invoice.payments]
  );

  const creditNotes = useMemo<InvoiceCreditNoteEntry[]>(
    () =>
      Array.isArray(invoice.credit_notes)
        ? invoice.credit_notes.filter((cn) => (cn.status || '').toLowerCase() !== 'void')
        : [],
    [invoice.credit_notes]
  );

  const totalCredited = useMemo(
    () =>
      Math.round(
        creditNotes.reduce((acc, cn) => acc + Math.max(0, Number(cn.amount || 0)), 0) * 100
      ) / 100,
    [creditNotes]
  );

  const resolvedAddress = visibility.show_address
    ? (
        orgAddress ??
        cms?.settings.address ??
        'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'
      )?.trim() || ''
    : '';
  const resolvedGhanaPostGps = visibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(orgGhanaPostGps ?? cms?.settings.ghana_post_gps)
    : '';
  const resolvedEmail = visibility.show_email
    ? (orgEmail ?? cms?.settings.primary_email ?? 'info@tslsustainability.com')?.trim() || ''
    : '';
  const resolvedPhones = Array.from(
    new Set(
      [
        visibility.show_support_phone
          ? (orgPhone ?? cms?.settings.support_phone ?? '+233 244 641 447')?.trim()
          : '',
        visibility.show_secondary_phone
          ? (orgSecondaryPhone ?? cms?.settings.secondary_phone)?.trim()
          : '',
        visibility.show_tertiary_phone
          ? (orgTertiaryPhone ?? cms?.settings.tertiary_phone)?.trim()
          : '',
      ].filter((p): p is string => Boolean(p))
    )
  );

  const settlementConfig = useMemo(
    () =>
      normalizeSettlementAccountsConfig(
        settlementAccountsConfig ?? cms?.settings.settlement_accounts_config
      ),
    [settlementAccountsConfig, cms?.settings.settlement_accounts_config]
  );

  const currency = invoice.currency || 'GHS';
  const matchedSettlementAccount = useMemo(
    () => resolveSettlementAccountForCurrency(settlementConfig, currency),
    [settlementConfig, currency]
  );

  const statusMeta = getStatusPresentation(
    invoice.status,
    settlementConfig.stamps,
    invoice.po_approval_status
  );
  const normalizedItems = useMemo<InvoiceLineItem[]>(() => {
    if (Array.isArray(invoice.line_items) && invoice.line_items.length > 0) {
      return invoice.line_items.map((item) => {
        const qty = Math.max(1, Number(item.quantity || 1));
        const unit = Number(item.unit_price || 0);
        const total =
          item.total !== undefined && item.total !== null ? Number(item.total) : qty * unit;
        return {
          description: item.description || invoice.event_title || 'TSL Academy Executive Programme',
          quantity: qty,
          unit_price: unit,
          total,
          note: item.note ?? null,
        };
      });
    }
    return [
      {
        description: invoice.event_title || 'TSL Sustainability / TSL Academy Programme Fee',
        quantity: 1,
        unit_price: Number(invoice.subtotal || invoice.total_amount || 0),
        total: Number(invoice.subtotal || invoice.total_amount || 0),
      },
    ];
  }, [invoice.line_items, invoice.event_title, invoice.subtotal, invoice.total_amount]);

  const subtotal = Number(invoice.subtotal ?? 0);
  const discountTotal = Math.max(0, Number(invoice.discount_total ?? 0));
  const taxRate = Number(invoice.tax_rate ?? 0);
  const taxAmount = Math.max(0, Number(invoice.tax_amount ?? 0));
  const totalAmount = Math.max(0, Number(invoice.total_amount ?? 0));
  const amountPaid =
    invoice.amount_paid !== undefined && invoice.amount_paid !== null
      ? Math.max(0, Number(invoice.amount_paid))
      : invoice.status?.toLowerCase() === 'paid'
        ? totalAmount
        : 0;
  const balanceDue = Math.max(
    0,
    Math.round((totalAmount - amountPaid - totalCredited) * 100) / 100
  );

  const bank = invoice.bank_details ?? {};
  const resolvedBankName = String(bank.bank_name || matchedSettlementAccount.bank_name || '').trim();
  const resolvedAccountName = String(
    bank.account_name || matchedSettlementAccount.account_name || ''
  ).trim();
  const resolvedAccountNumber = String(
    bank.account_number || matchedSettlementAccount.account_number || ''
  ).trim();
  const resolvedBranch = String(bank.branch || matchedSettlementAccount.branch || '').trim();
  const resolvedSwift = String(bank.swift_code || matchedSettlementAccount.swift_code || '').trim();
  const resolvedMomoLine = useMemo(() => {
    if (bank.mobile_money && String(bank.mobile_money).trim()) {
      return String(bank.mobile_money).trim();
    }
    const parts = [
      matchedSettlementAccount.momo_network,
      matchedSettlementAccount.momo_number,
    ].filter((s) => Boolean(s && s.trim()));
    return parts.join(' · ');
  }, [bank.mobile_money, matchedSettlementAccount.momo_network, matchedSettlementAccount.momo_number]);
  const resolvedMomoMerchantId = matchedSettlementAccount.momo_merchant_id?.trim() || '';
  const hasBankFields = Boolean(
    resolvedBankName ||
      resolvedAccountName ||
      resolvedAccountNumber ||
      resolvedBranch ||
      resolvedSwift ||
      resolvedMomoLine ||
      resolvedMomoMerchantId
  );

  const activeInvoiceTermsText = useMemo(() => {
    const s = (invoice.status || 'issued').trim().toLowerCase();
    const isPoInvoice =
      (invoice.po_approval_status || '').trim().toLowerCase() === 'approved' ||
      Boolean(invoice.po_number?.trim()) ||
      Boolean(invoice.payment_terms && invoice.payment_terms !== 'immediate');
    if (isPoInvoice && s !== 'paid') {
      return settlementConfig.stamps.footer_terms_po;
    }
    if (s === 'paid' || s === 'partially_paid' || Boolean(parsedTaxBreakdown)) {
      return settlementConfig.stamps.footer_terms_tax;
    }
    return settlementConfig.stamps.footer_terms_proforma;
  }, [
    invoice.status,
    invoice.po_approval_status,
    invoice.po_number,
    invoice.payment_terms,
    parsedTaxBreakdown,
    settlementConfig.stamps,
  ]);

  useEffect(() => {
    let cancelled = false;
    const payload = [
      'TSL-INVOICE',
      invoice.invoice_number,
      invoice.registration_code || 'DIRECT',
      (invoice.status || 'issued').toUpperCase(),
      `${currency} ${totalAmount.toFixed(2)}`,
    ].join('|');

    QRCode.toDataURL(payload, {
      width: 180,
      margin: 1,
      color: { dark: '#024526', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [invoice.invoice_number, invoice.registration_code, invoice.status, currency, totalAmount]);

  const issuedDate = invoice.issued_at
    ? formatDate(invoice.issued_at)
    : formatDate(new Date().toISOString());
  const dueDate = invoice.due_date ? formatDate(invoice.due_date) : null;
  const paidDate = invoice.paid_at ? formatDate(invoice.paid_at) : null;
  const poStatusBadge = getPoStatusBadge(invoice.po_approval_status);
  const safePoDocumentUrl = safeCmsHref(invoice.po_document_url, null);
  const hasPoInfo = Boolean(
    invoice.po_number?.trim() ||
      (invoice.payment_terms && invoice.payment_terms !== 'immediate') ||
      poStatusBadge ||
      safePoDocumentUrl
  );

  return (
    <article
      id={sheetId}
      data-tsl-invoice-sheet="true"
      data-printable-document="true"
      className="mx-auto w-full max-w-[210mm] rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xs"
    >
      {/* Top Institutional Accent Rule */}
      <div className="h-2 w-full rounded-t-xl bg-gradient-to-r from-[#024526] via-[#0C6460] to-[#B45309]" />

      <div className="p-6 sm:p-8">
        {/* Letterhead & Document Title */}
        <header className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-6 sm:flex-row sm:items-start">
          <div className="flex items-start gap-4">
            <img
              src={orgLogoUrl || TSL_DEFAULT_LOGO_URL}
              alt={`${orgName} official logo`}
              width={56}
              height={56}
              decoding="async"
              className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1"
            />
            <div className="min-w-0">
              <p translate="no" className="text-lg font-extrabold tracking-tight text-[#024526]">
                {orgName}
              </p>
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                TSL Academy · ISSB Training &amp; ESG Advisory
              </p>
              {resolvedAddress ? (
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-600">
                  {resolvedAddress}
                </p>
              ) : null}
              {resolvedGhanaPostGps ? (
                <p className="mt-1 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">GhanaPostGPS:</span>{' '}
                  <code
                    translate="no"
                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#024526] tabular-nums"
                  >
                    {resolvedGhanaPostGps}
                  </code>
                </p>
              ) : null}
              {resolvedEmail || resolvedPhones.length > 0 ? (
                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                  {[resolvedEmail, ...resolvedPhones].filter(Boolean).join(' · ')}
                </p>
              ) : null}
              {resolvedOrgTin ? (
                <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-600">
                  GRA TIN: {resolvedOrgTin}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end sm:text-right">
            <p className="text-xs font-bold tracking-[0.16em] text-[#0C6460] uppercase">
              {statusMeta.docTitle}
            </p>
            <p
              translate="no"
              className="font-mono text-lg font-extrabold tracking-tight text-slate-900 tabular-nums"
            >
              {invoice.invoice_number}
            </p>
            {settlementConfig.stamps.show_status_stamp ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border-2 px-3 py-1 text-[11px] font-extrabold tracking-[0.12em] uppercase ${statusMeta.sealClasses}`}
              >
                {invoice.status?.toLowerCase() === 'paid' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Receipt className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
                {statusMeta.sealLabel}
              </span>
            ) : null}
          </div>
        </header>

        {/* Bill-To & Metadata Block */}
        <div className="mt-6 grid gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12 sm:p-5">
          <div className="min-w-0 sm:col-span-6">
            <p className="text-[11px] font-bold tracking-[0.14em] text-slate-500 uppercase">
              Billed To
            </p>
            <p className="mt-1.5 text-sm font-bold text-slate-900">{invoice.bill_to_name}</p>
            {invoice.bill_to_organization ? (
              <p className="mt-0.5 text-xs font-semibold text-slate-800">
                {invoice.bill_to_organization}
              </p>
            ) : null}
            <p className="mt-1 text-xs break-all text-slate-600">{invoice.bill_to_email}</p>
            {invoice.bill_to_phone ? (
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">{invoice.bill_to_phone}</p>
            ) : null}
            {invoice.bill_to_address ? (
              <p className="mt-1 text-xs text-slate-600">{invoice.bill_to_address}</p>
            ) : null}
            {invoice.bill_to_tin ? (
              <p className="mt-1 font-mono text-[11px] text-slate-600">
                Client TIN: {invoice.bill_to_tin}
              </p>
            ) : null}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:col-span-6">
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">Issue Date</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">{issuedDate}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                {paidDate ? 'Date Settled' : 'Payment Due'}
              </dt>
              <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {paidDate || dueDate || 'Prior to Event Date'}
              </dd>
            </div>
            {invoice.registration_code ? (
              <div>
                <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                  Registration Ref
                </dt>
                <dd className="mt-0.5 font-mono font-bold text-[#024526]">
                  {invoice.registration_code}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                Settlement Method
              </dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {formatPaymentMethod(invoice.payment_method)}
              </dd>
            </div>
            {invoice.payment_reference ? (
              <div className="col-span-2">
                <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                  Payment Transaction Ref
                </dt>
                <dd className="mt-0.5 font-mono text-xs font-semibold break-all text-slate-800">
                  {invoice.payment_reference}
                </dd>
              </div>
            ) : null}
            {hasPoInfo ? (
              <div className="col-span-2 rounded-lg border border-[#0C6460]/20 bg-white px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[11px] font-bold tracking-wider text-[#024526] uppercase">
                    Corporate Purchase Order &amp; Terms
                  </dt>
                  {poStatusBadge ? (
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${poStatusBadge.classes}`}
                    >
                      {poStatusBadge.label}
                    </span>
                  ) : null}
                </div>
                <dd className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-800">
                  {invoice.po_number?.trim() ? (
                    <span>
                      PO #: <strong className="font-mono text-[#024526]">{invoice.po_number.trim()}</strong>
                    </span>
                  ) : null}
                  <span>
                    Terms: <strong>{formatPaymentTermsLabel(invoice.payment_terms)}</strong>
                  </span>
                  {safePoDocumentUrl ? (
                    <a
                      href={safePoDocumentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print inline-flex items-center gap-1 font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                    >
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>View PO PDF</span>
                    </a>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {invoice.event_title ? (
              <div className="col-span-2 border-t border-slate-200 pt-2">
                <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                  Programme / Convening
                </dt>
                <dd className="mt-0.5 font-bold text-slate-900">{invoice.event_title}</dd>
                {invoice.event_dates || invoice.event_location ? (
                  <dd className="mt-0.5 text-[11px] text-slate-600">
                    {[invoice.event_dates, invoice.event_location].filter(Boolean).join(' · ')}
                  </dd>
                ) : null}
              </div>
            ) : null}
          </dl>
        </div>

        {/* Itemized Table */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <caption id={captionId} className="visually-hidden">
              Itemized charges for invoice {invoice.invoice_number}
            </caption>
            <thead>
              <tr className="border-b border-slate-200 bg-[#024526] text-[11px] font-bold tracking-wider text-white uppercase">
                <th scope="col" className="px-4 py-3">
                  Description &amp; Delegate Allocation
                </th>
                <th scope="col" className="px-3 py-3 text-right">
                  Qty
                </th>
                <th scope="col" className="px-3 py-3 text-right">
                  Unit Fee
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Line Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {normalizedItems.map((item, idx) => (
                <tr key={`${item.description}-${idx}`}>
                  <th scope="row" className="px-4 py-3.5 text-left font-semibold text-slate-900">
                    <span className="block">{item.description}</span>
                    {item.note ? (
                      <span className="mt-0.5 block text-xs font-normal text-slate-600">
                        {item.note}
                      </span>
                    ) : null}
                  </th>
                  <td className="px-3 py-3.5 text-right font-medium text-slate-700 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-3.5 text-right font-medium text-slate-700 tabular-nums">
                    {formatCurrency(item.unit_price, currency)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(item.total ?? item.unit_price * item.quantity, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals & Summary Grid */}
        <div className="mt-5 flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
          {/* Payment Settlement & Bank Instructions */}
          <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-bold tracking-wider text-[#024526] uppercase">
                <Landmark className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>{matchedSettlementAccount.label || `${currency} Settlement & Remittance`}</span>
              </p>
              <span className="rounded border border-[#0C6460]/25 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#024526] uppercase">
                {matchedSettlementAccount.currency || currency}
              </span>
            </div>
            {hasBankFields ? (
              <dl className="mt-2.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                {resolvedBankName ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">Bank Name</dt>
                    <dd className="font-semibold text-slate-900">{resolvedBankName}</dd>
                  </div>
                ) : null}
                {resolvedAccountName ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">Account Name</dt>
                    <dd className="font-semibold text-slate-900">{resolvedAccountName}</dd>
                  </div>
                ) : null}
                {resolvedAccountNumber ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">Account Number</dt>
                    <dd className="font-mono font-bold text-slate-900 tabular-nums">
                      {resolvedAccountNumber}
                    </dd>
                  </div>
                ) : null}
                {resolvedBranch ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">Branch</dt>
                    <dd className="font-semibold text-slate-900">{resolvedBranch}</dd>
                  </div>
                ) : null}
                {resolvedSwift ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">SWIFT / BIC</dt>
                    <dd className="font-mono font-semibold text-slate-900">{resolvedSwift}</dd>
                  </div>
                ) : null}
                {resolvedMomoLine ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">Mobile Money</dt>
                    <dd className="font-semibold text-slate-900 tabular-nums">
                      {resolvedMomoLine}
                    </dd>
                  </div>
                ) : null}
                {resolvedMomoMerchantId ? (
                  <div>
                    <dt className="text-[11px] text-slate-500">MoMo Merchant ID</dt>
                    <dd className="font-mono font-bold text-slate-900 tabular-nums">
                      {resolvedMomoMerchantId}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            <p className="mt-2.5 leading-relaxed text-slate-600">
              {typeof bank.instructions === 'string' && bank.instructions.trim()
                ? bank.instructions
                : resolvedEmail
                  ? `Quote invoice number ${invoice.invoice_number} as your payment reference and forward remittance advice or withholding tax certificate to ${resolvedEmail}.`
                  : `Quote invoice number ${invoice.invoice_number} as your payment reference and forward remittance advice or withholding tax certificate to the ${orgName} finance desk.`}
            </p>
            {invoice.notes ? (
              <p className="mt-2 border-t border-slate-200 pt-2 whitespace-pre-line text-slate-700">
                {invoice.notes}
              </p>
            ) : null}
          </div>

          {/* Financial Totals Box */}
          <div className="w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 sm:w-72">
            <dl className="space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(subtotal, currency)}
                </dd>
              </div>
              {discountTotal > 0 ? (
                <div className="flex items-center justify-between gap-3 text-[#024526]">
                  <dt className="font-medium">Group / Early-Bird / Promo Reduction</dt>
                  <dd className="font-semibold tabular-nums">
                    -{formatCurrency(discountTotal, currency)}
                  </dd>
                </div>
              ) : null}
              {parsedTaxBreakdown ? (
                <div className="space-y-1.5 border-t border-slate-100 pt-2 text-xs">
                  <div className="flex items-center justify-between gap-3 text-slate-500">
                    <dt className="font-semibold uppercase tracking-wide text-[10px]">
                      {parsedTaxBreakdown.label}
                      {parsedTaxBreakdown.tax_inclusive ? ' (Inclusive)' : ''}
                    </dt>
                    <dd className="font-mono text-[10px] tabular-nums">
                      {parsedTaxBreakdown.effective_tax_rate > 0
                        ? `${parsedTaxBreakdown.effective_tax_rate}%`
                        : ''}
                    </dd>
                  </div>
                  {parsedTaxBreakdown.tax_inclusive && parsedTaxBreakdown.base_amount > 0 ? (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <dt>Net Taxable Supply</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.base_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.nhil_amount > 0 ? (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <dt>NHIL ({parsedTaxBreakdown.nhil_rate}%)</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.nhil_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.getfund_amount > 0 ? (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <dt>GETFund Levy ({parsedTaxBreakdown.getfund_rate}%)</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.getfund_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.covid_levy_amount > 0 ? (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <dt>COVID-19 Health Levy ({parsedTaxBreakdown.covid_levy_rate}%)</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.covid_levy_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.vat_amount > 0 ? (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <dt>GRA VAT ({parsedTaxBreakdown.vat_rate}%)</dt>
                      <dd className="font-medium tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.vat_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                </div>
              ) : taxAmount > 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    Tax / Levies{taxRate > 0 ? ` (${taxRate}%)` : ''}
                  </dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(taxAmount, currency)}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-900">
                <dt>Total ({currency})</dt>
                <dd className="tabular-nums">{formatCurrency(totalAmount, currency)}</dd>
              </div>
              {amountPaid > 0 ? (
                <div className="flex items-center justify-between gap-3 text-emerald-800">
                  <dt className="font-medium">Amount Received</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCurrency(amountPaid, currency)}
                  </dd>
                </div>
              ) : null}
              {totalCredited > 0 ? (
                <div className="flex items-center justify-between gap-3 text-amber-900">
                  <dt className="font-medium">Credit Notes / Refunds</dt>
                  <dd className="font-semibold tabular-nums">
                    -{formatCurrency(totalCredited, currency)}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 rounded-lg bg-[#EFFDFC] px-3 py-2 text-sm font-extrabold text-[#024526]">
                <dt>{balanceDue === 0 ? 'Balance Due' : `Balance Payable (${currency})`}</dt>
                <dd className="tabular-nums">
                  {balanceDue === 0 ? `${currency} 0.00` : formatCurrency(balanceDue, currency)}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Partial Installment Payment History */}
        {paymentHistory.length > 0 ? (
          <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-[11px] font-bold tracking-[0.12em] text-[#024526] uppercase">
              Payment &amp; Installment History
            </h3>
            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                    <th scope="col" className="py-1.5 pr-3">Date</th>
                    <th scope="col" className="py-1.5 pr-3">Method</th>
                    <th scope="col" className="py-1.5 pr-3">Reference</th>
                    <th scope="col" className="py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {paymentHistory.map((pmt, idx) => (
                    <tr key={pmt.id || `${pmt.reference}-${idx}`}>
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-700 tabular-nums">
                        {pmt.received_at ? formatDate(pmt.received_at) : '—'}
                      </td>
                      <td className="py-2 pr-3 font-medium text-slate-800">
                        {formatPaymentMethod(pmt.payment_method)}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                        {pmt.reference || pmt.notes || 'Allocated payment'}
                      </td>
                      <td className="py-2 text-right font-semibold text-emerald-800 tabular-nums">
                        {formatCurrency(Number(pmt.amount || 0), pmt.currency || currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Credit Note & Refund Adjustments */}
        {creditNotes.length > 0 ? (
          <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="text-[11px] font-bold tracking-[0.12em] text-amber-950 uppercase">
              Credit Notes &amp; Refund Adjustments
            </h3>
            <ul role="list" className="mt-2.5 space-y-2 text-xs">
              {creditNotes.map((cn, idx) => {
                const tierKey = cn.policy_tier as CreditNotePolicyTier | undefined;
                const tierLabel =
                  tierKey && tierKey in CREDIT_NOTE_POLICY_TIER_LABELS
                    ? CREDIT_NOTE_POLICY_TIER_LABELS[tierKey]
                    : null;
                const statusKey = (cn.status || 'issued') as CreditNoteStatus;
                const cnStatusLabel =
                  CREDIT_NOTE_STATUS_META[statusKey]?.label ?? String(cn.status || 'Issued');
                return (
                  <li
                    key={cn.id || `${cn.credit_note_number}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900">
                        {cn.credit_note_number}
                      </span>
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 uppercase">
                        {cnStatusLabel}
                      </span>
                      {tierLabel ? (
                        <span className="ml-2 text-slate-600">{tierLabel}</span>
                      ) : null}
                      {cn.reason ? (
                        <p className="mt-0.5 text-[11px] text-slate-600">{cn.reason}</p>
                      ) : null}
                    </div>
                    <span className="font-bold text-amber-950 tabular-nums">
                      -{formatCurrency(Number(cn.amount || 0), cn.currency || currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* Concise Refund & Payment Dispute Policy Footer */}
        <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-[11px] leading-relaxed text-slate-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold tracking-wider text-[#024526] uppercase">
              Refund &amp; Payment Dispute Policy
            </h3>
            <a
              href="/my-pass?tab=dispute"
              className="font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
            >
              Report a Payment Challenge or Request Refund (tslsustainability.com/my-pass?tab=dispute)
            </a>
          </div>
          <p className="mt-1.5">{resolvedRefundPolicy}</p>
        </section>

        {/* Footer Authentication & QR Verification Strip */}
        <footer className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center">
          <div className="min-w-0 space-y-1 text-[11px] leading-relaxed text-slate-600">
            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Computer-generated institutional document from {orgName}. Valid without wet signature.
            </p>
            {activeInvoiceTermsText ? (
              <p className="font-medium text-slate-700">{activeInvoiceTermsText}</p>
            ) : null}
            <p>
              All delegate nominations and fee settlements are governed by TSL Academy training
              enrollment terms.
              {resolvedEmail ? (
                <>
                  {' '}
                  For procurement or GRA tax queries, email{' '}
                  <span translate="no" className="font-semibold text-slate-800">
                    {resolvedEmail}
                  </span>
                  .
                </>
              ) : null}
            </p>
          </div>

          {qrUrl ? (
            <div className="flex shrink-0 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
              <img
                src={qrUrl}
                alt={`Invoice verification QR code for ${invoice.invoice_number}`}
                width={64}
                height={64}
                className="h-16 w-16 shrink-0"
              />
              <div className="text-[10px] leading-snug text-slate-600">
                <p className="font-bold tracking-wider text-[#024526] uppercase">Invoice Seal</p>
                <p className="font-mono font-semibold text-slate-800">{invoice.invoice_number}</p>
                <p className="uppercase">{invoice.status || 'issued'}</p>
              </div>
            </div>
          ) : null}
        </footer>
      </div>
    </article>
  );
}

export function InvoiceModal({
  open,
  invoice,
  loading = false,
  error = null,
  onClose,
  orgName = 'TSL Sustainability Ltd',
  orgAddress,
  orgGhanaPostGps,
  orgEmail,
  orgPhone,
  orgSecondaryPhone,
  orgTertiaryPhone,
  orgLogoUrl,
  orgTin,
  refundPolicySummary,
  settlementAccountsConfig,
  contactVisibility,
  onEmailInvoice,
  emailing = false,
  emailStatus = null,
  onOpenReceipt,
  alumniToken = null,
}: InvoiceModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const sheetId = `tsl-invoice-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  useEffect(() => {
    if (open) setPdfNotice(null);
  }, [open, invoice?.invoice_number]);

  async function handleDownloadOfficialPdf() {
    if (!invoice || downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfNotice(null);
    try {
      const params = new URLSearchParams({ action: 'download_pdf' });
      if (invoice.id) params.set('id', invoice.id);
      if (invoice.invoice_number) params.set('invoice_number', invoice.invoice_number);
      if (invoice.registration_id) params.set('registration_id', invoice.registration_id);
      if (invoice.registration_code) params.set('registration_code', invoice.registration_code);
      if (invoice.bill_to_email) params.set('email', invoice.bill_to_email);
      if (alumniToken) params.set('alumni_token', alumniToken);

      const headers: Record<string, string> = {};
      if (isSupabaseConfigured) {
        const { data: sessionData } = await supabase.auth.getSession().catch(() => ({
          data: { session: null },
        }));
        if (sessionData.session?.access_token) {
          headers.Authorization = `Bearer ${sessionData.session.access_token}`;
        }
      }

      const res = await fetch(`/api/invoices?${params.toString()}`, {
        method: 'GET',
        headers,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.toLowerCase().includes('application/pdf')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tsl-invoice-${invoice.invoice_number}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        return;
      }
      setPdfNotice('Direct server PDF is unavailable for this preview — opened the A4 Print / Save as PDF view instead.');
      triggerDocumentA4Print(sheetId, `TSL Invoice ${invoice.invoice_number}`);
    } catch {
      setPdfNotice('Could not reach the PDF service — opened the A4 Print / Save as PDF view instead.');
      triggerDocumentA4Print(sheetId, `TSL Invoice ${invoice.invoice_number}`);
    } finally {
      setDownloadingPdf(false);
    }
  }

  const canShowReceiptShortcut = Boolean(
    onOpenReceipt &&
      invoice &&
      ['paid', 'waived'].includes((invoice.status || '').trim().toLowerCase())
  );

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      data-printable="true"
      data-tsl-invoice-dialog="true"
      aria-labelledby={headingId}
      style={{ maxInlineSize: 'min(58rem, calc(100vw - 1.5rem))' }}
      className="w-full rounded-2xl border border-slate-200 bg-slate-100 p-0 shadow-2xl"
      {...getClosedByProps('any')}
    >
      <div className="flex max-h-[92dvh] flex-col">
        {/* Action Toolbar (Hidden in Print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Receipt className="h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <h2 id={headingId} className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {invoice ? `Official Invoice · ${invoice.invoice_number}` : 'Official Invoice'}
              </h2>
              <p className="text-xs text-slate-600">
                Print-ready A4 institutional invoice &amp; payment receipt
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canShowReceiptShortcut && onOpenReceipt ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onOpenReceipt}
                iconLeft={<BadgeCheck className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
              >
                Official Receipt
              </Button>
            ) : null}

            {onEmailInvoice && invoice ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={emailing}
                loadingText="Sending…"
                onClick={() => void onEmailInvoice()}
                iconLeft={<Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Email Invoice
              </Button>
            ) : null}

            {invoice ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={downloadingPdf}
                loadingText="Preparing PDF…"
                onClick={() => void handleDownloadOfficialPdf()}
                iconLeft={<FileDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Download Official PDF
              </Button>
            ) : null}

            {invoice ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  triggerDocumentA4Print(sheetId, `TSL Invoice ${invoice.invoice_number}`)
                }
                iconLeft={<Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Print A4
              </Button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice modal"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {emailStatus ? (
          <div
            role="status"
            className="no-print border-b border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs font-medium text-emerald-900"
          >
            {emailStatus}
          </div>
        ) : null}

        {pdfNotice ? (
          <div
            role="status"
            className="no-print border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-medium text-amber-950"
          >
            {pdfNotice}
          </div>
        ) : null}

        {/* Scrollable A4 Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white p-10 text-center">
              <div className="mx-auto h-8 w-8 motion-safe:animate-spin rounded-full border-2 border-slate-200 border-t-[#0C6460]" />
              <p className="mt-3 text-sm font-medium text-slate-600">
                Preparing official A4 invoice…
              </p>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="mx-auto flex max-w-xl items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <p>{error}</p>
            </div>
          ) : invoice ? (
            <InvoiceDocument
              invoice={invoice}
              orgName={orgName}
              orgAddress={orgAddress}
              orgGhanaPostGps={orgGhanaPostGps}
              orgEmail={orgEmail}
              orgPhone={orgPhone}
              orgSecondaryPhone={orgSecondaryPhone}
              orgTertiaryPhone={orgTertiaryPhone}
              orgLogoUrl={orgLogoUrl}
              orgTin={orgTin}
              refundPolicySummary={refundPolicySummary}
              settlementAccountsConfig={settlementAccountsConfig}
              contactVisibility={contactVisibility}
              sheetId={sheetId}
            />
          ) : null}
        </div>
      </div>
    </dialog>
  );
}

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Image as ImageIcon,
  Mail,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useOptionalCms } from '../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import type { GhanaTaxBreakdown } from '../../lib/financePolicy';
import { formatCurrency, formatDate } from '../../lib/format';
import {
  DEFAULT_CONTACT_DISPLAY_CONFIG,
  normalizeGhanaPostGps,
  type ContactDisplayConfig,
} from '../../lib/ghanaPostGps';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import {
  amountToWords,
  downloadOfficialReceiptPng,
  formatReceiptPaymentChannel,
  formatReceiptShareText,
  type OfficialReceiptLineItem,
} from '../../lib/receiptExport';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { Button } from '../ui';
import { triggerDocumentA4Print } from './InvoiceModal';

export interface OfficialReceiptRecord {
  id?: string;
  receipt_number: string;
  invoice_id?: string | null;
  invoice_number?: string | null;
  registration_id?: string | null;
  registration_code?: string | null;
  event_id?: string | null;
  event_title?: string | null;
  event_dates?: string | null;
  event_location?: string | null;
  receipt_source?:
    | 'gateway'
    | 'bank_transfer'
    | 'mobile_money'
    | 'manual_support'
    | 'cash'
    | 'cheque'
    | 'waived'
    | string
    | null;
  payer_name: string;
  payer_email?: string | null;
  payer_phone?: string | null;
  payer_organization?: string | null;
  payer_tin?: string | null;
  currency: string;
  amount_paid: number;
  tax_amount?: number | null;
  tax_breakdown?: Partial<GhanaTaxBreakdown> | Record<string, unknown> | null;
  line_items: OfficialReceiptLineItem[];
  payment_method?: string | null;
  gateway_provider?: string | null;
  gateway_reference?: string | null;
  payment_date?: string | null;
  issued_at?: string | null;
  issued_by_name?: string | null;
  support_reason?: string | null;
  reprint_count?: number | null;
  status?: 'issued' | 'void' | string | null;
  void_reason?: string | null;
  notes?: string | null;
  org_tin?: string | null;
}

export interface OfficialReceiptDocumentProps {
  receipt: OfficialReceiptRecord;
  orgName?: string;
  orgAddress?: string | null;
  orgGhanaPostGps?: string | null;
  orgEmail?: string | null;
  orgPhone?: string | null;
  orgSecondaryPhone?: string | null;
  orgTertiaryPhone?: string | null;
  orgLogoUrl?: string | null;
  orgTin?: string | null;
  contactVisibility?: ContactDisplayConfig;
  sheetId?: string;
}

export interface OfficialReceiptModalProps {
  open: boolean;
  receipt: OfficialReceiptRecord | null;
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
  contactVisibility?: ContactDisplayConfig;
  /** Optional admin callback to email the official payment receipt to the client. */
  onEmailReceipt?: () => void | Promise<void>;
  emailing?: boolean;
  emailStatus?: string | null;
  /** Optional authenticated alumni OTP session token for server-generated receipt PDF download. */
  alumniToken?: string | null;
}

function getReceiptSealMeta(status?: string | null, source?: string | null, amountPaid = 0) {
  const cleanStatus = (status || 'issued').trim().toLowerCase();
  if (cleanStatus === 'void') {
    return {
      label: 'VOID RECEIPT',
      classes: 'border-rose-700 bg-rose-50 text-rose-900',
    };
  }
  if ((source || '').trim().toLowerCase() === 'waived' || amountPaid === 0) {
    return {
      label: 'FEE WAIVED',
      classes: 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]',
    };
  }
  return {
    label: 'PAID IN FULL',
    classes: 'border-emerald-700 bg-emerald-50 text-emerald-900',
  };
}

function formatReceiptSourceLabel(source?: string | null): string {
  const clean = (source || 'gateway').trim().toLowerCase();
  if (clean === 'gateway') return 'Online Payment Gateway';
  if (clean === 'bank_transfer') return 'Corporate Bank Transfer';
  if (clean === 'mobile_money') return 'Mobile Money Settlement';
  if (clean === 'manual_support') return 'Finance Support Desk';
  if (clean === 'cash') return 'Accra Office Cash Desk';
  if (clean === 'cheque') return 'Corporate Cheque';
  if (clean === 'waived') return 'Complimentary / Waived';
  return clean.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function OfficialReceiptDocument({
  receipt,
  orgName = 'TSL Sustainability Ltd',
  orgAddress,
  orgGhanaPostGps,
  orgEmail,
  orgPhone,
  orgSecondaryPhone,
  orgTertiaryPhone,
  orgLogoUrl,
  orgTin,
  contactVisibility: contactVisibilityProp,
  sheetId,
}: OfficialReceiptDocumentProps) {
  const cms = useOptionalCms();
  const captionId = useId();
  const [qrUrl, setQrUrl] = useState<string>('');

  const visibility =
    contactVisibilityProp ?? cms?.contactVisibility ?? DEFAULT_CONTACT_DISPLAY_CONFIG;

  const resolvedOrgTin =
    (orgTin ?? receipt.org_tin ?? cms?.settings.org_tin ?? '')?.trim() || null;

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

  const currency = (receipt.currency || 'GHS').toUpperCase();
  const amountPaid = Math.max(0, Number(receipt.amount_paid ?? 0));
  const taxAmount = Math.max(0, Number(receipt.tax_amount ?? 0));
  const sealMeta = getReceiptSealMeta(receipt.status, receipt.receipt_source, amountPaid);
  const isVoid = (receipt.status || '').trim().toLowerCase() === 'void';

  const parsedTaxBreakdown = useMemo<GhanaTaxBreakdown | null>(() => {
    const raw = receipt.tax_breakdown;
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
      gross_total: Number(rec.gross_total ?? amountPaid),
    };
  }, [receipt.tax_breakdown, amountPaid]);

  const normalizedItems = useMemo<OfficialReceiptLineItem[]>(() => {
    if (Array.isArray(receipt.line_items) && receipt.line_items.length > 0) {
      return receipt.line_items.map((item) => {
        const qty = Math.max(1, Number(item.quantity || 1));
        const unit = Number(item.unit_price || 0);
        const total =
          item.total !== undefined && item.total !== null ? Number(item.total) : qty * unit;
        return {
          description: item.description || receipt.event_title || 'TSL Academy Programme Settlement',
          quantity: qty,
          unit_price: unit,
          total,
          note: item.note ?? null,
        };
      });
    }
    return [
      {
        description: receipt.event_title || 'TSL Sustainability / TSL Academy Programme Fee',
        quantity: 1,
        unit_price: amountPaid,
        total: amountPaid,
      },
    ];
  }, [receipt.line_items, receipt.event_title, amountPaid]);

  useEffect(() => {
    let cancelled = false;
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://tslsustainability.com';
    const lookupUrl = `${origin}/my-pass?code=${encodeURIComponent(receipt.receipt_number)}`;

    QRCode.toDataURL(lookupUrl, {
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
  }, [receipt.receipt_number]);

  const paymentDateFormatted = formatDate(
    receipt.payment_date || receipt.issued_at || new Date().toISOString()
  );
  const issuedDateFormatted = formatDate(receipt.issued_at || new Date().toISOString());

  return (
    <article
      id={sheetId}
      data-tsl-receipt-sheet="true"
      data-printable-document="true"
      className="mx-auto w-full max-w-[210mm] rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xs"
    >
      {/* Institutional Deep Forest & Gold Top Header */}
      <header className="flex flex-col justify-between gap-5 rounded-t-xl border-b-4 border-[#B45309] bg-[#024526] p-6 text-white sm:flex-row sm:items-start sm:p-7">
        <div className="flex items-start gap-4">
          <img
            src={orgLogoUrl || TSL_DEFAULT_LOGO_URL}
            alt={`${orgName} official logo`}
            width={56}
            height={56}
            decoding="async"
            className="h-14 w-14 shrink-0 rounded-full border-2 border-amber-300/70 bg-white object-contain p-1"
          />
          <div className="min-w-0">
            <p translate="no" className="text-lg font-extrabold tracking-tight text-white">
              {orgName}
            </p>
            <p className="text-[11px] font-bold tracking-[0.12em] text-amber-200 uppercase">
              TSL Academy · ISSB Training &amp; ESG Advisory
            </p>
            {resolvedAddress ? (
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-emerald-100/90">
                {resolvedAddress}
              </p>
            ) : null}
            {resolvedGhanaPostGps ? (
              <p className="mt-1 text-xs text-emerald-100/90">
                <span className="font-semibold text-white">GhanaPostGPS:</span>{' '}
                <code translate="no" className="font-mono font-semibold text-amber-200">
                  {resolvedGhanaPostGps}
                </code>
              </p>
            ) : null}
            {resolvedEmail || resolvedPhones.length > 0 ? (
              <p className="mt-1 text-xs text-emerald-100/90 tabular-nums">
                {[resolvedEmail, ...resolvedPhones].filter(Boolean).join(' · ')}
              </p>
            ) : null}
            {resolvedOrgTin ? (
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-amber-200">
                GRA TIN: {resolvedOrgTin}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end sm:text-right">
          <p className="text-xs font-extrabold tracking-[0.16em] text-amber-200 uppercase">
            Official Payment Receipt
          </p>
          <p
            translate="no"
            className="font-mono text-lg font-extrabold tracking-tight text-white tabular-nums"
          >
            {receipt.receipt_number}
          </p>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border-2 px-3 py-1 text-[11px] font-extrabold tracking-[0.12em] uppercase ${sealMeta.classes}`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            {sealMeta.label}
          </span>
        </div>
      </header>

      <div className="p-6 sm:p-8">
        {isVoid ? (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-950"
          >
            <strong>Voided Receipt:</strong>{' '}
            {receipt.void_reason?.trim() || 'This payment receipt has been voided by TSL Finance.'}
          </div>
        ) : null}

        {/* Received From & Payment Details Block */}
        <div className="grid gap-5 rounded-xl border border-slate-200 bg-slate-50/75 p-4 sm:grid-cols-12 sm:p-5">
          <div className="min-w-0 sm:col-span-5">
            <p className="text-[11px] font-bold tracking-[0.14em] text-[#0C6460] uppercase">
              Received From
            </p>
            <p className="mt-1.5 text-base font-bold text-slate-900">{receipt.payer_name}</p>
            {receipt.payer_organization ? (
              <p className="mt-0.5 text-xs font-semibold text-slate-800">
                {receipt.payer_organization}
              </p>
            ) : null}
            {receipt.payer_email ? (
              <p className="mt-1 text-xs break-all text-slate-600">{receipt.payer_email}</p>
            ) : null}
            {receipt.payer_phone ? (
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">{receipt.payer_phone}</p>
            ) : null}
            {receipt.payer_tin ? (
              <p className="mt-1 font-mono text-[11px] font-semibold text-slate-700">
                Client TIN: {receipt.payer_tin}
              </p>
            ) : null}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:col-span-7 sm:border-l sm:border-slate-200 sm:pl-5">
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">Payment Date</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {paymentDateFormatted}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">Issued Date</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {issuedDateFormatted}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">Payment Channel</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {formatReceiptPaymentChannel(receipt.payment_method, receipt.gateway_provider)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold text-slate-500 uppercase">Settlement Source</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {formatReceiptSourceLabel(receipt.receipt_source)}
              </dd>
            </div>
            {receipt.invoice_number ? (
              <div>
                <dt className="text-[11px] font-semibold text-slate-500 uppercase">Linked Invoice</dt>
                <dd className="mt-0.5 font-mono font-bold text-[#024526]">
                  {receipt.invoice_number}
                </dd>
              </div>
            ) : null}
            {receipt.registration_code ? (
              <div>
                <dt className="text-[11px] font-semibold text-slate-500 uppercase">Registration Code</dt>
                <dd className="mt-0.5 font-mono font-bold text-[#024526]">
                  {receipt.registration_code}
                </dd>
              </div>
            ) : null}
            <div className="col-span-2 rounded-lg border border-[#0C6460]/20 bg-white px-3 py-2">
              <dt className="text-[10px] font-bold tracking-wider text-[#0C6460] uppercase">
                Gateway / Bank Transaction Reference
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-bold break-all text-slate-900">
                {receipt.gateway_reference?.trim() || 'Confirmed by TSL Finance Desk'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Programme / Event Reference */}
        {receipt.event_title ? (
          <div className="mt-5 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 px-4 py-3">
            <p className="text-[10px] font-bold tracking-[0.14em] text-[#0C6460] uppercase">
              Programme / Convening
            </p>
            <p className="mt-0.5 text-sm font-bold text-[#024526]">{receipt.event_title}</p>
            {receipt.event_dates || receipt.event_location ? (
              <p className="mt-0.5 text-xs text-slate-700">
                {[receipt.event_dates, receipt.event_location].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Itemized Settlement Breakdown */}
        <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <caption id={captionId} className="visually-hidden">
              Itemized payment details for receipt {receipt.receipt_number}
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
                  Amount Paid
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {normalizedItems.map((item, idx) => (
                <tr key={`${item.description}-${idx}`}>
                  <th scope="row" className="px-4 py-3 text-left font-semibold text-slate-900">
                    <span className="block">{item.description}</span>
                    {item.note ? (
                      <span className="mt-0.5 block text-xs font-normal text-slate-600">
                        {item.note}
                      </span>
                    ) : null}
                  </th>
                  <td className="px-3 py-3 text-right font-medium text-slate-700 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-slate-700 tabular-nums">
                    {formatCurrency(item.unit_price, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(item.total ?? item.unit_price * item.quantity, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals, Support Attribution & Amount in Words */}
        <div className="mt-5 flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-4 text-xs">
              <p className="text-[10px] font-bold tracking-[0.14em] text-slate-500 uppercase">
                Amount in Words
              </p>
              <p className="mt-1 text-sm font-bold text-[#024526]">
                Received with thanks the sum of {amountToWords(amountPaid, currency)}.
              </p>
            </div>

            {receipt.issued_by_name || receipt.support_reason || receipt.notes ? (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
                <p className="text-[10px] font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                  Issuance &amp; Support Attribution
                </p>
                {receipt.issued_by_name ? (
                  <p className="mt-1">
                    <span className="text-slate-500">Issued by:</span>{' '}
                    <strong className="text-slate-900">{receipt.issued_by_name}</strong>
                  </p>
                ) : null}
                {receipt.support_reason ? (
                  <p className="mt-1">
                    <span className="text-slate-500">Reason:</span> {receipt.support_reason}
                  </p>
                ) : null}
                {receipt.notes ? (
                  <p className="mt-1 whitespace-pre-line text-slate-600">{receipt.notes}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="w-full shrink-0 rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/80 p-4 sm:w-72">
            <dl className="space-y-2 text-xs sm:text-sm">
              {parsedTaxBreakdown ? (
                <div className="space-y-1 border-b border-[#0C6460]/15 pb-2 text-xs">
                  <p className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                    {parsedTaxBreakdown.label}
                  </p>
                  {parsedTaxBreakdown.nhil_amount > 0 ? (
                    <div className="flex justify-between gap-2 text-slate-700">
                      <dt>NHIL ({parsedTaxBreakdown.nhil_rate}%)</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.nhil_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.getfund_amount > 0 ? (
                    <div className="flex justify-between gap-2 text-slate-700">
                      <dt>GETFund ({parsedTaxBreakdown.getfund_rate}%)</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.getfund_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.covid_levy_amount > 0 ? (
                    <div className="flex justify-between gap-2 text-slate-700">
                      <dt>COVID-19 Levy ({parsedTaxBreakdown.covid_levy_rate}%)</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.covid_levy_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  {parsedTaxBreakdown.vat_amount > 0 ? (
                    <div className="flex justify-between gap-2 text-slate-700">
                      <dt>GRA VAT ({parsedTaxBreakdown.vat_rate}%)</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(parsedTaxBreakdown.vat_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                </div>
              ) : taxAmount > 0 ? (
                <div className="flex justify-between gap-2 border-b border-[#0C6460]/15 pb-2 text-xs text-slate-700">
                  <dt>Included GRA Tax &amp; Levies</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCurrency(taxAmount, currency)}
                  </dd>
                </div>
              ) : null}

              <div className="flex items-baseline justify-between gap-3 text-base font-extrabold text-[#024526]">
                <dt>Total Paid ({currency})</dt>
                <dd className="tabular-nums">{formatCurrency(amountPaid, currency)}</dd>
              </div>
              <p className="text-[11px] font-semibold text-emerald-800">
                Balance Remaining: {currency} 0.00
              </p>
            </dl>
          </div>
        </div>

        {/* Footer Authentication & QR Seal */}
        <footer className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center">
          <div className="min-w-0 space-y-1 text-[11px] leading-relaxed text-slate-600">
            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Official institutional payment receipt from {orgName}. Valid without wet signature.
            </p>
            <p>
              Retain this receipt for corporate audit, procurement reconciliation, and CPD
              reimbursement.
              {resolvedEmail ? (
                <>
                  {' '}
                  For finance desk inquiries, contact{' '}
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
                alt={`Receipt lookup QR code for ${receipt.receipt_number}`}
                width={64}
                height={64}
                className="h-16 w-16 shrink-0"
              />
              <div className="text-[10px] leading-snug text-slate-600">
                <p className="font-bold tracking-wider text-[#024526] uppercase">Receipt Seal</p>
                <p className="font-mono font-semibold text-slate-800">{receipt.receipt_number}</p>
                <p className="uppercase">{sealMeta.label}</p>
              </div>
            </div>
          ) : null}
        </footer>
      </div>
    </article>
  );
}

export function OfficialReceiptModal({
  open,
  receipt,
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
  contactVisibility,
  onEmailReceipt,
  emailing = false,
  emailStatus = null,
  alumniToken = null,
}: OfficialReceiptModalProps) {
  const cms = useOptionalCms();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const sheetId = `tsl-receipt-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  useEffect(() => {
    if (open) {
      setActionNotice(null);
      setCopiedSummary(false);
    }
  }, [open, receipt?.receipt_number]);

  async function handleDownloadOfficialPdf() {
    if (!receipt || downloadingPdf) return;
    setDownloadingPdf(true);
    setActionNotice(null);
    try {
      const params = new URLSearchParams({ action: 'download_receipt_pdf' });
      if (receipt.id) params.set('receipt_id', receipt.id);
      if (receipt.receipt_number) params.set('receipt_number', receipt.receipt_number);
      if (receipt.registration_id) params.set('registration_id', receipt.registration_id);
      if (receipt.registration_code) params.set('registration_code', receipt.registration_code);
      if (receipt.payer_email) params.set('email', receipt.payer_email);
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
        a.download = `TSL-Receipt-${receipt.receipt_number}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        return;
      }

      setActionNotice(
        'Direct server receipt PDF is unavailable for this preview — opened the A4 Print / Save as PDF view instead.'
      );
      triggerDocumentA4Print(sheetId, `TSL Official Receipt ${receipt.receipt_number}`);
    } catch {
      setActionNotice(
        'Could not reach the receipt PDF service — opened the A4 Print / Save as PDF view instead.'
      );
      triggerDocumentA4Print(sheetId, `TSL Official Receipt ${receipt.receipt_number}`);
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleDownload300DpiPng() {
    if (!receipt || downloadingPng) return;
    setDownloadingPng(true);
    setActionNotice(null);
    try {
      const filename = await downloadOfficialReceiptPng({
        ...receipt,
        org_name: orgName,
        org_address: orgAddress ?? cms?.settings.address ?? null,
        org_ghana_post_gps: orgGhanaPostGps ?? cms?.settings.ghana_post_gps ?? null,
        org_email: orgEmail ?? cms?.settings.primary_email ?? null,
        org_phone: orgPhone ?? cms?.settings.support_phone ?? null,
        org_tin: orgTin ?? receipt.org_tin ?? cms?.settings.org_tin ?? null,
        org_logo_url: orgLogoUrl ?? cms?.settings.logo_url ?? null,
      });
      setActionNotice(`Downloaded 300 DPI Official Payment Receipt PNG (${filename}).`);
    } catch {
      setActionNotice('Unable to generate receipt PNG right now. Use Print A4 or Official PDF.');
    } finally {
      setDownloadingPng(false);
    }
  }

  async function handleCopySummary() {
    if (!receipt) return;
    try {
      const text = formatReceiptShareText({
        ...receipt,
        org_name: orgName,
      });
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2400);
    } catch {
      setActionNotice('Clipboard access is restricted in this browser.');
    }
  }

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      data-printable="true"
      data-tsl-receipt-dialog="true"
      aria-labelledby={headingId}
      style={{ maxInlineSize: 'min(58rem, calc(100vw - 1.5rem))' }}
      className="w-full rounded-2xl border border-slate-200 bg-slate-100 p-0 shadow-2xl"
      {...getClosedByProps('any')}
    >
      <div className="flex max-h-[92dvh] flex-col">
        {/* Action Toolbar (Hidden in Print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BadgeCheck
              className="h-5 w-5 shrink-0 text-[#0C6460]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 id={headingId} className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {receipt ? `Official Payment Receipt · ${receipt.receipt_number}` : 'Official Payment Receipt'}
              </h2>
              <p className="text-xs text-slate-600">
                Print-ready A4 institutional receipt &amp; 300 DPI archival PNG export
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onEmailReceipt && receipt ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={emailing}
                loadingText="Sending…"
                onClick={() => void onEmailReceipt()}
                iconLeft={<Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Email Receipt
              </Button>
            ) : null}

            {receipt ? (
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

            {receipt ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={downloadingPng}
                loadingText="Rendering PNG…"
                onClick={() => void handleDownload300DpiPng()}
                iconLeft={<ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Download 300 DPI PNG
              </Button>
            ) : null}

            {receipt ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  triggerDocumentA4Print(sheetId, `TSL Official Receipt ${receipt.receipt_number}`)
                }
                iconLeft={<Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Print A4
              </Button>
            ) : null}

            {receipt ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopySummary()}
                iconLeft={
                  copiedSummary ? (
                    <Check className="h-4 w-4 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )
                }
              >
                {copiedSummary ? 'Copied!' : 'Copy Summary'}
              </Button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close official payment receipt modal"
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

        {actionNotice ? (
          <div
            role="status"
            className="no-print border-b border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs font-medium text-emerald-950"
          >
            {actionNotice}
          </div>
        ) : null}

        {/* Scrollable A4 Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white p-10 text-center">
              <div className="mx-auto h-8 w-8 motion-safe:animate-spin rounded-full border-2 border-slate-200 border-t-[#0C6460]" />
              <p className="mt-3 text-sm font-medium text-slate-600">
                Preparing official payment receipt…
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
          ) : receipt ? (
            <OfficialReceiptDocument
              receipt={receipt}
              orgName={orgName}
              orgAddress={orgAddress}
              orgGhanaPostGps={orgGhanaPostGps}
              orgEmail={orgEmail}
              orgPhone={orgPhone}
              orgSecondaryPhone={orgSecondaryPhone}
              orgTertiaryPhone={orgTertiaryPhone}
              orgLogoUrl={orgLogoUrl}
              orgTin={orgTin}
              contactVisibility={contactVisibility}
              sheetId={sheetId}
            />
          ) : null}
        </div>
      </div>
    </dialog>
  );
}

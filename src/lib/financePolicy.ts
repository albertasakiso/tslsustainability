/**
 * TSL Sustainability & TSL Academy — Finance, Ghana GRA Tax, Refund Policy
 * & Payment Challenge Shared Pure Utilities
 *
 * Zero external runtime dependencies — safe for both browser React components
 * and Node/Vercel/Netlify serverless API handlers.
 */

import type {
  CreditNotePolicyTier,
  CreditNoteStatus,
  PaymentChallengePriority,
  PaymentChallengeStatus,
  PaymentChallengeType,
} from './database.types';

/* ----------------------------------------------------------------------------
 * 1. Ghana GRA Statutory Levies & VAT Configuration + Calculator
 * ---------------------------------------------------------------------------- */

export interface TaxConfig {
  enabled: boolean;
  vat_rate: number;
  nhil_rate: number;
  getfund_rate: number;
  covid_levy_rate: number;
  tax_inclusive: boolean;
  label: string;
}

export interface GhanaTaxBreakdown {
  enabled: boolean;
  tax_inclusive: boolean;
  label: string;
  base_amount: number;
  nhil_rate: number;
  nhil_amount: number;
  getfund_rate: number;
  getfund_amount: number;
  covid_levy_rate: number;
  covid_levy_amount: number;
  levies_total: number;
  vat_taxable_base: number;
  vat_rate: number;
  vat_amount: number;
  total_tax: number;
  effective_tax_rate: number;
  gross_total: number;
}

export const DEFAULT_TAX_CONFIG: TaxConfig = {
  enabled: false,
  vat_rate: 15,
  nhil_rate: 2.5,
  getfund_rate: 2.5,
  covid_levy_rate: 1,
  tax_inclusive: false,
  label: 'Ghana GRA VAT & Statutory Levies',
};

export const DEFAULT_FX_USD_RATE = 15.0;

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function clampRate(val: unknown, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 100) return fallback;
  return num;
}

export function parseTaxConfig(raw: unknown): TaxConfig {
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { ...DEFAULT_TAX_CONFIG };
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ...DEFAULT_TAX_CONFIG };
  }
  const rec = candidate as Record<string, unknown>;
  return {
    enabled: typeof rec.enabled === 'boolean' ? rec.enabled : DEFAULT_TAX_CONFIG.enabled,
    vat_rate: clampRate(rec.vat_rate, DEFAULT_TAX_CONFIG.vat_rate),
    nhil_rate: clampRate(rec.nhil_rate, DEFAULT_TAX_CONFIG.nhil_rate),
    getfund_rate: clampRate(rec.getfund_rate, DEFAULT_TAX_CONFIG.getfund_rate),
    covid_levy_rate: clampRate(rec.covid_levy_rate, DEFAULT_TAX_CONFIG.covid_levy_rate),
    tax_inclusive:
      typeof rec.tax_inclusive === 'boolean'
        ? rec.tax_inclusive
        : DEFAULT_TAX_CONFIG.tax_inclusive,
    label:
      typeof rec.label === 'string' && rec.label.trim().length > 0
        ? rec.label.trim()
        : DEFAULT_TAX_CONFIG.label,
  };
}

/**
 * Calculates Ghana Revenue Authority (GRA) statutory levies and VAT breakdown.
 *
 * Under Ghana's GRA Value Added Tax regime:
 *   1. Straight levies apply to the net supply value (Base):
 *      - NHIL (2.5%), GETFund (2.5%), COVID-19 Health Recovery Levy (1.0%) -> 6.0% combined.
 *   2. Standard VAT (15%) applies to the levy-inclusive taxable value:
 *      - VAT Taxable Base = Base + NHIL + GETFund + COVID Levy
 *      - VAT = 15% of VAT Taxable Base (15.9% of Base -> 21.9% total effective tax rate).
 *
 * Supports both tax-exclusive (add taxes onto net base) and tax-inclusive (back-calculate
 * net base and statutory components from gross price without rounding drift).
 */
export function calculateGhanaGraTax(
  amount: number,
  config?: Partial<TaxConfig> | null
): GhanaTaxBreakdown {
  const cfg = parseTaxConfig({ ...DEFAULT_TAX_CONFIG, ...(config ?? {}) });
  const safeAmount = round2(Math.max(0, Number.isFinite(amount) ? amount : 0));

  if (!cfg.enabled || safeAmount <= 0) {
    return {
      enabled: cfg.enabled,
      tax_inclusive: cfg.tax_inclusive,
      label: cfg.label,
      base_amount: safeAmount,
      nhil_rate: cfg.nhil_rate,
      nhil_amount: 0,
      getfund_rate: cfg.getfund_rate,
      getfund_amount: 0,
      covid_levy_rate: cfg.covid_levy_rate,
      covid_levy_amount: 0,
      levies_total: 0,
      vat_taxable_base: safeAmount,
      vat_rate: cfg.vat_rate,
      vat_amount: 0,
      total_tax: 0,
      effective_tax_rate: 0,
      gross_total: safeAmount,
    };
  }

  const straightLevyRate = (cfg.nhil_rate + cfg.getfund_rate + cfg.covid_levy_rate) / 100;
  const vatRateDecimal = cfg.vat_rate / 100;
  const combinedMultiplier = (1 + straightLevyRate) * (1 + vatRateDecimal);
  const effectiveTaxRate = round2((combinedMultiplier - 1) * 100);

  if (cfg.tax_inclusive) {
    const baseAmount = round2(safeAmount / combinedMultiplier);
    const nhilAmount = round2(baseAmount * (cfg.nhil_rate / 100));
    const getfundAmount = round2(baseAmount * (cfg.getfund_rate / 100));
    const covidAmount = round2(baseAmount * (cfg.covid_levy_rate / 100));
    const leviesTotal = round2(nhilAmount + getfundAmount + covidAmount);
    const vatTaxableBase = round2(baseAmount + leviesTotal);
    const vatAmount = round2(Math.max(0, safeAmount - vatTaxableBase));
    const totalTax = round2(leviesTotal + vatAmount);

    return {
      enabled: true,
      tax_inclusive: true,
      label: cfg.label,
      base_amount: baseAmount,
      nhil_rate: cfg.nhil_rate,
      nhil_amount: nhilAmount,
      getfund_rate: cfg.getfund_rate,
      getfund_amount: getfundAmount,
      covid_levy_rate: cfg.covid_levy_rate,
      covid_levy_amount: covidAmount,
      levies_total: leviesTotal,
      vat_taxable_base: vatTaxableBase,
      vat_rate: cfg.vat_rate,
      vat_amount: vatAmount,
      total_tax: totalTax,
      effective_tax_rate: effectiveTaxRate,
      gross_total: safeAmount,
    };
  }

  const baseAmount = safeAmount;
  const nhilAmount = round2(baseAmount * (cfg.nhil_rate / 100));
  const getfundAmount = round2(baseAmount * (cfg.getfund_rate / 100));
  const covidAmount = round2(baseAmount * (cfg.covid_levy_rate / 100));
  const leviesTotal = round2(nhilAmount + getfundAmount + covidAmount);
  const vatTaxableBase = round2(baseAmount + leviesTotal);
  const vatAmount = round2(vatTaxableBase * vatRateDecimal);
  const totalTax = round2(leviesTotal + vatAmount);
  const grossTotal = round2(baseAmount + totalTax);

  return {
    enabled: true,
    tax_inclusive: false,
    label: cfg.label,
    base_amount: baseAmount,
    nhil_rate: cfg.nhil_rate,
    nhil_amount: nhilAmount,
    getfund_rate: cfg.getfund_rate,
    getfund_amount: getfundAmount,
    covid_levy_rate: cfg.covid_levy_rate,
    covid_levy_amount: covidAmount,
    levies_total: leviesTotal,
    vat_taxable_base: vatTaxableBase,
    vat_rate: cfg.vat_rate,
    vat_amount: vatAmount,
    total_tax: totalTax,
    effective_tax_rate: effectiveTaxRate,
    gross_total: grossTotal,
  };
}

/* ----------------------------------------------------------------------------
 * 2. Refund & Payment Dispute Policy Configuration + Eligibility Evaluator
 * ---------------------------------------------------------------------------- */

export interface RefundPolicyConfig {
  full_refund_days_before: number;
  partial_refund_days_before: number;
  partial_refund_percent: number;
  allow_delegate_substitution: boolean;
  allow_credit_transfer_months: number;
  deducted_not_reflected_sla_hours: number;
  refund_processing_business_days: string;
  policy_summary: string;
  dispute_contact_email: string;
  dispute_contact_phone: string;
}

export const DEFAULT_REFUND_POLICY_CONFIG: RefundPolicyConfig = {
  full_refund_days_before: 14,
  partial_refund_days_before: 7,
  partial_refund_percent: 50,
  allow_delegate_substitution: true,
  allow_credit_transfer_months: 12,
  deducted_not_reflected_sla_hours: 48,
  refund_processing_business_days: '5–10 business days',
  policy_summary:
    'Full refund (100%) for written cancellations 14+ calendar days prior to event start; 50% refund for cancellations 7–13 days prior; within 7 days delegates may substitute a colleague at no cost or transfer 100% credit to any TSL Academy cohort within 12 months. Payments deducted by MoMo, card, or bank transfer that do not reflect automatically are investigated and reconciled within 24–48 business hours upon submission of a Payment Challenge reference; approved refunds settle within 5–10 business days via the original payment rail.',
  dispute_contact_email: 'info@tslsustainability.com',
  dispute_contact_phone: '+233 244 641 447',
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function parseRefundPolicyConfig(raw: unknown): RefundPolicyConfig {
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { ...DEFAULT_REFUND_POLICY_CONFIG };
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ...DEFAULT_REFUND_POLICY_CONFIG };
  }
  const rec = candidate as Record<string, unknown>;
  const fullDays = clampInt(
    rec.full_refund_days_before,
    0,
    365,
    DEFAULT_REFUND_POLICY_CONFIG.full_refund_days_before
  );
  const partialDays = clampInt(
    rec.partial_refund_days_before,
    0,
    fullDays,
    Math.min(DEFAULT_REFUND_POLICY_CONFIG.partial_refund_days_before, fullDays)
  );
  return {
    full_refund_days_before: fullDays,
    partial_refund_days_before: partialDays,
    partial_refund_percent: clampInt(
      rec.partial_refund_percent,
      0,
      100,
      DEFAULT_REFUND_POLICY_CONFIG.partial_refund_percent
    ),
    allow_delegate_substitution:
      typeof rec.allow_delegate_substitution === 'boolean'
        ? rec.allow_delegate_substitution
        : DEFAULT_REFUND_POLICY_CONFIG.allow_delegate_substitution,
    allow_credit_transfer_months: clampInt(
      rec.allow_credit_transfer_months,
      0,
      36,
      DEFAULT_REFUND_POLICY_CONFIG.allow_credit_transfer_months
    ),
    deducted_not_reflected_sla_hours: clampInt(
      rec.deducted_not_reflected_sla_hours,
      1,
      240,
      DEFAULT_REFUND_POLICY_CONFIG.deducted_not_reflected_sla_hours
    ),
    refund_processing_business_days:
      typeof rec.refund_processing_business_days === 'string' &&
      rec.refund_processing_business_days.trim().length > 0
        ? rec.refund_processing_business_days.trim()
        : DEFAULT_REFUND_POLICY_CONFIG.refund_processing_business_days,
    policy_summary:
      typeof rec.policy_summary === 'string' && rec.policy_summary.trim().length > 0
        ? rec.policy_summary.trim()
        : DEFAULT_REFUND_POLICY_CONFIG.policy_summary,
    dispute_contact_email:
      typeof rec.dispute_contact_email === 'string' &&
      rec.dispute_contact_email.trim().length > 0
        ? rec.dispute_contact_email.trim()
        : DEFAULT_REFUND_POLICY_CONFIG.dispute_contact_email,
    dispute_contact_phone:
      typeof rec.dispute_contact_phone === 'string' &&
      rec.dispute_contact_phone.trim().length > 0
        ? rec.dispute_contact_phone.trim()
        : DEFAULT_REFUND_POLICY_CONFIG.dispute_contact_phone,
  };
}

export interface RefundEligibilityResult {
  tier: 'full_refund' | 'partial_refund' | 'credit_or_substitution_only';
  suggested_policy_tier: CreditNotePolicyTier;
  refund_percent: number;
  refundable_amount: number;
  days_until_event: number;
  label: string;
  explanation: string;
}

/**
 * Evaluates standard cancellation refund eligibility against TSL's configured
 * Refund & Payment Dispute Policy. (Duplicate charges, deducted-not-reflected
 * debits, and TSL-cancelled events always qualify for 100% reconciliation/refund.)
 */
export function evaluateRefundEligibility(
  eventStartDate: string | Date,
  amountPaid: number,
  policy?: Partial<RefundPolicyConfig> | null,
  referenceDate: Date = new Date()
): RefundEligibilityResult {
  const cfg = parseRefundPolicyConfig({ ...DEFAULT_REFUND_POLICY_CONFIG, ...(policy ?? {}) });
  const startMs =
    eventStartDate instanceof Date ? eventStartDate.getTime() : Date.parse(eventStartDate);
  const safePaid = round2(Math.max(0, Number.isFinite(amountPaid) ? amountPaid : 0));
  const daysUntil = Number.isFinite(startMs)
    ? Math.floor((startMs - referenceDate.getTime()) / 86_400_000)
    : 0;

  if (daysUntil >= cfg.full_refund_days_before) {
    return {
      tier: 'full_refund',
      suggested_policy_tier: 'full_refund',
      refund_percent: 100,
      refundable_amount: safePaid,
      days_until_event: daysUntil,
      label: 'Full Refund Eligible (100%)',
      explanation: `Cancellation is ${daysUntil} calendar day(s) before event start (${cfg.full_refund_days_before}+ days threshold). Eligible for a 100% refund within ${cfg.refund_processing_business_days}.`,
    };
  }

  if (daysUntil >= cfg.partial_refund_days_before) {
    const pct = cfg.partial_refund_percent;
    return {
      tier: 'partial_refund',
      suggested_policy_tier: 'partial_refund',
      refund_percent: pct,
      refundable_amount: round2(safePaid * (pct / 100)),
      days_until_event: daysUntil,
      label: `Partial Refund Eligible (${pct}%)`,
      explanation: `Cancellation is ${daysUntil} calendar day(s) before event start (${cfg.partial_refund_days_before}–${Math.max(cfg.full_refund_days_before - 1, cfg.partial_refund_days_before)} days window). Eligible for a ${pct}% refund or 100% cohort credit transfer.`,
    };
  }

  const options: string[] = [];
  if (cfg.allow_delegate_substitution) {
    options.push('substitute a colleague at no extra cost');
  }
  if (cfg.allow_credit_transfer_months > 0) {
    options.push(
      `transfer 100% credit to any TSL Academy cohort within ${cfg.allow_credit_transfer_months} months`
    );
  }
  const altText =
    options.length > 0
      ? `Delegates may ${options.join(' or ')}.`
      : 'Contact the TSL Finance Desk for goodwill review.';

  return {
    tier: 'credit_or_substitution_only',
    suggested_policy_tier: 'goodwill',
    refund_percent: 0,
    refundable_amount: 0,
    days_until_event: daysUntil,
    label: 'Substitution or Cohort Credit Transfer',
    explanation: `Within ${cfg.partial_refund_days_before} calendar days of event start. Standard cash refunds do not apply, however ${altText}`,
  };
}

/* ----------------------------------------------------------------------------
 * 3. Indicative Multi-Currency Conversion (GHS <-> USD)
 * ---------------------------------------------------------------------------- */

export function convertGhsToUsd(
  amountGhs: number,
  fxUsdRate: number | null | undefined = DEFAULT_FX_USD_RATE
): number {
  const rate =
    typeof fxUsdRate === 'number' && Number.isFinite(fxUsdRate) && fxUsdRate > 0
      ? fxUsdRate
      : DEFAULT_FX_USD_RATE;
  if (!Number.isFinite(amountGhs) || amountGhs <= 0) return 0;
  return round2(amountGhs / rate);
}

export function formatDualCurrency(
  amount: number,
  currency = 'GHS',
  fxUsdRate: number | null | undefined = DEFAULT_FX_USD_RATE
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const upper = (currency || 'GHS').toUpperCase();
  const formattedPrimary = `${upper} ${safe.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  if (upper !== 'GHS' || safe <= 0) return formattedPrimary;
  const usd = convertGhsToUsd(safe, fxUsdRate);
  return `${formattedPrimary} (~USD ${usd.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })})`;
}

/* ----------------------------------------------------------------------------
 * 4. Payment Challenge & Credit Note Enums, Labels & UI Tone Metadata
 * ---------------------------------------------------------------------------- */

export type PolicyBadgeTone = 'amber' | 'sky' | 'indigo' | 'emerald' | 'rose' | 'slate';

export const PAYMENT_CHALLENGE_TYPES: readonly PaymentChallengeType[] = [
  'deducted_not_reflected',
  'duplicate_charge',
  'refund_request',
  'partial_mismatch',
  'wrong_amount',
  'bank_transfer_uncredited',
  'chargeback_dispute',
  'other',
] as const;

export const PAYMENT_CHALLENGE_TYPE_LABELS: Record<
  PaymentChallengeType,
  {
    label: string;
    shortLabel: string;
    description: string;
    defaultPriority: PaymentChallengePriority;
  }
> = {
  deducted_not_reflected: {
    label: 'Payment Deducted — Not Reflected',
    shortLabel: 'Deducted / Unreflected',
    description:
      'MoMo, card, or bank transfer was debited from your account, but registration still shows Pending.',
    defaultPriority: 'urgent',
  },
  duplicate_charge: {
    label: 'Duplicate Charge / Double Debit',
    shortLabel: 'Duplicate Charge',
    description:
      'Charged twice for the same workshop registration or corporate cohort invoice.',
    defaultPriority: 'urgent',
  },
  refund_request: {
    label: 'Cancellation & Refund Request',
    shortLabel: 'Refund Request',
    description:
      'Written cancellation or cohort withdrawal requesting a policy refund, credit note, or substitution.',
    defaultPriority: 'normal',
  },
  partial_mismatch: {
    label: 'Partial Payment / Balance Mismatch',
    shortLabel: 'Balance Mismatch',
    description:
      'An installment or corporate part-payment was remitted but the invoice balance does not match.',
    defaultPriority: 'high',
  },
  wrong_amount: {
    label: 'Incorrect Amount Charged or Invoiced',
    shortLabel: 'Wrong Amount',
    description:
      'Early-bird rate, group discount, promo voucher, or GRA tax amount appears incorrect.',
    defaultPriority: 'high',
  },
  bank_transfer_uncredited: {
    label: 'Bank Transfer / EFT Proof Uncredited',
    shortLabel: 'Bank Transfer Uncredited',
    description:
      'Direct bank transfer or corporate cheque remittance has been paid and needs finance allocation.',
    defaultPriority: 'high',
  },
  chargeback_dispute: {
    label: 'Card / Gateway Chargeback Dispute',
    shortLabel: 'Chargeback Dispute',
    description:
      'Formal bank or payment gateway dispute requiring transaction verification and evidence response.',
    defaultPriority: 'urgent',
  },
  other: {
    label: 'Other Billing or Payment Inquiry',
    shortLabel: 'Other Billing',
    description:
      'Any other invoice, withholding tax, receipt, or payment reconciliation question.',
    defaultPriority: 'normal',
  },
};

export const PAYMENT_CHALLENGE_STATUSES: readonly PaymentChallengeStatus[] = [
  'open',
  'investigating',
  'awaiting_gateway',
  'approved_for_refund',
  'reconciled_paid',
  'refunded',
  'rejected',
  'closed',
] as const;

export const PAYMENT_CHALLENGE_STATUS_META: Record<
  PaymentChallengeStatus,
  {
    label: string;
    tone: PolicyBadgeTone;
    isTerminal: boolean;
  }
> = {
  open: { label: 'Open', tone: 'amber', isTerminal: false },
  investigating: { label: 'Investigating', tone: 'sky', isTerminal: false },
  awaiting_gateway: { label: 'Awaiting Gateway', tone: 'indigo', isTerminal: false },
  approved_for_refund: { label: 'Approved for Refund', tone: 'indigo', isTerminal: false },
  reconciled_paid: { label: 'Reconciled as Paid', tone: 'emerald', isTerminal: true },
  refunded: { label: 'Refunded', tone: 'emerald', isTerminal: true },
  rejected: { label: 'Declined', tone: 'rose', isTerminal: true },
  closed: { label: 'Closed', tone: 'slate', isTerminal: true },
};

export const PAYMENT_CHALLENGE_PRIORITY_META: Record<
  PaymentChallengePriority,
  {
    label: string;
    tone: 'slate' | 'amber' | 'rose';
  }
> = {
  normal: { label: 'Normal', tone: 'slate' },
  high: { label: 'High', tone: 'amber' },
  urgent: { label: 'Urgent', tone: 'rose' },
};

export const CREDIT_NOTE_POLICY_TIERS: readonly CreditNotePolicyTier[] = [
  'full_refund',
  'partial_refund',
  'duplicate_charge',
  'deducted_not_reflected',
  'event_cancelled',
  'goodwill',
  'other',
] as const;

export const CREDIT_NOTE_POLICY_TIER_LABELS: Record<CreditNotePolicyTier, string> = {
  full_refund: 'Full Refund (14+ Days Notice)',
  partial_refund: 'Partial Refund (7–13 Days Notice)',
  duplicate_charge: 'Duplicate Charge Reversal (100%)',
  deducted_not_reflected: 'Deducted & Unreflected Settlement (100%)',
  event_cancelled: 'Event Cancelled / Rescheduled (100%)',
  goodwill: 'Executive Goodwill Adjustment',
  other: 'Other Authorized Adjustment',
};

export const CREDIT_NOTE_STATUS_META: Record<
  CreditNoteStatus,
  {
    label: string;
    tone: 'slate' | 'sky' | 'emerald' | 'rose';
  }
> = {
  draft: { label: 'Draft', tone: 'slate' },
  issued: { label: 'Issued', tone: 'sky' },
  refunded: { label: 'Refunded', tone: 'emerald' },
  void: { label: 'Void', tone: 'rose' },
};

export type {
  CreditNotePolicyTier,
  CreditNoteStatus,
  PaymentChallengePriority,
  PaymentChallengeStatus,
  PaymentChallengeType,
};

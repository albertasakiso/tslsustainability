/**
 * TSL Sustainability & TSL Academy — Institutional Document Branding,
 * Certificate Co-Branding Guardrails, Multi-Currency Settlement Accounts,
 * Badge Role Themes & Newsletter Sponsor Snapshot Utilities.
 *
 * Pure TypeScript + `mediaDefaults.ts` constants ONLY — zero browser-only or
 * Node-only dependencies so both React components and serverless APIs share
 * identical validation caps and trust guardrails.
 */

import { TSL_STORAGE_PUBLIC_BASE } from './mediaDefaults';

/* ----------------------------------------------------------------------------
 * 1. Institutional Branding Caps & Trusted Storage URL Guardrail
 * ---------------------------------------------------------------------------- */

export const MAX_CERT_HEADER_CO_ISSUERS = 2;
export const MAX_CERT_FOOTER_SPONSORS = 6;
export const MAX_BADGE_SPONSORS = 5;

const CANONICAL_TSL_STORAGE_PREFIX =
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/';

const CONFIGURED_TSL_STORAGE_PREFIX = `${TSL_STORAGE_PUBLIC_BASE.replace(/\/+$/, '')}/`;

function parseJsonObject(raw: unknown): Record<string, unknown> | null {
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  return candidate as Record<string, unknown>;
}

function cleanText(val: unknown, fallback = '', maxLen = 300): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function cleanOptionalText(val: unknown, maxLen = 300): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function sanitizeHttpLink(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject non-URLs, javascript:, data:, etc.
  }
  return null;
}

/**
 * Strictly validates that an image/asset URL belongs to TSL Sustainability's
 * trusted Supabase Storage `tsl-media` bucket or a safe same-origin static path
 * (`/assets/...`, `/brand/...`). Blocks all external hotlinks, protocol-relative
 * URLs (`//...`), `javascript:`, `data:`, `blob:`, and path traversal (`..`).
 */
export function isTrustedTslStorageUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1024) return false;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return false;

  // Allow safe same-origin static paths (must start with single `/`, never `//`)
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..') || trimmed.includes('\\')) {
      return false;
    }
    return trimmed.length >= 2;
  }

  // Strictly validate absolute HTTPS URLs against TSL Supabase Storage prefix
  const lower = trimmed.toLowerCase();
  if (
    !lower.startsWith(CANONICAL_TSL_STORAGE_PREFIX.toLowerCase()) &&
    !lower.startsWith(CONFIGURED_TSL_STORAGE_PREFIX.toLowerCase())
  ) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) return false;
    const prefixPath = '/storage/v1/object/public/tsl-media/';
    if (!parsed.pathname.startsWith(prefixPath)) return false;
    const objectPart = parsed.pathname.slice(prefixPath.length);
    return objectPart.length > 0 && !objectPart.startsWith('/');
  } catch {
    return false;
  }
}

export function sanitizeTrustedStorageUrl(url: string | null | undefined): string | null {
  if (!isTrustedTslStorageUrl(url)) return null;
  return (url as string).trim();
}

/* ----------------------------------------------------------------------------
 * 2. Institutional Certificate Co-Branding, Fonts, Stamp & Validity Helpers
 * ---------------------------------------------------------------------------- */

export type CertificateFontPairing =
  | 'institutional_serif'
  | 'executive_sans'
  | 'academic_classic';

export type CertificateStampMode = 'svg_seal' | 'uploaded_stamp' | 'none';

export type CertificateLogoSize = 'compact' | 'standard' | 'prominent';

export const CERTIFICATE_FONT_PAIRINGS: readonly CertificateFontPairing[] = [
  'institutional_serif',
  'executive_sans',
  'academic_classic',
] as const;

export const CERTIFICATE_STAMP_MODES: readonly CertificateStampMode[] = [
  'svg_seal',
  'uploaded_stamp',
  'none',
] as const;

export const CERTIFICATE_LOGO_SIZES: readonly CertificateLogoSize[] = [
  'compact',
  'standard',
  'prominent',
] as const;

export interface CertificatePartnerLogoItem {
  partner_id: string | null;
  slug: string | null;
  name: string;
  role_label: string | null;
  logo_url: string;
  category: string | null;
}

export interface CertificatePartnerBrandingConfig {
  header_co_issuers: CertificatePartnerLogoItem[];
  client_co_brand: CertificatePartnerLogoItem | null;
  footer_label: string;
  footer_sponsors: CertificatePartnerLogoItem[];
  logo_size: CertificateLogoSize;
  monochrome_sponsors: boolean;
  auto_inherit_event_partners: boolean;
}

export const DEFAULT_PARTNER_BRANDING_CONFIG: CertificatePartnerBrandingConfig = {
  header_co_issuers: [],
  client_co_brand: null,
  footer_label: 'In Partnership With',
  footer_sponsors: [],
  logo_size: 'standard',
  monochrome_sponsors: false,
  auto_inherit_event_partners: false,
};

function normalizePartnerLogoItem(raw: unknown): CertificatePartnerLogoItem | null {
  const rec = parseJsonObject(raw);
  if (!rec) return null;
  const logoUrl = sanitizeTrustedStorageUrl(
    typeof rec.logo_url === 'string' ? rec.logo_url : null
  );
  const name = cleanText(rec.name, '', 160);
  if (!logoUrl || !name) return null;
  return {
    partner_id: cleanOptionalText(rec.partner_id, 64),
    slug: cleanOptionalText(rec.slug, 120),
    name,
    role_label: cleanOptionalText(rec.role_label, 80),
    logo_url: logoUrl,
    category: cleanOptionalText(rec.category, 64),
  };
}

function normalizePartnerLogoList(
  raw: unknown,
  maxItems: number
): CertificatePartnerLogoItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CertificatePartnerLogoItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (out.length >= maxItems) break;
    const item = normalizePartnerLogoItem(entry);
    if (!item) continue;
    const dedupKey = (item.partner_id || item.slug || item.name).toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(item);
  }
  return out;
}

/**
 * Normalizes `certificate_templates.partner_branding_config` JSON while strictly
 * enforcing visual governance caps (max 2 header co-issuers, max 1 client co-brand,
 * max 6 footer sponsors) and stripping any untrusted external hotlink URL.
 */
export function normalizePartnerBrandingConfig(
  raw: unknown
): CertificatePartnerBrandingConfig {
  const rec = parseJsonObject(raw);
  if (!rec) {
    return {
      ...DEFAULT_PARTNER_BRANDING_CONFIG,
      header_co_issuers: [],
      footer_sponsors: [],
    };
  }

  const rawSize = typeof rec.logo_size === 'string' ? rec.logo_size.trim() : '';
  const logoSize: CertificateLogoSize = CERTIFICATE_LOGO_SIZES.includes(
    rawSize as CertificateLogoSize
  )
    ? (rawSize as CertificateLogoSize)
    : DEFAULT_PARTNER_BRANDING_CONFIG.logo_size;

  return {
    header_co_issuers: normalizePartnerLogoList(
      rec.header_co_issuers,
      MAX_CERT_HEADER_CO_ISSUERS
    ),
    client_co_brand: normalizePartnerLogoItem(rec.client_co_brand),
    footer_label: cleanText(
      rec.footer_label,
      DEFAULT_PARTNER_BRANDING_CONFIG.footer_label,
      80
    ),
    footer_sponsors: normalizePartnerLogoList(
      rec.footer_sponsors,
      MAX_CERT_FOOTER_SPONSORS
    ),
    logo_size: logoSize,
    monochrome_sponsors:
      typeof rec.monochrome_sponsors === 'boolean'
        ? rec.monochrome_sponsors
        : DEFAULT_PARTNER_BRANDING_CONFIG.monochrome_sponsors,
    auto_inherit_event_partners:
      typeof rec.auto_inherit_event_partners === 'boolean'
        ? rec.auto_inherit_event_partners
        : DEFAULT_PARTNER_BRANDING_CONFIG.auto_inherit_event_partners,
  };
}

export function normalizeCertificateFontPairing(raw: unknown): CertificateFontPairing {
  if (
    typeof raw === 'string' &&
    CERTIFICATE_FONT_PAIRINGS.includes(raw.trim() as CertificateFontPairing)
  ) {
    return raw.trim() as CertificateFontPairing;
  }
  return 'institutional_serif';
}

export function normalizeCertificateStampMode(raw: unknown): CertificateStampMode {
  if (
    typeof raw === 'string' &&
    CERTIFICATE_STAMP_MODES.includes(raw.trim() as CertificateStampMode)
  ) {
    return raw.trim() as CertificateStampMode;
  }
  return 'svg_seal';
}

export function normalizeWatermarkOpacity(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 0.05;
  const clamped = Math.min(0.12, Math.max(0.02, num));
  return Math.round(clamped * 100) / 100;
}

/**
 * Computes an ISO `YYYY-MM-DD` certificate renewal/expiry date from an issue date
 * and `validityYears` (1..20). Returns `null` when certificates do not expire.
 */
export function computeCertificateValidUntil(
  issueDateIso: string | Date | null | undefined,
  validityYears: number | null | undefined
): string | null {
  if (validityYears === null || validityYears === undefined) return null;
  const years = Math.floor(Number(validityYears));
  if (!Number.isFinite(years) || years < 1 || years > 20) return null;

  const base =
    issueDateIso instanceof Date
      ? issueDateIso
      : typeof issueDateIso === 'string' && issueDateIso.trim()
        ? new Date(issueDateIso.trim())
        : new Date();

  if (!Number.isFinite(base.getTime())) return null;

  const year = base.getUTCFullYear() + years;
  const month = base.getUTCMonth();
  const day = base.getUTCDate();
  // Safely clamp leap-day (Feb 29 -> Feb 28 in non-leap target years)
  const maxDayInTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const target = new Date(Date.UTC(year, month, Math.min(day, maxDayInTargetMonth)));
  return target.toISOString().slice(0, 10);
}

/* ----------------------------------------------------------------------------
 * 3. Multi-Currency Settlement Accounts & Official Invoice Stamps
 * ---------------------------------------------------------------------------- */

export interface SettlementAccountItem {
  id: string;
  currency: string;
  label: string;
  bank_name: string;
  branch: string;
  account_name: string;
  account_number: string;
  swift_code: string;
  momo_network: string;
  momo_number: string;
  momo_merchant_id: string;
  is_default: boolean;
}

export interface InvoiceStampsConfig {
  show_status_stamp: boolean;
  paid_label: string;
  proforma_label: string;
  approved_po_label: string;
  footer_terms_proforma: string;
  footer_terms_tax: string;
  footer_terms_po: string;
}

export interface SettlementAccountsConfig {
  accounts: SettlementAccountItem[];
  stamps: InvoiceStampsConfig;
}

export const DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG: SettlementAccountsConfig = {
  accounts: [
    {
      id: 'ghs-primary',
      currency: 'GHS',
      label: 'Primary Ghana Cedis Settlement Account',
      bank_name: 'TSL Sustainability Corporate Bank Account',
      branch: 'Accra, Ghana',
      account_name: 'TSL Sustainability Ltd',
      account_number: 'Provided on official bank settlement instruction',
      swift_code: '',
      momo_network: 'MTN MoMo',
      momo_number: '',
      momo_merchant_id: '',
      is_default: true,
    },
    {
      id: 'usd-domiciliary',
      currency: 'USD',
      label: 'USD Domiciliary Account (International Transfers)',
      bank_name: 'TSL Sustainability USD Domiciliary Account',
      branch: 'Accra, Ghana',
      account_name: 'TSL Sustainability Ltd',
      account_number: 'Provided on official USD wire instruction',
      swift_code: '',
      momo_network: '',
      momo_number: '',
      momo_merchant_id: '',
      is_default: true,
    },
  ],
  stamps: {
    show_status_stamp: true,
    paid_label: 'PAID',
    proforma_label: 'PROFORMA INVOICE',
    approved_po_label: 'APPROVED CORPORATE PO',
    footer_terms_proforma:
      'Proforma invoice valid for 14 days. Seats are confirmed upon settlement or approved Corporate Purchase Order.',
    footer_terms_tax:
      'Official Tax Invoice issued by TSL Sustainability Ltd. Retain for corporate audit and CPD reimbursement.',
    footer_terms_po:
      'Issued under approved Corporate Purchase Order terms. Settle by the stated Net due date referencing this invoice number.',
  },
};

function normalizeSettlementAccountItem(
  raw: unknown,
  idx: number
): SettlementAccountItem | null {
  const rec = parseJsonObject(raw);
  if (!rec) return null;
  const currency = cleanText(rec.currency, 'GHS', 8).toUpperCase();
  const label = cleanText(rec.label, `${currency} Settlement Account`, 140);
  const id = cleanText(rec.id, `${currency.toLowerCase()}-${idx + 1}`, 64);
  return {
    id,
    currency,
    label,
    bank_name: cleanText(rec.bank_name, '', 160),
    branch: cleanText(rec.branch, '', 120),
    account_name: cleanText(rec.account_name, 'TSL Sustainability Ltd', 160),
    account_number: cleanText(rec.account_number, '', 120),
    swift_code: cleanText(rec.swift_code, '', 32).toUpperCase(),
    momo_network: cleanText(rec.momo_network, '', 64),
    momo_number: cleanText(rec.momo_number, '', 48),
    momo_merchant_id: cleanText(rec.momo_merchant_id, '', 64),
    is_default: Boolean(rec.is_default),
  };
}

export function normalizeSettlementAccountsConfig(
  raw: unknown
): SettlementAccountsConfig {
  const rec = parseJsonObject(raw);
  if (!rec) {
    return {
      accounts: DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG.accounts.map((a) => ({ ...a })),
      stamps: { ...DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG.stamps },
    };
  }

  const rawAccounts = Array.isArray(rec.accounts) ? rec.accounts : [];
  const normalizedAccounts: SettlementAccountItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawAccounts.length && normalizedAccounts.length < 12; i += 1) {
    const item = normalizeSettlementAccountItem(rawAccounts[i], i);
    if (!item || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    normalizedAccounts.push(item);
  }

  const accounts =
    normalizedAccounts.length > 0
      ? normalizedAccounts
      : DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG.accounts.map((a) => ({ ...a }));

  const rawStamps = parseJsonObject(rec.stamps);
  const defStamps = DEFAULT_SETTLEMENT_ACCOUNTS_CONFIG.stamps;
  const stamps: InvoiceStampsConfig = {
    show_status_stamp:
      typeof rawStamps?.show_status_stamp === 'boolean'
        ? rawStamps.show_status_stamp
        : defStamps.show_status_stamp,
    paid_label: cleanText(rawStamps?.paid_label, defStamps.paid_label, 48),
    proforma_label: cleanText(rawStamps?.proforma_label, defStamps.proforma_label, 48),
    approved_po_label: cleanText(
      rawStamps?.approved_po_label,
      defStamps.approved_po_label,
      48
    ),
    footer_terms_proforma: cleanText(
      rawStamps?.footer_terms_proforma,
      defStamps.footer_terms_proforma,
      500
    ),
    footer_terms_tax: cleanText(
      rawStamps?.footer_terms_tax,
      defStamps.footer_terms_tax,
      500
    ),
    footer_terms_po: cleanText(
      rawStamps?.footer_terms_po,
      defStamps.footer_terms_po,
      500
    ),
  };

  return { accounts, stamps };
}

/**
 * Selects the matching bank / MoMo settlement account for an invoice currency
 * (e.g. `GHS`, `USD`, `EUR`, `GBP`), preferring `is_default === true` for that currency.
 */
export function resolveSettlementAccountForCurrency(
  config: SettlementAccountsConfig | unknown,
  currency?: string | null
): SettlementAccountItem {
  const normalized = normalizeSettlementAccountsConfig(config);
  const targetCurrency = (currency || 'GHS').trim().toUpperCase();

  const exactDefault = normalized.accounts.find(
    (a) => a.currency.toUpperCase() === targetCurrency && a.is_default
  );
  if (exactDefault) return exactDefault;

  const exactFirst = normalized.accounts.find(
    (a) => a.currency.toUpperCase() === targetCurrency
  );
  if (exactFirst) return exactFirst;

  const fallbackDefault = normalized.accounts.find((a) => a.is_default);
  return fallbackDefault ?? normalized.accounts[0];
}

/* ----------------------------------------------------------------------------
 * 4. Badge Role Colour Themes & Venue Print Preferences
 * ---------------------------------------------------------------------------- */

export type BadgeRoleThemeKey =
  | 'vip_keynote'
  | 'delegate'
  | 'facilitator'
  | 'sponsor'
  | 'media'
  | 'staff';

export const BADGE_ROLE_THEME_KEYS: readonly BadgeRoleThemeKey[] = [
  'vip_keynote',
  'delegate',
  'facilitator',
  'sponsor',
  'media',
  'staff',
] as const;

export interface BadgeRoleTheme {
  label: string;
  header_bg: string;
  accent: string;
  text: string;
}

export interface BadgeBrandingConfig {
  roles: Record<BadgeRoleThemeKey, BadgeRoleTheme>;
  show_meal_session_icons: boolean;
  default_sponsor_strip_enabled: boolean;
}

export const DEFAULT_BADGE_BRANDING_CONFIG: BadgeBrandingConfig = {
  roles: {
    vip_keynote: {
      label: 'VIP / Keynote',
      header_bg: '#92400E',
      accent: '#F59E0B',
      text: '#FFFFFF',
    },
    delegate: {
      label: 'Delegate',
      header_bg: '#024526',
      accent: '#0C6460',
      text: '#FFFFFF',
    },
    facilitator: {
      label: 'Facilitator',
      header_bg: '#0C6460',
      accent: '#14B8A6',
      text: '#FFFFFF',
    },
    sponsor: {
      label: 'Sponsor',
      header_bg: '#153D63',
      accent: '#38BDF8',
      text: '#FFFFFF',
    },
    media: {
      label: 'Media / Press',
      header_bg: '#334155',
      accent: '#94A3B8',
      text: '#FFFFFF',
    },
    staff: {
      label: 'Organiser / Staff',
      header_bg: '#1E293B',
      accent: '#F59E0B',
      text: '#FFFFFF',
    },
  },
  show_meal_session_icons: true,
  default_sponsor_strip_enabled: true,
};

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function cleanHexColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
    return val.trim().toUpperCase();
  }
  return fallback;
}

export function normalizeBadgeBrandingConfig(raw: unknown): BadgeBrandingConfig {
  const rec = parseJsonObject(raw);
  const rawRoles = parseJsonObject(rec?.roles);

  const roles = {} as Record<BadgeRoleThemeKey, BadgeRoleTheme>;
  for (const key of BADGE_ROLE_THEME_KEYS) {
    const def = DEFAULT_BADGE_BRANDING_CONFIG.roles[key];
    const override = parseJsonObject(rawRoles?.[key]);
    roles[key] = {
      label: cleanText(override?.label, def.label, 48),
      header_bg: cleanHexColor(override?.header_bg, def.header_bg),
      accent: cleanHexColor(override?.accent, def.accent),
      text: cleanHexColor(override?.text, def.text),
    };
  }

  return {
    roles,
    show_meal_session_icons:
      typeof rec?.show_meal_session_icons === 'boolean'
        ? rec.show_meal_session_icons
        : DEFAULT_BADGE_BRANDING_CONFIG.show_meal_session_icons,
    default_sponsor_strip_enabled:
      typeof rec?.default_sponsor_strip_enabled === 'boolean'
        ? rec.default_sponsor_strip_enabled
        : DEFAULT_BADGE_BRANDING_CONFIG.default_sponsor_strip_enabled,
  };
}

/**
 * Resolves the institutional badge colour theme for any `registration_attendees.attendee_role`
 * value (`delegate`, `speaker`, `vip`, `sponsor`, `faculty`, `staff`, `media`).
 */
export function resolveBadgeRoleTheme(
  config: BadgeBrandingConfig | unknown,
  attendeeRole?: string | null
): { key: BadgeRoleThemeKey; theme: BadgeRoleTheme } {
  const normalized = normalizeBadgeBrandingConfig(config);
  const raw = (attendeeRole || 'delegate').trim().toLowerCase();

  let key: BadgeRoleThemeKey = 'delegate';
  if (raw === 'vip' || raw === 'speaker' || raw === 'vip_keynote' || raw === 'keynote') {
    key = 'vip_keynote';
  } else if (raw === 'faculty' || raw === 'facilitator' || raw === 'trainer') {
    key = 'facilitator';
  } else if (raw === 'sponsor' || raw === 'partner' || raw === 'exhibitor') {
    key = 'sponsor';
  } else if (raw === 'media' || raw === 'press') {
    key = 'media';
  } else if (raw === 'staff' || raw === 'organiser' || raw === 'organizer' || raw === 'admin') {
    key = 'staff';
  }

  return { key, theme: normalized.roles[key] };
}

/* ----------------------------------------------------------------------------
 * 5. Newsletter Edition Sponsor Spotlight Snapshot
 * ---------------------------------------------------------------------------- */

export interface NewsletterSponsorSnapshot {
  partner_id: string | null;
  slug: string | null;
  name: string;
  category: string | null;
  logo_url: string | null;
  website_url: string | null;
  tagline: string | null;
  cta_label: string | null;
  captured_at: string | null;
}

/**
 * Normalizes `newsletter_issues.sponsor_snapshot` JSON while enforcing
 * `isTrustedTslStorageUrl()` on `logo_url` and `http(s)://` on `website_url`.
 */
export function normalizeNewsletterSponsorSnapshot(
  raw: unknown
): NewsletterSponsorSnapshot | null {
  const rec = parseJsonObject(raw);
  if (!rec) return null;
  const name = cleanText(rec.name, '', 160);
  if (!name) return null;
  return {
    partner_id: cleanOptionalText(rec.partner_id, 64),
    slug: cleanOptionalText(rec.slug, 120),
    name,
    category: cleanOptionalText(rec.category, 64),
    logo_url: sanitizeTrustedStorageUrl(
      typeof rec.logo_url === 'string' ? rec.logo_url : null
    ),
    website_url: sanitizeHttpLink(rec.website_url),
    tagline: cleanOptionalText(rec.tagline, 280),
    cta_label: cleanOptionalText(rec.cta_label, 64),
    captured_at: cleanOptionalText(rec.captured_at, 64),
  };
}

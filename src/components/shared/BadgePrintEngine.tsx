import { useEffect, useId, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { BookOpen, Presentation, Sparkles, Utensils } from 'lucide-react';
import { useOptionalCms } from '../../context/CmsContext';
import {
  DEFAULT_BADGE_BRANDING_CONFIG,
  isTrustedTslStorageUrl,
  MAX_BADGE_SPONSORS,
  normalizeBadgeBrandingConfig,
  resolveBadgeRoleTheme,
  sanitizeTrustedStorageUrl,
  type BadgeBrandingConfig,
  type CertificatePartnerLogoItem,
} from '../../lib/documentBranding';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';

export type BadgePresetStandard =
  | 'cr80_pvc_landscape'
  | 'cr80_pvc_portrait'
  | 'iso_a6_summit'
  | 'thermal_4x6'
  | 'conference_4x3'
  | 'conference_90x125'
  | 'thermal_label_62x100'
  | 'custom';

export type BadgePrintMode = 'thermal_single' | 'pvc_direct' | 'a4_sheet_cropmarks';

export type BadgeRoleKey =
  | 'delegate'
  | 'speaker'
  | 'vip'
  | 'sponsor'
  | 'faculty'
  | 'staff'
  | 'media';

export interface BadgePresetSpec {
  id: BadgePresetStandard;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  orientation: 'landscape' | 'portrait';
  recommendedPrintMode: BadgePrintMode;
  description: string;
  useCase: string;
}

export const BADGE_PRESET_STANDARDS: Record<BadgePresetStandard, BadgePresetSpec> = {
  cr80_pvc_landscape: {
    id: 'cr80_pvc_landscape',
    label: 'ISO 7810 ID-1 PVC Card (Landscape · 85.6 × 53.98 mm)',
    shortLabel: 'CR80 PVC Landscape',
    widthMm: 85.6,
    heightMm: 53.98,
    orientation: 'landscape',
    recommendedPrintMode: 'pvc_direct',
    description: 'Credit-card-sized rigid PVC credential printed on Fargo, Evolis, or Zebra card printers.',
    useCase: 'Executive summits, board briefings & multi-day access badges',
  },
  cr80_pvc_portrait: {
    id: 'cr80_pvc_portrait',
    label: 'ISO 7810 ID-1 PVC Card (Portrait · 53.98 × 85.6 mm)',
    shortLabel: 'CR80 PVC Portrait',
    widthMm: 53.98,
    heightMm: 85.6,
    orientation: 'portrait',
    recommendedPrintMode: 'pvc_direct',
    description: 'Vertical PVC credential with top slot punch for high-security lanyards.',
    useCase: 'Regulatory workshops, VIP & staff vertical credentials',
  },
  iso_a6_summit: {
    id: 'iso_a6_summit',
    label: 'ISO A6 High-Profile Summit Pass (105 × 148 mm)',
    shortLabel: 'ISO A6 Summit',
    widthMm: 105,
    heightMm: 148,
    orientation: 'portrait',
    recommendedPrintMode: 'a4_sheet_cropmarks',
    description: 'UN / COP / ISSB international conference hanging credential (4-up exact cut on A4).',
    useCase: 'High-profile ESG summits, diplomatic forums & plenaries',
  },
  thermal_4x6: {
    id: 'thermal_4x6',
    label: '4" × 6" Direct Thermal Fanfold Badge (101.6 × 152.4 mm)',
    shortLabel: '4×6 Thermal Fanfold',
    widthMm: 101.6,
    heightMm: 152.4,
    orientation: 'portrait',
    recommendedPrintMode: 'thermal_single',
    description: 'Direct thermal check-in desk badge stock for Brother, Zebra ZD, and Star printers.',
    useCase: 'On-demand registration kiosk & rapid delegate badge printing',
  },
  conference_4x3: {
    id: 'conference_4x3',
    label: '4" × 3" Horizontal Lanyard Insert (101.6 × 76.2 mm)',
    shortLabel: '4×3 Conference Insert',
    widthMm: 101.6,
    heightMm: 76.2,
    orientation: 'landscape',
    recommendedPrintMode: 'a4_sheet_cropmarks',
    description: 'Classic international horizontal name badge insert for standard 4"×3" clear pouches.',
    useCase: 'Workshops, networking breakfasts & corporate cohorts',
  },
  conference_90x125: {
    id: 'conference_90x125',
    label: '90 × 125 mm Conference Portrait Pouch (TSL Standard)',
    shortLabel: '90×125 TSL Standard',
    widthMm: 90,
    heightMm: 125,
    orientation: 'portrait',
    recommendedPrintMode: 'a4_sheet_cropmarks',
    description: 'Standard TSL Academy executive portrait lanyard insert (4-up on A4 with crop marks).',
    useCase: 'TSL Academy IFRS S1/S2 & ESG certification workshops',
  },
  thermal_label_62x100: {
    id: 'thermal_label_62x100',
    label: '62 × 100 mm Adhesive Thermal Name Label',
    shortLabel: '62×100 Thermal Label',
    widthMm: 62,
    heightMm: 100,
    orientation: 'portrait',
    recommendedPrintMode: 'thermal_single',
    description: 'Brother QL / DYMO continuous adhesive thermal sticker applied onto pre-printed cards.',
    useCase: 'Walk-in delegate check-in desk sticker printing',
  },
  custom: {
    id: 'custom',
    label: 'Custom Physical Dimensions (mm)',
    shortLabel: 'Custom Size',
    widthMm: 90,
    heightMm: 125,
    orientation: 'portrait',
    recommendedPrintMode: 'a4_sheet_cropmarks',
    description: 'Define exact millimeter dimensions for specialty badge pouches or cardstock.',
    useCase: 'Custom event badges or card stock',
  },
};

export interface BadgeRoleStyle {
  bg: string;
  text: string;
  label: string;
}

export const DEFAULT_ROLE_COLORS: Record<BadgeRoleKey, BadgeRoleStyle> = {
  delegate: { bg: '#0C6460', text: '#FFFFFF', label: 'DELEGATE' },
  speaker: { bg: '#B45309', text: '#FFFFFF', label: 'SPEAKER' },
  vip: { bg: '#1E1B4B', text: '#FDE68A', label: 'VIP GUEST' },
  sponsor: { bg: '#0F766E', text: '#FFFFFF', label: 'SPONSOR' },
  faculty: { bg: '#024526', text: '#FFFFFF', label: 'FACULTY' },
  staff: { bg: '#334155', text: '#FFFFFF', label: 'ORGANIZER' },
  media: { bg: '#7C2D12', text: '#FFFFFF', label: 'MEDIA / PRESS' },
};

export interface BadgeTemplateConfig {
  id?: string;
  name?: string;
  preset_standard?: BadgePresetStandard | string | null;
  print_mode?: BadgePrintMode | string | null;
  orientation?: 'portrait' | 'landscape' | null;
  width_mm?: number | null;
  height_mm?: number | null;
  primary_color?: string | null;
  accent_color?: string | null;
  background_color?: string | null;
  logo_url?: string | null;
  show_qr?: boolean | null;
  show_organization?: boolean | null;
  show_role_ribbon?: boolean | null;
  show_role_band?: boolean | null;
  show_checkin_pin?: boolean | null;
  show_sponsors_strip?: boolean | null;
  show_lanyard_slot?: boolean | null;
  role_colors?: Record<string, string | { bg?: string; text?: string; label?: string }> | null;
  event_type?: string | null;
}

export interface BadgeAttendeeData {
  id?: string;
  full_name: string;
  organization?: string | null;
  job_title?: string | null;
  role?: string | null;
  badge_role?: string | null;
  dietary_requirements?: string | null;
  attendance_mode?: string | null;
  ticket_qr_code: string;
  checkin_pin?: string | null;
  email?: string | null;
}

export interface BadgeSponsorLogo {
  name: string;
  logo_url?: string | null;
}

export function resolveBadgeDimensions(template: BadgeTemplateConfig): {
  widthMm: number;
  heightMm: number;
  orientation: 'portrait' | 'landscape';
  preset: BadgePresetSpec;
} {
  const presetKey = (
    template.preset_standard && template.preset_standard in BADGE_PRESET_STANDARDS
      ? template.preset_standard
      : 'conference_90x125'
  ) as BadgePresetStandard;
  const preset = BADGE_PRESET_STANDARDS[presetKey];

  let widthMm =
    presetKey === 'custom' && template.width_mm && template.width_mm >= 40
      ? Number(template.width_mm)
      : preset.widthMm;
  let heightMm =
    presetKey === 'custom' && template.height_mm && template.height_mm >= 40
      ? Number(template.height_mm)
      : preset.heightMm;

  if (presetKey === 'custom' && template.orientation) {
    if (template.orientation === 'landscape' && heightMm > widthMm) {
      [widthMm, heightMm] = [heightMm, widthMm];
    } else if (template.orientation === 'portrait' && widthMm > heightMm) {
      [widthMm, heightMm] = [heightMm, widthMm];
    }
  }

  const orientation: 'portrait' | 'landscape' = widthMm > heightMm ? 'landscape' : 'portrait';
  return { widthMm, heightMm, orientation, preset };
}

export function computeA4GridLayout(
  widthMm: number,
  heightMm: number
): {
  pageOrientation: 'portrait' | 'landscape';
  cols: number;
  rows: number;
  perPage: number;
  gapMm: number;
  marginMm: number;
} {
  const marginMm = 8;
  const gapMm = 6;

  const evalPage = (pageW: number, pageH: number) => {
    const usableW = pageW - marginMm * 2;
    const usableH = pageH - marginMm * 2;
    const cols = Math.max(1, Math.floor((usableW + gapMm) / (widthMm + gapMm)));
    const rows = Math.max(1, Math.floor((usableH + gapMm) / (heightMm + gapMm)));
    return { cols, rows, perPage: cols * rows };
  };

  const portrait = evalPage(210, 297);
  const landscape = evalPage(297, 210);

  if (landscape.perPage > portrait.perPage) {
    return { pageOrientation: 'landscape', ...landscape, gapMm, marginMm };
  }
  return { pageOrientation: 'portrait', ...portrait, gapMm, marginMm };
}

function getAccessibleOnColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.36 ? '#0F172A' : '#FFFFFF';
}

function resolveRoleStyle(
  roleRaw: string | null | undefined,
  template: BadgeTemplateConfig,
  brandingConfig: BadgeBrandingConfig
): BadgeRoleStyle & { accent: string; themeKey: string } {
  const { key: themeKey, theme } = resolveBadgeRoleTheme(brandingConfig, roleRaw);
  const legacyKey = (roleRaw || 'delegate').trim().toLowerCase() as BadgeRoleKey;

  const base: BadgeRoleStyle & { accent: string; themeKey: string } = {
    bg: theme.header_bg,
    text: theme.text,
    label: theme.label.toUpperCase(),
    accent: theme.accent,
    themeKey,
  };

  const customMap = template.role_colors;
  if (customMap && typeof customMap === 'object' && legacyKey in customMap) {
    const custom = customMap[legacyKey];
    if (typeof custom === 'string' && custom.trim()) {
      return { ...base, bg: custom.trim() };
    }
    if (custom && typeof custom === 'object') {
      return {
        ...base,
        bg: custom.bg || base.bg,
        text: custom.text || base.text,
        label: custom.label || base.label,
      };
    }
  }
  return base;
}

export interface BadgePrintCardProps {
  attendee: BadgeAttendeeData;
  template: BadgeTemplateConfig;
  eventTitle: string;
  eventDates?: string | null;
  eventLocation?: string | null;
  orgName?: string;
  orgLogoUrl?: string | null;
  sponsors?: BadgeSponsorLogo[];
  /** Storage-backed event sponsor logos (strictly filtered via `isTrustedTslStorageUrl`, max 5). */
  eventSponsorLogos?: (CertificatePartnerLogoItem | BadgeSponsorLogo)[];
  /** Configurable institutional role colour themes & meal/session access icons. */
  badgeBrandingConfig?: BadgeBrandingConfig | unknown;
  qrDataUrl?: string;
  /** When true, sizes the card in exact physical millimeters (used on print sheets). */
  physicalSize?: boolean;
  /** Preview width in px when `physicalSize` is false (default 320px). */
  previewWidthPx?: number;
}

export function BadgePrintCard({
  attendee,
  template,
  eventTitle,
  eventDates,
  eventLocation,
  orgName = 'TSL Academy',
  orgLogoUrl,
  sponsors = [],
  eventSponsorLogos,
  badgeBrandingConfig,
  qrDataUrl,
  physicalSize = false,
  previewWidthPx = 320,
}: BadgePrintCardProps) {
  const cms = useOptionalCms();
  const [internalQr, setInternalQr] = useState<string>('');
  const dims = resolveBadgeDimensions(template);

  const normalizedBranding = useMemo(
    () =>
      normalizeBadgeBrandingConfig(
        badgeBrandingConfig ??
          cms?.settings.badge_branding_config ??
          DEFAULT_BADGE_BRANDING_CONFIG
      ),
    [badgeBrandingConfig, cms?.settings.badge_branding_config]
  );

  const roleStyle = resolveRoleStyle(
    attendee.badge_role ?? attendee.role,
    template,
    normalizedBranding
  );

  const trustedSponsors = useMemo(() => {
    const rawPool =
      eventSponsorLogos && eventSponsorLogos.length > 0 ? eventSponsorLogos : sponsors;
    const out: { name: string; logo_url: string }[] = [];
    const seen = new Set<string>();
    for (const sp of rawPool) {
      if (out.length >= MAX_BADGE_SPONSORS) break;
      if (!sp?.name || !isTrustedTslStorageUrl(sp.logo_url)) continue;
      const key = sp.name.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: sp.name.trim(), logo_url: (sp.logo_url as string).trim() });
    }
    return out;
  }, [eventSponsorLogos, sponsors]);

  const primaryColor = roleStyle.bg || template.primary_color || '#024526';
  const accentColor = roleStyle.accent || template.accent_color || '#0C6460';
  const accentTextColor = getAccessibleOnColor(accentColor);
  const headerTextColor = roleStyle.text || '#FFFFFF';
  const bgColor = template.background_color || '#FFFFFF';
  const showQr = template.show_qr !== false;
  const showOrg = template.show_organization !== false;
  const showRoleBand = template.show_role_band ?? template.show_role_ribbon ?? true;
  const showPin = template.show_checkin_pin !== false && Boolean(attendee.checkin_pin);
  const showSlot = template.show_lanyard_slot !== false;
  const showMealSessionIcons = Boolean(normalizedBranding.show_meal_session_icons);
  const sponsorsStripEnabled =
    template.show_sponsors_strip ?? normalizedBranding.default_sponsor_strip_enabled;
  const showSponsors = Boolean(sponsorsStripEnabled && trustedSponsors.length > 0);
  const isCompactLandscape = dims.orientation === 'landscape';
  const isVeryCompact = dims.heightMm <= 60 || dims.widthMm <= 65;

  useEffect(() => {
    if (qrDataUrl || !showQr || !attendee.ticket_qr_code) return;
    let cancelled = false;
    QRCode.toDataURL(attendee.ticket_qr_code, {
      width: 220,
      margin: 1,
      color: { dark: '#022c22', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setInternalQr(url);
      })
      .catch(() => {
        if (!cancelled) setInternalQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrDataUrl, showQr, attendee.ticket_qr_code]);

  const effectiveQr = qrDataUrl || internalQr;
  const resolvedLogo =
    sanitizeTrustedStorageUrl(template.logo_url) ||
    sanitizeTrustedStorageUrl(orgLogoUrl) ||
    TSL_DEFAULT_LOGO_URL;

  const cardStyle: React.CSSProperties = physicalSize
    ? {
        width: `${dims.widthMm}mm`,
        height: `${dims.heightMm}mm`,
        backgroundColor: bgColor,
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }
    : {
        width: '100%',
        maxWidth: `${previewWidthPx}px`,
        aspectRatio: `${dims.widthMm} / ${dims.heightMm}`,
        backgroundColor: bgColor,
      };

  return (
    <div
      data-tsl-badge-card="true"
      style={cardStyle}
      className="relative flex flex-col overflow-hidden rounded-lg border border-slate-300 text-slate-900 shadow-xs"
    >
      {/* Top Header Band */}
      <div
        style={{ backgroundColor: primaryColor, color: headerTextColor }}
        className={`relative shrink-0 ${
          isVeryCompact ? 'px-3 pt-1.5 pb-2' : 'px-4 pt-2.5 pb-3'
        }`}
      >
        {showSlot ? (
          <div
            aria-hidden="true"
            className={`mx-auto rounded-full border border-white/35 bg-black/25 ${
              isVeryCompact ? 'mb-1.5 h-1.5 w-10' : 'mb-2.5 h-2.5 w-14'
            }`}
          />
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={resolvedLogo}
              alt=""
              width={isVeryCompact ? 24 : 34}
              height={isVeryCompact ? 24 : 34}
              className={`shrink-0 rounded-full border border-white/25 bg-white object-contain p-0.5 ${
                isVeryCompact ? 'h-6 w-6' : 'h-8 w-8'
              }`}
            />
            <div className="min-w-0 text-left">
              <p
                translate="no"
                className={`truncate font-extrabold tracking-wide uppercase ${
                  isVeryCompact ? 'text-[9px]' : 'text-[11px]'
                }`}
              >
                {orgName}
              </p>
              <p
                className={`truncate opacity-85 ${
                  isVeryCompact ? 'text-[8px]' : 'text-[9.5px]'
                }`}
              >
                {eventDates || 'Official Event Credential'}
              </p>
            </div>
          </div>

          {showRoleBand && isCompactLandscape ? (
            <span
              style={{ backgroundColor: accentColor, color: accentTextColor }}
              className="shrink-0 rounded px-2 py-0.5 text-[9px] font-extrabold tracking-[0.14em] uppercase"
            >
              {roleStyle.label}
            </span>
          ) : null}
        </div>

        <p
          className={`mt-1.5 line-clamp-2 font-semibold opacity-95 ${
            isVeryCompact ? 'text-[9px] leading-tight' : 'text-[11px] leading-snug'
          }`}
        >
          {eventTitle}
        </p>
      </div>

      {/* Accent Hairline */}
      <div style={{ backgroundColor: accentColor }} className="h-0.5 w-full shrink-0" />

      {/* Main Attendee Identity Body */}
      {isCompactLandscape ? (
        <div className="flex min-h-0 flex-1 items-center justify-between gap-2.5 px-3 py-2">
          <div className="min-w-0 flex-1 text-left">
            <p
              className={`font-extrabold tracking-tight text-slate-900 ${
                isVeryCompact ? 'text-sm leading-tight' : 'text-lg leading-tight'
              }`}
            >
              {attendee.full_name}
            </p>
            {attendee.job_title ? (
              <p
                style={{ color: primaryColor }}
                className={`mt-0.5 line-clamp-2 font-semibold ${
                  isVeryCompact ? 'text-[9.5px]' : 'text-xs'
                }`}
              >
                {attendee.job_title}
              </p>
            ) : null}
            {showOrg && attendee.organization ? (
              <p
                className={`mt-0.5 line-clamp-2 font-medium text-slate-700 ${
                  isVeryCompact ? 'text-[9.5px]' : 'text-xs'
                }`}
              >
                {attendee.organization}
              </p>
            ) : null}
            {eventLocation && !isVeryCompact ? (
              <p className="mt-1 truncate text-[9.5px] text-slate-500">{eventLocation}</p>
            ) : null}
          </div>

          {showQr ? (
            <div className="flex shrink-0 flex-col items-center">
              {effectiveQr ? (
                <img
                  src={effectiveQr}
                  alt={`QR check-in code for ${attendee.full_name}`}
                  width={isVeryCompact ? 56 : 80}
                  height={isVeryCompact ? 56 : 80}
                  decoding="async"
                  className={`rounded border border-slate-200 bg-white p-0.5 ${
                    isVeryCompact ? 'h-14 w-14' : 'h-20 w-20'
                  }`}
                />
              ) : (
                <div
                  className={`rounded border border-dashed border-slate-300 bg-slate-50 ${
                    isVeryCompact ? 'h-14 w-14' : 'h-20 w-20'
                  }`}
                />
              )}
              {showPin ? (
                <p className="mt-0.5 font-mono text-[8.5px] font-extrabold text-[#024526] tabular-nums">
                  PIN {attendee.checkin_pin}
                </p>
              ) : (
                <p className="mt-0.5 max-w-[76px] truncate font-mono text-[7.5px] font-semibold text-slate-500">
                  {attendee.ticket_qr_code}
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-between px-4 py-3 text-center">
          <div className="w-full">
            <p
              className={`font-extrabold tracking-tight text-slate-900 ${
                dims.widthMm <= 65 ? 'text-base leading-tight' : 'text-xl leading-tight'
              }`}
            >
              {attendee.full_name}
            </p>
            {attendee.job_title ? (
              <p
                style={{ color: primaryColor }}
                className={`mt-1 line-clamp-2 font-semibold ${
                  dims.widthMm <= 65 ? 'text-[10px]' : 'text-xs'
                }`}
              >
                {attendee.job_title}
              </p>
            ) : null}
            {showOrg && attendee.organization ? (
              <p
                className={`mt-1 line-clamp-2 font-medium text-slate-700 ${
                  dims.widthMm <= 65 ? 'text-[10px]' : 'text-xs'
                }`}
              >
                {attendee.organization}
              </p>
            ) : null}
          </div>

          {showQr ? (
            <div className="mt-2 flex flex-col items-center">
              {effectiveQr ? (
                <img
                  src={effectiveQr}
                  alt={`QR check-in code for ${attendee.full_name}`}
                  width={dims.widthMm <= 65 ? 80 : 96}
                  height={dims.widthMm <= 65 ? 80 : 96}
                  decoding="async"
                  className={`rounded-md border border-slate-200 bg-white p-1 ${
                    dims.widthMm <= 65 ? 'h-20 w-20' : 'h-24 w-24'
                  }`}
                />
              ) : (
                <div
                  className={`rounded-md border border-dashed border-slate-300 bg-slate-50 ${
                    dims.widthMm <= 65 ? 'h-20 w-20' : 'h-24 w-24'
                  }`}
                />
              )}
              <p className="mt-1 font-mono text-[9px] font-semibold text-slate-500">
                {attendee.ticket_qr_code}
              </p>
              {showPin ? (
                <p className="mt-0.5 rounded bg-[#EFFDFC] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#024526] tabular-nums">
                  CHECK-IN PIN: {attendee.checkin_pin}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {/* Optional Meal & Session Access Icons Strip */}
      {showMealSessionIcons ? (
        <div
          aria-label="Meal and session access entitlements"
          className={`flex shrink-0 flex-wrap items-center justify-center border-t border-slate-200/80 bg-white text-slate-700 ${
            isVeryCompact ? 'gap-1.5 px-2 py-0.5 text-[7px]' : 'gap-2.5 px-3 py-1.5 text-[8.5px]'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold">
            <Presentation
              className={isVeryCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'}
              style={{ color: primaryColor }}
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>Plenary</span>
          </span>
          <span className="inline-flex items-center gap-1 font-semibold">
            <BookOpen
              className={isVeryCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'}
              style={{ color: primaryColor }}
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>Sessions</span>
          </span>
          <span className="inline-flex items-center gap-1 font-semibold">
            <Utensils
              className={isVeryCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'}
              style={{ color: primaryColor }}
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>
              {attendee.dietary_requirements?.trim()
                ? `Meals (${attendee.dietary_requirements.trim().slice(0, 14)})`
                : 'Meals'}
            </span>
          </span>
          {roleStyle.themeKey === 'vip_keynote' ? (
            <span className="inline-flex items-center gap-1 font-bold text-amber-800">
              <Sparkles
                className={isVeryCompact ? 'h-2.5 w-2.5' : 'h-3 w-3'}
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>VIP Lounge</span>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Optional Event Sponsors Strip (Trusted Storage Only, Max 5) */}
      {showSponsors ? (
        <div
          aria-label="Event sponsors"
          className={`flex shrink-0 flex-nowrap items-center justify-center overflow-hidden border-t border-slate-200 bg-slate-50 ${
            isVeryCompact ? 'gap-1.5 px-2 py-1' : 'gap-2 px-3 py-1.5'
          }`}
        >
          {trustedSponsors.map((sp) => (
            <img
              key={sp.name}
              src={sp.logo_url}
              alt={sp.name}
              width={48}
              height={16}
              loading="lazy"
              decoding="async"
              className={
                isVeryCompact
                  ? 'h-3 max-w-[38px] shrink-0 object-contain'
                  : 'h-4 max-w-[48px] shrink-0 object-contain'
              }
            />
          ))}
        </div>
      ) : null}

      {/* Bottom Role Band (Portrait or full-width bar) */}
      {showRoleBand && !isCompactLandscape ? (
        <div
          style={{ backgroundColor: roleStyle.bg, color: roleStyle.text }}
          className="shrink-0 py-1.5 text-center text-[11px] font-extrabold tracking-[0.2em] uppercase"
        >
          {roleStyle.label}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Dynamically injects exact `@page` print CSS for the selected physical badge standard
 * (`thermal_single`, `pvc_direct`, or `a4_sheet_cropmarks`), triggers `window.print()`,
 * and cleans up cleanly afterward.
 */
export function triggerBadgePrint(
  sheetRootId: string,
  template: BadgeTemplateConfig,
  printModeOverride?: BadgePrintMode
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const dims = resolveBadgeDimensions(template);
  const mode: BadgePrintMode =
    printModeOverride ??
    ((template.print_mode as BadgePrintMode | undefined) || dims.preset.recommendedPrintMode);
  const a4Grid = computeA4GridLayout(dims.widthMm, dims.heightMm);

  const pageSizeCss =
    mode === 'a4_sheet_cropmarks'
      ? `A4 ${a4Grid.pageOrientation}`
      : `${dims.widthMm}mm ${dims.heightMm}mm`;
  const pageMarginCss = mode === 'a4_sheet_cropmarks' ? `${a4Grid.marginMm}mm` : '0mm';

  const portalId = 'tsl-dynamic-badge-print-portal';
  const styleId = 'tsl-dynamic-badge-print-style';
  document.getElementById(portalId)?.remove();
  document.getElementById(styleId)?.remove();

  const target = document.getElementById(sheetRootId);
  if (!target) return;

  const portal = document.createElement('div');
  portal.id = portalId;
  const clone = target.cloneNode(true) as HTMLElement;
  clone.id = `${sheetRootId}-print-clone`;
  clone.classList.remove('hidden', 'print:block');
  portal.appendChild(clone);

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    #${portalId} { display: none; }
    @media print {
      @page {
        size: ${pageSizeCss};
        margin: ${pageMarginCss};
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        height: auto !important;
        overflow: visible !important;
        background: #ffffff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(#${portalId}) {
        display: none !important;
      }
      #${portalId} {
        display: block !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      #${portalId} > * {
        display: block !important;
        position: static !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      #${portalId} .tsl-badge-print-page {
        break-after: page;
        page-break-after: always;
        break-inside: avoid;
      }
      #${portalId} .tsl-badge-print-page:last-child {
        break-after: auto;
        page-break-after: auto;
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
  window.print();
  window.setTimeout(cleanup, 60_000);
}

export interface BadgePrintSheetProps {
  sheetId?: string;
  attendees: BadgeAttendeeData[];
  template: BadgeTemplateConfig;
  eventTitle: string;
  eventDates?: string | null;
  eventLocation?: string | null;
  orgName?: string;
  orgLogoUrl?: string | null;
  sponsors?: BadgeSponsorLogo[];
  eventSponsorLogos?: (CertificatePartnerLogoItem | BadgeSponsorLogo)[];
  badgeBrandingConfig?: BadgeBrandingConfig | unknown;
  printMode?: BadgePrintMode;
  showCropMarks?: boolean;
  /** Optional externally generated map of `ticket_qr_code -> dataUrl`. */
  qrMap?: Record<string, string>;
  /** When true, keeps the print sheet hidden on screen (`hidden print:block`) until printed. */
  printOnly?: boolean;
}

export function BadgePrintSheet({
  sheetId,
  attendees,
  template,
  eventTitle,
  eventDates,
  eventLocation,
  orgName = 'TSL Academy',
  orgLogoUrl,
  sponsors = [],
  eventSponsorLogos,
  badgeBrandingConfig,
  printMode,
  showCropMarks = true,
  qrMap,
  printOnly = false,
}: BadgePrintSheetProps) {
  const autoId = `tsl-badge-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resolvedId = sheetId || autoId;
  const [generatedQrMap, setGeneratedQrMap] = useState<Record<string, string>>({});

  const dims = resolveBadgeDimensions(template);
  const activeMode: BadgePrintMode =
    printMode ??
    ((template.print_mode as BadgePrintMode | undefined) || dims.preset.recommendedPrintMode);
  const a4Grid = computeA4GridLayout(dims.widthMm, dims.heightMm);

  useEffect(() => {
    if (qrMap || template.show_qr === false || attendees.length === 0) return;
    let cancelled = false;
    async function build() {
      const next: Record<string, string> = {};
      for (const att of attendees) {
        if (!att.ticket_qr_code || next[att.ticket_qr_code]) continue;
        try {
          next[att.ticket_qr_code] = await QRCode.toDataURL(att.ticket_qr_code, {
            width: 240,
            margin: 1,
            color: { dark: '#022c22', light: '#ffffff' },
          });
        } catch {
          // Ignore single QR error
        }
      }
      if (!cancelled) setGeneratedQrMap(next);
    }
    void build();
    return () => {
      cancelled = true;
    };
  }, [attendees, qrMap, template.show_qr]);

  const effectiveQrMap = qrMap ?? generatedQrMap;

  const pages = useMemo(() => {
    if (activeMode !== 'a4_sheet_cropmarks') {
      return attendees.map((att) => [att]);
    }
    const chunked: BadgeAttendeeData[][] = [];
    for (let i = 0; i < attendees.length; i += a4Grid.perPage) {
      chunked.push(attendees.slice(i, i + a4Grid.perPage));
    }
    return chunked;
  }, [attendees, activeMode, a4Grid.perPage]);

  return (
    <div id={resolvedId} className={printOnly ? 'hidden print:block' : 'space-y-6'}>
      {pages.map((pageItems, pageIndex) => (
        <div
          key={`badge-page-${pageIndex}`}
          className="tsl-badge-print-page"
          style={
            activeMode === 'a4_sheet_cropmarks'
              ? {
                  display: 'grid',
                  gridTemplateColumns: `repeat(${a4Grid.cols}, ${dims.widthMm}mm)`,
                  gap: `${a4Grid.gapMm}mm`,
                  justifyContent: 'center',
                  alignContent: 'start',
                }
              : {
                  width: `${dims.widthMm}mm`,
                  height: `${dims.heightMm}mm`,
                  margin: 0,
                  padding: 0,
                }
          }
        >
          {pageItems.map((att, idx) => (
            <div
              key={`${att.ticket_qr_code}-${idx}`}
              className="relative"
              style={{ width: `${dims.widthMm}mm`, height: `${dims.heightMm}mm` }}
            >
              {/* Hairline Corner Crop Marks for A4 Guillotine Cut Sheets */}
              {activeMode === 'a4_sheet_cropmarks' && showCropMarks ? (
                <div aria-hidden="true" className="pointer-events-none">
                  <span className="absolute -top-2 left-0 h-1.5 w-px bg-slate-500" />
                  <span className="absolute top-0 -left-2 h-px w-1.5 bg-slate-500" />
                  <span className="absolute -top-2 right-0 h-1.5 w-px bg-slate-500" />
                  <span className="absolute top-0 -right-2 h-px w-1.5 bg-slate-500" />
                  <span className="absolute -bottom-2 left-0 h-1.5 w-px bg-slate-500" />
                  <span className="absolute bottom-0 -left-2 h-px w-1.5 bg-slate-500" />
                  <span className="absolute right-0 -bottom-2 h-1.5 w-px bg-slate-500" />
                  <span className="absolute -right-2 bottom-0 h-px w-1.5 bg-slate-500" />
                </div>
              ) : null}

              <BadgePrintCard
                attendee={att}
                template={template}
                eventTitle={eventTitle}
                eventDates={eventDates}
                eventLocation={eventLocation}
                orgName={orgName}
                orgLogoUrl={orgLogoUrl}
                sponsors={sponsors}
                eventSponsorLogos={eventSponsorLogos}
                badgeBrandingConfig={badgeBrandingConfig}
                qrDataUrl={effectiveQrMap[att.ticket_qr_code]}
                physicalSize
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

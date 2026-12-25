import { useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
import {
  normalizeCertificateFontPairing,
  normalizeCertificateStampMode,
  normalizePartnerBrandingConfig,
  normalizeWatermarkOpacity,
  sanitizeTrustedStorageUrl,
  type CertificateFontPairing,
  type CertificatePartnerBrandingConfig,
  type CertificatePartnerLogoItem,
  type CertificateStampMode,
} from '../../lib/documentBranding';
import { formatDate } from '../../lib/format';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';

export type CertificateLayoutStyle =
  | 'classic_institutional'
  | 'modern_executive'
  | 'gold_seal_summit'
  | 'minimal_academic';

export interface CertificateSignatory {
  name: string;
  title: string;
  organization?: string | null;
  signing_mode: 'digital' | 'manual';
  signature_url?: string | null;
}

export interface CertificateTemplateConfig {
  id?: string;
  name?: string;
  event_type?: string | null;
  program_type?: string | null;
  layout_style?: CertificateLayoutStyle | string | null;
  orientation?: 'landscape' | 'portrait' | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  accent_color?: string | null;
  border_style?: string | null;
  logo_url?: string | null;
  partner_logo_url?: string | null;
  title_text?: string | null;
  subtitle_text?: string | null;
  body_template?: string | null;
  footer_note?: string | null;
  cpd_hours_label?: string | null;
  show_seal?: boolean | null;
  show_qr?: boolean | null;
  show_qr_verification?: boolean | null;
  show_border?: boolean | null;
  enable_digital_signatures?: boolean | null;
  signatories?: unknown;
  background_image_url?: string | null;
  seal_text?: string | null;
  serial_prefix?: string | null;
  accreditation_code?: string | null;
  validity_years?: number | null;
  font_pairing?: CertificateFontPairing | string | null;
  stamp_mode?: CertificateStampMode | string | null;
  stamp_image_url?: string | null;
  watermark_enabled?: boolean | null;
  watermark_image_url?: string | null;
  watermark_opacity?: number | null;
  partner_branding_config?: CertificatePartnerBrandingConfig | unknown;
}

export interface CertificateData {
  certificate_code: string;
  recipient_name: string;
  organization?: string | null;
  program_title: string;
  event_title?: string | null;
  completion_date?: string | null;
  issue_date: string;
  valid_until?: string | null;
  accreditation_code?: string | null;
  cpd_credits?: string | null;
  verify_url?: string | null;
}

export const CERTIFICATE_LAYOUT_PRESETS: Record<
  CertificateLayoutStyle,
  {
    id: CertificateLayoutStyle;
    label: string;
    description: string;
    defaultPrimary: string;
    defaultSecondary: string;
    defaultAccent: string;
  }
> = {
  classic_institutional: {
    id: 'classic_institutional',
    label: 'Classic Institutional',
    description: 'Engraved double teal & gold frame with formal serif typography and circular issuer seal.',
    defaultPrimary: '#024526',
    defaultSecondary: '#0C6460',
    defaultAccent: '#B45309',
  },
  modern_executive: {
    id: 'modern_executive',
    label: 'Modern Executive',
    description: 'Structured Swiss-grid executive layout with deep-teal left heraldry bar and crisp sans hierarchy.',
    defaultPrimary: '#0C6460',
    defaultSecondary: '#024526',
    defaultAccent: '#D97706',
  },
  gold_seal_summit: {
    id: 'gold_seal_summit',
    label: 'Gold Seal Summit',
    description: 'High-profile diplomatic convening certificate with gilded double border and sovereign summit crest.',
    defaultPrimary: '#024526',
    defaultSecondary: '#14532D',
    defaultAccent: '#B45309',
  },
  minimal_academic: {
    id: 'minimal_academic',
    label: 'Minimal Academic',
    description: 'Understated academic fellowship certificate with generous white space and refined hairline border.',
    defaultPrimary: '#0F172A',
    defaultSecondary: '#0C6460',
    defaultAccent: '#475569',
  },
};

export function normalizeSignatories(raw: unknown): CertificateSignatory[] {
  if (!Array.isArray(raw)) return [];
  const parsed: CertificateSignatory[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim()
        : typeof rec.role === 'string'
          ? rec.role.trim()
          : '';
    if (!name && !title) continue;
    const mode = rec.signing_mode === 'digital' ? 'digital' : 'manual';
    const sigUrl =
      typeof rec.signature_url === 'string' && rec.signature_url.trim()
        ? rec.signature_url.trim()
        : null;
    const org =
      typeof rec.organization === 'string' && rec.organization.trim()
        ? rec.organization.trim()
        : null;
    parsed.push({
      name: name || 'Authorized Signatory',
      title: title || 'TSL Academy',
      organization: org,
      signing_mode: mode,
      signature_url: sigUrl,
    });
    if (parsed.length >= 3) break;
  }
  return parsed;
}

export function renderCertificateBody(
  templateText: string | null | undefined,
  data: CertificateData
): string {
  const fallback =
    'For successfully completing the executive curriculum, technical case simulations, and institutional assessment requirements of {program_title}.';
  const raw = templateText && templateText.trim() ? templateText : fallback;
  const formattedDate = formatDate(data.completion_date || data.issue_date);

  return raw
    .replace(/\{\{?(?:participant_name|recipient_name)\}?\}/gi, data.recipient_name)
    .replace(/\{\{?program_title\}?\}/gi, data.program_title)
    .replace(/\{\{?event_title\}?\}/gi, data.event_title || data.program_title)
    .replace(/\{\{?organization\}?\}/gi, data.organization || '')
    .replace(/\{\{?(?:completion_date|date)\}?\}/gi, formattedDate)
    .replace(/\{\{?issue_date\}?\}/gi, formatDate(data.issue_date))
    .replace(/\{\{?certificate_id\}?\}/gi, data.certificate_code)
    .replace(/\{\{?(?:cpd_hours|cpd_credits)\}?\}/gi, data.cpd_credits || '');
}

/**
 * Injects an exact A4 landscape or portrait print stylesheet scoped strictly to the certificate element,
 * invokes `window.print()`, and removes the injected stylesheet on completion.
 */
export function triggerCertificatePrint(
  elementId: string,
  orientation: 'landscape' | 'portrait' = 'landscape'
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const target = document.getElementById(elementId);
  if (!target) return;

  const portalId = 'tsl-dynamic-certificate-print-portal';
  const styleId = 'tsl-dynamic-certificate-print-style';
  document.getElementById(portalId)?.remove();
  document.getElementById(styleId)?.remove();

  const wMm = orientation === 'portrait' ? '209.6mm' : '296.6mm';
  const hMm = orientation === 'portrait' ? '296.6mm' : '209.6mm';

  const portal = document.createElement('div');
  portal.id = portalId;
  const clone = target.cloneNode(true) as HTMLElement;
  clone.id = `${elementId}-print-clone`;
  portal.appendChild(clone);

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    #${portalId} { display: none; }
    @media print {
      @page {
        size: A4 ${orientation};
        margin: 0;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: ${wMm} !important;
        height: ${hMm} !important;
        overflow: hidden !important;
        background: #FFFFFF !important;
      }
      body > *:not(#${portalId}) {
        display: none !important;
      }
      #${portalId} {
        display: block !important;
        width: ${wMm} !important;
        height: ${hMm} !important;
        overflow: hidden !important;
        container-type: inline-size;
      }
      #${portalId} > * {
        width: ${wMm} !important;
        height: ${hMm} !important;
        max-width: none !important;
        margin: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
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

export interface CertificateRendererProps {
  template: CertificateTemplateConfig;
  data: CertificateData;
  orgName?: string;
  orgLogoUrl?: string | null;
  elementId?: string;
  className?: string;
}

export function CertificateRenderer({
  template,
  data,
  orgName = 'TSL Sustainability & TSL Academy',
  orgLogoUrl,
  elementId,
  className = '',
}: CertificateRendererProps) {
  const autoId = `tsl-cert-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resolvedId = elementId || autoId;
  const [qrUrl, setQrUrl] = useState<string>('');

  const layoutKey = (
    template.layout_style && template.layout_style in CERTIFICATE_LAYOUT_PRESETS
      ? template.layout_style
      : 'classic_institutional'
  ) as CertificateLayoutStyle;
  const preset = CERTIFICATE_LAYOUT_PRESETS[layoutKey];

  const orientation = template.orientation === 'portrait' ? 'portrait' : 'landscape';
  const primary = template.primary_color || preset.defaultPrimary;
  const secondary = template.secondary_color || preset.defaultSecondary;
  const accent = template.accent_color || preset.defaultAccent;
  const showBorder = template.show_border !== false;
  const showSeal = template.show_seal !== false;
  const showQr = (template.show_qr ?? template.show_qr_verification) !== false;
  const enableDigitalSigs = Boolean(template.enable_digital_signatures);

  // Enforce TSL Storage / same-origin trust guardrails across every image rendered on the A4 canvas
  const logoSrc =
    sanitizeTrustedStorageUrl(template.logo_url) ||
    sanitizeTrustedStorageUrl(orgLogoUrl) ||
    TSL_DEFAULT_LOGO_URL;
  const trustedBackgroundUrl = sanitizeTrustedStorageUrl(template.background_image_url);

  // Normalize institutional co-branding (strict caps: max 2 header, 1 client, 6 footer; Storage-only)
  const partnerBranding = normalizePartnerBrandingConfig(template.partner_branding_config);
  const legacyPartnerUrl = sanitizeTrustedStorageUrl(template.partner_logo_url);
  const headerCoIssuers: CertificatePartnerLogoItem[] =
    partnerBranding.header_co_issuers.length > 0
      ? partnerBranding.header_co_issuers
      : legacyPartnerUrl
        ? [
            {
              partner_id: null,
              slug: null,
              name: 'Co-Issuing Partner',
              role_label: 'Co-Issuer',
              logo_url: legacyPartnerUrl,
              category: null,
            },
          ]
        : [];
  const clientCoBrand = partnerBranding.client_co_brand;
  const footerSponsors = partnerBranding.footer_sponsors;

  // Resolve font pairing (explicit Migration 020 setting takes precedence over legacy preset default)
  const effectiveFontPairing: CertificateFontPairing = template.font_pairing
    ? normalizeCertificateFontPairing(template.font_pairing)
    : layoutKey === 'modern_executive'
      ? 'executive_sans'
      : layoutKey === 'minimal_academic'
        ? 'academic_classic'
        : 'institutional_serif';

  const headingFontFamily =
    effectiveFontPairing === 'executive_sans'
      ? "'Space Grotesk', 'Inter', system-ui, -apple-system, sans-serif"
      : effectiveFontPairing === 'academic_classic'
        ? "'Palatino Linotype', 'Book Antiqua', Georgia, 'Times New Roman', serif"
        : "Georgia, 'Times New Roman', serif";
  const bodyFontFamily =
    effectiveFontPairing === 'academic_classic'
      ? "Georgia, 'Times New Roman', serif"
      : 'inherit';

  // Resolve corporate stamp / seal mode
  const resolvedStampMode: CertificateStampMode = template.stamp_mode
    ? normalizeCertificateStampMode(template.stamp_mode)
    : showSeal
      ? 'svg_seal'
      : 'none';
  const trustedStampImageUrl = sanitizeTrustedStorageUrl(template.stamp_image_url);

  // Resolve subtle centered background watermark
  const watermarkEnabled = Boolean(template.watermark_enabled);
  const watermarkImageUrl =
    sanitizeTrustedStorageUrl(template.watermark_image_url) || logoSrc;
  const watermarkOpacity = normalizeWatermarkOpacity(template.watermark_opacity);

  const signatories = normalizeSignatories(template.signatories);
  const effectiveSignatories: CertificateSignatory[] =
    signatories.length > 0
      ? signatories
      : [
          {
            name: 'Director, ESG Advisory & Academy',
            title: 'TSL Sustainability Ltd',
            signing_mode: 'manual',
          },
          {
            name: 'Lead Technical Faculty',
            title: 'ISSB & IFRS S1/S2 Practice',
            signing_mode: 'manual',
          },
        ];

  const verifyUrl =
    data.verify_url ||
    `https://tslsustainability.com/verify/${encodeURIComponent(data.certificate_code)}`;

  useEffect(() => {
    if (!showQr || !data.certificate_code) return;
    let cancelled = false;
    QRCode.toDataURL(verifyUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#022c22', light: '#ffffff' },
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
  }, [showQr, verifyUrl, data.certificate_code]);

  const titleText = template.title_text?.trim() || 'Certificate of Completion';
  const subtitleText = template.subtitle_text?.trim() || 'This official credential is awarded to';
  const bodyText = renderCertificateBody(template.body_template, data);
  const cpdLabel = data.cpd_credits || template.cpd_hours_label || null;
  const accreditationCode = (data.accreditation_code || template.accreditation_code || '').trim() || null;
  const validUntilFormatted = data.valid_until ? formatDate(data.valid_until) : null;
  const sealText = template.seal_text?.trim() || 'OFFICIAL REGISTRY SEAL';
  const issueDateFormatted = formatDate(data.issue_date);
  const completionDateFormatted = data.completion_date ? formatDate(data.completion_date) : null;

  const isModern = layoutKey === 'modern_executive';
  const isGoldSummit = layoutKey === 'gold_seal_summit';
  const isMinimal = layoutKey === 'minimal_academic';
  const hasDenseExtras = Boolean(clientCoBrand || footerSponsors.length > 0);

  // Auto-scale footer sponsor logo height based on configured size AND count so A4 never overflows
  const footerLogoHeightClass = (() => {
    const many = footerSponsors.length >= 4;
    if (partnerBranding.logo_size === 'compact') {
      return many
        ? 'h-[clamp(12px,1.9cqi,18px)] max-w-[clamp(44px,8.5cqi,78px)]'
        : 'h-[clamp(14px,2.2cqi,22px)] max-w-[clamp(54px,10.5cqi,96px)]';
    }
    if (partnerBranding.logo_size === 'prominent') {
      return many
        ? 'h-[clamp(15px,2.5cqi,25px)] max-w-[clamp(56px,10cqi,96px)]'
        : 'h-[clamp(19px,3.2cqi,32px)] max-w-[clamp(72px,13cqi,124px)]';
    }
    return many
      ? 'h-[clamp(13px,2.2cqi,22px)] max-w-[clamp(50px,9.5cqi,88px)]'
      : 'h-[clamp(16px,2.7cqi,27px)] max-w-[clamp(64px,11.5cqi,110px)]';
  })();

  const sigGridCols =
    effectiveSignatories.length === 1
      ? 'grid-cols-1 max-w-xs mx-auto'
      : effectiveSignatories.length === 2
        ? 'grid-cols-2 max-w-2xl mx-auto'
        : 'grid-cols-3';

  return (
    <div className={`w-full [container-type:inline-size] ${className}`}>
      <article
        id={resolvedId}
        data-tsl-certificate-sheet="true"
        style={{
          aspectRatio: orientation === 'portrait' ? '210 / 297' : '297 / 210',
          backgroundColor: '#FFFFFF',
          backgroundImage: trustedBackgroundUrl
            ? `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.94)), url(${trustedBackgroundUrl})`
            : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          fontFamily: bodyFontFamily,
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
        className="relative flex w-full overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg select-none"
      >
        {/* Left Vertical Accent Rail for Modern Executive Preset */}
        {isModern ? (
          <div
            style={{ backgroundColor: primary }}
            className="flex w-[6.5%] shrink-0 flex-col items-center justify-between py-6 text-white"
          >
            <div style={{ backgroundColor: accent }} className="h-12 w-1.5 rounded-full" />
            <span
              translate="no"
              className="text-[clamp(7px,1.05cqi,11px)] font-bold tracking-[0.26em] text-white/80 uppercase [writing-mode:vertical-rl] rotate-180"
            >
              TSL ACADEMY · ACCRA
            </span>
            <div style={{ backgroundColor: accent }} className="h-12 w-1.5 rounded-full" />
          </div>
        ) : null}

        {/* Outer Decorative Border Container */}
        <div
          className={`relative flex flex-1 flex-col justify-between ${
            orientation === 'portrait' ? 'p-[5%]' : hasDenseExtras ? 'p-[3.6%]' : 'p-[4.2%]'
          }`}
        >
          {/* Subtle Centered Watermark (Trusted Storage only, pointer-events-none) */}
          {watermarkEnabled && watermarkImageUrl ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden"
            >
              <img
                src={watermarkImageUrl}
                alt=""
                width={320}
                height={320}
                decoding="async"
                style={{ opacity: watermarkOpacity }}
                className="h-auto max-h-[46%] w-auto max-w-[34%] object-contain"
              />
            </div>
          ) : null}

          {showBorder && !isModern ? (
            <>
              <div
                aria-hidden="true"
                style={{
                  borderColor: isGoldSummit ? accent : primary,
                  borderWidth: isMinimal ? '1px' : '2.5px',
                }}
                className="pointer-events-none absolute inset-[2.2%] rounded-sm border"
              />
              {!isMinimal ? (
                <div
                  aria-hidden="true"
                  style={{
                    borderColor: isGoldSummit ? primary : accent,
                  }}
                  className="pointer-events-none absolute inset-[3.2%] border border-solid opacity-75"
                />
              ) : null}
            </>
          ) : null}

          {/* Header Band: Institutional Logo(s) + Up to 2 Header Co-Issuers + CPD Pill */}
          <header
            className={`relative z-10 flex items-center justify-between gap-3 ${
              isGoldSummit ? 'rounded-lg px-[3%] py-[1.8%] text-white' : ''
            }`}
            style={isGoldSummit ? { backgroundColor: primary } : undefined}
          >
            <div className="flex min-w-0 items-center gap-[clamp(8px,1.4cqi,15px)]">
              <img
                src={logoSrc}
                alt={`${orgName} official emblem`}
                width={54}
                height={54}
                decoding="async"
                className="h-[clamp(26px,5.6cqi,54px)] w-[clamp(26px,5.6cqi,54px)] shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5"
              />
              <div className="min-w-0 text-left">
                <p
                  translate="no"
                  style={!isGoldSummit ? { color: primary } : undefined}
                  className={`truncate text-[clamp(8.5px,1.45cqi,15px)] font-extrabold tracking-[0.11em] uppercase ${
                    isGoldSummit ? 'text-white' : ''
                  }`}
                >
                  {orgName}
                </p>
                <p
                  className={`truncate text-[clamp(6.5px,0.98cqi,10.5px)] font-semibold tracking-[0.09em] uppercase ${
                    isGoldSummit ? 'text-amber-200' : 'text-slate-600'
                  }`}
                >
                  ISSB &amp; ESG Executive Training Registry · Accra, Ghana
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-[clamp(6px,1.1cqi,12px)]">
              {headerCoIssuers.length > 0 ? (
                <div
                  aria-label="Co-issuing partner institutions"
                  className="flex items-center gap-[clamp(5px,0.9cqi,10px)]"
                >
                  {headerCoIssuers.map((partner, idx) => (
                    <div
                      key={partner.partner_id || partner.slug || `${partner.name}-${idx}`}
                      className="flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white/95 px-[clamp(4px,0.7cqi,8px)] py-[clamp(2px,0.35cqi,4px)]"
                    >
                      <img
                        src={partner.logo_url}
                        alt={partner.name}
                        width={96}
                        height={38}
                        decoding="async"
                        className="h-[clamp(18px,3.8cqi,36px)] max-w-[clamp(54px,9.5cqi,96px)] object-contain"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {cpdLabel ? (
                <span
                  style={{
                    borderColor: isGoldSummit ? '#FDE68A' : accent,
                    color: isGoldSummit ? '#FEF3C7' : primary,
                  }}
                  className="rounded-full border px-[clamp(7px,1.1cqi,13px)] py-[clamp(2px,0.35cqi,4px)] text-[clamp(6.5px,0.98cqi,10.5px)] font-bold tracking-wider uppercase tabular-nums"
                >
                  {cpdLabel}
                </span>
              ) : null}
            </div>
          </header>

          {/* Center Award Body */}
          <main
            className={`relative z-10 flex flex-1 flex-col justify-center ${
              hasDenseExtras ? 'py-[1.3%]' : 'py-[2.2%]'
            } ${isModern ? 'items-start text-left' : 'items-center text-center'}`}
          >
            {/* Optional Corporate Client Co-Brand Banner */}
            {clientCoBrand ? (
              <div
                style={{ borderColor: `${accent}55` }}
                className="mb-[1%] inline-flex max-w-[86%] items-center gap-[clamp(6px,1cqi,12px)] rounded-full border bg-slate-50/90 px-[clamp(8px,1.4cqi,16px)] py-[clamp(2px,0.45cqi,5px)]"
              >
                <span className="text-[clamp(6.5px,0.92cqi,10px)] font-bold tracking-[0.12em] text-slate-600 uppercase">
                  {clientCoBrand.role_label || 'Executive Programme Delivered For'}
                </span>
                <img
                  src={clientCoBrand.logo_url}
                  alt={clientCoBrand.name}
                  width={84}
                  height={24}
                  decoding="async"
                  className="h-[clamp(13px,2.3cqi,22px)] max-w-[clamp(48px,8.5cqi,84px)] object-contain"
                />
                <span className="truncate text-[clamp(7px,1.02cqi,11px)] font-bold text-slate-900">
                  {clientCoBrand.name}
                </span>
              </div>
            ) : null}

            <p
              style={{ color: secondary }}
              className="text-[clamp(7px,1.08cqi,11.5px)] font-bold tracking-[0.25em] uppercase"
            >
              Official Institutional Credential
            </p>

            <h1
              style={{
                color: primary,
                fontFamily: headingFontFamily,
              }}
              className="mt-[0.6%] text-[clamp(15px,3.4cqi,39px)] leading-tight font-bold tracking-tight"
            >
              {titleText}
            </h1>

            <p className="mt-[1.1%] text-[clamp(7.5px,1.18cqi,12.5px)] font-medium tracking-wide text-slate-600">
              {subtitleText}
            </p>

            {/* Recipient Name */}
            <p
              style={{
                fontFamily: headingFontFamily,
                borderColor: accent,
              }}
              className={`mt-[0.9%] border-b-2 pb-[0.6%] text-[clamp(15px,3.15cqi,35px)] leading-tight font-extrabold tracking-tight text-slate-950 ${
                isModern ? 'pr-8' : 'px-8'
              }`}
            >
              {data.recipient_name}
            </p>

            {data.organization ? (
              <p className="mt-[0.7%] text-[clamp(7.5px,1.22cqi,13.5px)] font-semibold text-slate-700">
                {data.organization}
              </p>
            ) : null}

            <p
              className={`mt-[1.2%] max-w-[82%] text-[clamp(7.5px,1.18cqi,13px)] leading-relaxed text-slate-700 ${
                isModern ? 'max-w-[90%]' : ''
              }`}
            >
              {bodyText}
            </p>

            <p
              style={{ color: primary }}
              className="mt-[0.9%] max-w-[86%] text-[clamp(9.5px,1.65cqi,18.5px)] leading-snug font-bold"
            >
              {data.program_title}
            </p>

            <div className="mt-[0.8%] flex flex-wrap items-center justify-center gap-x-[clamp(8px,1.4cqi,16px)] gap-y-1 text-[clamp(7px,1.02cqi,11.5px)] font-medium text-slate-600 tabular-nums">
              <span>
                {completionDateFormatted
                  ? `Completed ${completionDateFormatted} · Issued ${issueDateFormatted}`
                  : `Issued ${issueDateFormatted}`}
              </span>
              {accreditationCode ? (
                <span
                  style={{ borderColor: `${primary}33`, color: primary }}
                  className="rounded border bg-slate-50 px-[clamp(5px,0.8cqi,9px)] py-[1px] font-mono text-[clamp(6.5px,0.92cqi,10px)] font-bold"
                >
                  Accreditation: {accreditationCode}
                </span>
              ) : null}
              {validUntilFormatted ? (
                <span
                  style={{ borderColor: `${accent}55`, color: accent }}
                  className="rounded border bg-amber-50/70 px-[clamp(5px,0.8cqi,9px)] py-[1px] text-[clamp(6.5px,0.92cqi,10px)] font-bold"
                >
                  Valid Until {validUntilFormatted}
                </span>
              ) : null}
            </div>
          </main>

          {/* Footer: 1–3 Signatories + Embossed/Uploaded Stamp + QR Verification */}
          <footer className="relative z-10 flex items-end justify-between gap-4 border-t border-slate-200/80 pt-[1.8%]">
            {/* Signatories Area (supports wet-ink manual signing space OR transparent digital PNGs) */}
            <div className={`grid flex-1 gap-[clamp(10px,2cqi,24px)] ${sigGridCols}`}>
              {effectiveSignatories.map((sig, idx) => {
                const trustedSigUrl = sanitizeTrustedStorageUrl(sig.signature_url);
                const useDigitalImage =
                  enableDigitalSigs &&
                  sig.signing_mode === 'digital' &&
                  Boolean(trustedSigUrl);
                return (
                  <div
                    key={`${sig.name}-${idx}`}
                    className={`flex flex-col ${isModern ? 'items-start text-left' : 'items-center text-center'}`}
                  >
                    {/* Dedicated signature zone: transparent PNG when enabled, or clean unobstructed white space for wet-ink signing */}
                    <div className="flex h-[clamp(20px,3.8cqi,42px)] w-full items-end justify-center pb-1">
                      {useDigitalImage && trustedSigUrl ? (
                        <img
                          src={trustedSigUrl}
                          alt={`Digital signature of ${sig.name}`}
                          width={130}
                          height={42}
                          decoding="async"
                          className="max-h-full max-w-[130px] object-contain mix-blend-multiply"
                        />
                      ) : null}
                    </div>
                    <div className="w-full border-t border-slate-700 pt-1">
                      <p className="truncate text-[clamp(7.5px,1.12cqi,12px)] font-bold text-slate-900">
                        {sig.name}
                      </p>
                      <p className="truncate text-[clamp(6.5px,0.9cqi,10px)] font-medium text-slate-600">
                        {sig.title}
                      </p>
                      {sig.organization ? (
                        <p className="truncate text-[clamp(6px,0.85cqi,9px)] text-slate-500">
                          {sig.organization}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Institutional Embossed Seal / Uploaded Corporate Stamp + QR Verification Code */}
            <div className="flex shrink-0 items-end gap-[clamp(8px,1.3cqi,15px)]">
              {resolvedStampMode === 'uploaded_stamp' && trustedStampImageUrl ? (
                <div className="flex h-[clamp(40px,7.6cqi,78px)] w-[clamp(40px,7.6cqi,78px)] items-center justify-center">
                  <img
                    src={trustedStampImageUrl}
                    alt="Official institutional stamp"
                    width={78}
                    height={78}
                    decoding="async"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : resolvedStampMode !== 'none' && showSeal ? (
                <div
                  style={{
                    borderColor: accent,
                    color: primary,
                  }}
                  className="flex h-[clamp(44px,8cqi,82px)] w-[clamp(44px,8cqi,82px)] shrink-0 flex-col items-center justify-center overflow-hidden rounded-full border-2 border-dashed bg-amber-50/40 p-1 text-center"
                >
                  <div
                    style={{ borderColor: primary }}
                    className="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-full border px-1.5 py-1"
                  >
                    <span
                      style={{ color: accent }}
                      className="line-clamp-3 max-w-full break-words text-[clamp(4.8px,0.64cqi,7px)] leading-[1.15] font-extrabold tracking-[0.06em] uppercase"
                    >
                      {sealText}
                    </span>
                    {!sealText.toUpperCase().includes('TSL ACADEMY') ? (
                      <span
                        translate="no"
                        className="mt-0.5 max-w-full shrink-0 truncate text-[clamp(4.5px,0.58cqi,6.5px)] leading-none font-bold text-slate-700"
                      >
                        TSL ACADEMY
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {showQr ? (
                <div className="flex flex-col items-center text-center">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt={`Verify certificate ${data.certificate_code}`}
                      width={72}
                      height={72}
                      decoding="async"
                      className="h-[clamp(38px,7.2cqi,72px)] w-[clamp(38px,7.2cqi,72px)] rounded border border-slate-200 bg-white p-0.5"
                    />
                  ) : (
                    <div className="h-[clamp(38px,7.2cqi,72px)] w-[clamp(38px,7.2cqi,72px)] rounded border border-dashed border-slate-300 bg-slate-50" />
                  )}
                  <p
                    translate="no"
                    className="mt-0.5 font-mono text-[clamp(5.5px,0.8cqi,8.5px)] font-bold text-slate-800"
                  >
                    {data.certificate_code}
                  </p>
                  <p className="text-[clamp(5px,0.7cqi,7.5px)] text-slate-500">
                    tslsustainability.com/verify
                  </p>
                </div>
              ) : null}
            </div>
          </footer>

          {/* Optional Footer Endorsement / Sponsor Strip (Max 6 Trusted Storage Logos) */}
          {footerSponsors.length > 0 ? (
            <div
              aria-label={partnerBranding.footer_label}
              className="relative z-10 mt-[1.2%] flex flex-col items-center gap-[clamp(3px,0.5cqi,6px)] border-t border-slate-200/70 pt-[1%]"
            >
              <p className="text-[clamp(5.5px,0.78cqi,8.5px)] font-bold tracking-[0.16em] text-slate-500 uppercase">
                {partnerBranding.footer_label}
              </p>
              <div className="flex w-full flex-nowrap items-center justify-center gap-[clamp(8px,1.5cqi,20px)] overflow-hidden">
                {footerSponsors.map((sp, idx) => (
                  <img
                    key={sp.partner_id || sp.slug || `${sp.name}-${idx}`}
                    src={sp.logo_url}
                    alt={sp.name}
                    width={96}
                    height={28}
                    decoding="async"
                    className={`${footerLogoHeightClass} shrink-0 object-contain ${
                      partnerBranding.monochrome_sponsors ? 'grayscale opacity-75' : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {template.footer_note ? (
            <p className="relative z-10 mt-1 text-center text-[clamp(5.5px,0.8cqi,8.5px)] text-slate-500">
              {template.footer_note}
            </p>
          ) : null}
        </div>
      </article>
    </div>
  );
}

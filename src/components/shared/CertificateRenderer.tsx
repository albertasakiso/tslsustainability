import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        transform: none !important;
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
  const stageRef = useRef<HTMLDivElement>(null);
  const [qrUrl, setQrUrl] = useState<string>('');

  const layoutKey = (
    template.layout_style && template.layout_style in CERTIFICATE_LAYOUT_PRESETS
      ? template.layout_style
      : 'classic_institutional'
  ) as CertificateLayoutStyle;
  const preset = CERTIFICATE_LAYOUT_PRESETS[layoutKey];

  const orientation = template.orientation === 'portrait' ? 'portrait' : 'landscape';
  // Native ISO 216 A4 canvas pixel coordinates (96 DPI: 297×210mm -> 1123×794px, 210×297mm -> 794×1123px)
  const baseWidth = orientation === 'portrait' ? 794 : 1123;
  const baseHeight = orientation === 'portrait' ? 1123 : 794;
  const [stageWidth, setStageWidth] = useState<number>(baseWidth);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = el.getBoundingClientRect().width;
      if (nextWidth > 0) {
        setStageWidth((prev) => (Math.abs(prev - nextWidth) > 0.5 ? nextWidth : prev));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [baseWidth]);

  const previewScale = stageWidth > 0 ? stageWidth / baseWidth : 1;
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
  const isPortrait = orientation === 'portrait';
  const hasDenseExtras = Boolean(clientCoBrand || footerSponsors.length > 0);

  // Adaptive recipient font size so long executive names & titles stay single-line/balanced on A4
  const recipientLength = data.recipient_name.trim().length;
  const recipientFontSizePx =
    recipientLength > 46
      ? hasDenseExtras
        ? 22
        : 24
      : recipientLength > 32
        ? hasDenseExtras
          ? 27
          : 30
        : hasDenseExtras
          ? 33
          : 37;

  const titleLength = titleText.length;
  const titleFontSizePx =
    titleLength > 36
      ? hasDenseExtras
        ? 27
        : 30
      : hasDenseExtras
        ? 33
        : 37;

  // Auto-scale footer sponsor logo height based on configured size AND count on native A4 coordinates
  const footerLogoSizeClass = (() => {
    const many = footerSponsors.length >= 4;
    if (partnerBranding.logo_size === 'compact') {
      return many ? 'h-[18px] max-w-[82px]' : 'h-[22px] max-w-[100px]';
    }
    if (partnerBranding.logo_size === 'prominent') {
      return many ? 'h-[25px] max-w-[104px]' : 'h-[32px] max-w-[132px]';
    }
    return many ? 'h-[22px] max-w-[94px]' : 'h-[27px] max-w-[116px]';
  })();

  const sigGridCols =
    effectiveSignatories.length === 1
      ? 'grid-cols-1 max-w-[300px] mx-auto'
      : effectiveSignatories.length === 2
        ? 'grid-cols-2 max-w-[600px] mx-auto'
        : 'grid-cols-3';

  return (
    <div className={`w-full ${className}`}>
      {/* Aspect-locked outer stage prevents CLS and scales the exact native A4 canvas proportionally */}
      <div
        ref={stageRef}
        style={{ aspectRatio: `${baseWidth} / ${baseHeight}` }}
        className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
      >
        <article
          id={resolvedId}
          data-tsl-certificate-sheet="true"
          style={{
            width: `${baseWidth}px`,
            height: `${baseHeight}px`,
            transform: `scale(${previewScale})`,
            transformOrigin: 'top left',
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
          className="relative flex overflow-hidden bg-white text-slate-900 select-none"
        >
          {/* Left Vertical Accent Rail for Modern Executive Preset */}
          {isModern ? (
            <div
              style={{ backgroundColor: primary }}
              className="flex w-[70px] shrink-0 flex-col items-center justify-between py-7 text-white"
            >
              <div style={{ backgroundColor: accent }} className="h-14 w-1.5 rounded-full" />
              <span
                translate="no"
                className="text-[11px] font-bold tracking-[0.26em] text-white/85 uppercase [writing-mode:vertical-rl] rotate-180"
              >
                TSL ACADEMY · ACCRA
              </span>
              <div style={{ backgroundColor: accent }} className="h-14 w-1.5 rounded-full" />
            </div>
          ) : null}

          {/* Outer Decorative Border Container */}
          <div
            className={`relative flex flex-1 flex-col justify-between ${
              isPortrait ? 'p-[46px]' : hasDenseExtras ? 'px-[42px] py-[34px]' : 'px-[46px] py-[40px]'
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
                  width={340}
                  height={340}
                  decoding="async"
                  style={{ opacity: watermarkOpacity }}
                  className="h-auto max-h-[340px] w-auto max-w-[340px] object-contain"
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
                  className="pointer-events-none absolute inset-[18px] rounded-[4px] border"
                />
                {!isMinimal ? (
                  <div
                    aria-hidden="true"
                    style={{
                      borderColor: isGoldSummit ? primary : accent,
                    }}
                    className="pointer-events-none absolute inset-[26px] border border-solid opacity-75"
                  />
                ) : null}
              </>
            ) : null}

            {/* Header Band: Institutional Logo(s) + Up to 2 Header Co-Issuers + CPD Pill */}
            <header
              className={`relative z-10 flex items-center justify-between gap-4 ${
                isGoldSummit ? 'rounded-lg px-6 py-3.5 text-white' : ''
              }`}
              style={isGoldSummit ? { backgroundColor: primary } : undefined}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <img
                  src={logoSrc}
                  alt={`${orgName} official emblem`}
                  width={54}
                  height={54}
                  decoding="async"
                  className="h-[52px] w-[52px] shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5"
                />
                <div className="min-w-0 text-left">
                  <p
                    translate="no"
                    style={!isGoldSummit ? { color: primary } : undefined}
                    className={`truncate font-extrabold tracking-[0.11em] uppercase ${
                      isPortrait ? 'text-[13px]' : 'text-[15px]'
                    } ${isGoldSummit ? 'text-white' : ''}`}
                  >
                    {orgName}
                  </p>
                  <p
                    className={`truncate font-semibold tracking-[0.09em] uppercase ${
                      isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                    } ${isGoldSummit ? 'text-amber-200' : 'text-slate-600'}`}
                  >
                    ISSB &amp; ESG Executive Training Registry · Accra, Ghana
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                {headerCoIssuers.length > 0 ? (
                  <div
                    aria-label="Co-issuing partner institutions"
                    className="flex items-center gap-2"
                  >
                    {headerCoIssuers.map((partner, idx) => (
                      <div
                        key={partner.partner_id || partner.slug || `${partner.name}-${idx}`}
                        className="flex items-center rounded-md border border-slate-200/80 bg-white/95 px-2 py-1"
                      >
                        <img
                          src={partner.logo_url}
                          alt={partner.name}
                          width={96}
                          height={36}
                          decoding="async"
                          className={
                            isPortrait
                              ? 'h-[28px] max-w-[72px] object-contain'
                              : 'h-[34px] max-w-[96px] object-contain'
                          }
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
                    className="whitespace-nowrap rounded-full border px-3 py-1 text-[10.5px] font-bold tracking-wider uppercase tabular-nums"
                  >
                    {cpdLabel}
                  </span>
                ) : null}
              </div>
            </header>

            {/* Center Award Body */}
            <main
              className={`relative z-10 flex min-h-0 flex-1 flex-col justify-center ${
                hasDenseExtras ? 'py-2' : 'py-4'
              } ${isModern ? 'items-start text-left' : 'items-center text-center'}`}
            >
              {/* Optional Corporate Client Co-Brand Banner */}
              {clientCoBrand ? (
                <div
                  style={{ borderColor: `${accent}55` }}
                  className="mb-2.5 inline-flex max-w-[88%] items-center gap-2.5 rounded-full border bg-slate-50/90 px-4 py-1"
                >
                  <span className="shrink-0 text-[10px] font-bold tracking-[0.12em] text-slate-600 uppercase">
                    {clientCoBrand.role_label || 'Executive Programme Delivered For'}
                  </span>
                  <img
                    src={clientCoBrand.logo_url}
                    alt={clientCoBrand.name}
                    width={84}
                    height={24}
                    decoding="async"
                    className="h-[21px] max-w-[84px] shrink-0 object-contain"
                  />
                  <span className="truncate text-[11px] font-bold text-slate-900">
                    {clientCoBrand.name}
                  </span>
                </div>
              ) : null}

              <p
                style={{ color: secondary }}
                className="text-[11.5px] font-bold tracking-[0.25em] uppercase"
              >
                Official Institutional Credential
              </p>

              <h1
                style={{
                  color: primary,
                  fontFamily: headingFontFamily,
                  fontSize: `${titleFontSizePx}px`,
                }}
                className="mt-1.5 max-w-[92%] leading-tight font-bold tracking-tight"
              >
                {titleText}
              </h1>

              <p className="mt-2.5 text-[13px] font-medium tracking-wide text-slate-600">
                {subtitleText}
              </p>

              {/* Recipient Name */}
              <p
                style={{
                  fontFamily: headingFontFamily,
                  borderColor: accent,
                  fontSize: `${recipientFontSizePx}px`,
                }}
                className={`mt-2 max-w-[92%] border-b-2 pb-1.5 leading-tight font-extrabold tracking-tight break-words text-slate-950 ${
                  isModern ? 'pr-8' : 'px-8'
                }`}
              >
                {data.recipient_name}
              </p>

              {data.organization ? (
                <p className="mt-2 max-w-[88%] text-[14px] font-semibold text-slate-700">
                  {data.organization}
                </p>
              ) : null}

              <p
                className={`mt-3 line-clamp-3 text-[13.5px] leading-[1.52] text-slate-700 ${
                  isModern ? 'max-w-[90%]' : 'max-w-[80%]'
                }`}
              >
                {bodyText}
              </p>

              <p
                style={{ color: primary }}
                className="mt-2.5 line-clamp-2 max-w-[88%] text-[19px] leading-snug font-bold"
              >
                {data.program_title}
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11.5px] font-medium text-slate-600 tabular-nums">
                <span>
                  {completionDateFormatted
                    ? `Completed ${completionDateFormatted} · Issued ${issueDateFormatted}`
                    : `Issued ${issueDateFormatted}`}
                </span>
                {accreditationCode ? (
                  <span
                    style={{ borderColor: `${primary}33`, color: primary }}
                    className="rounded border bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold"
                  >
                    Accreditation: {accreditationCode}
                  </span>
                ) : null}
                {validUntilFormatted ? (
                  <span
                    style={{ borderColor: `${accent}55`, color: accent }}
                    className="rounded border bg-amber-50/70 px-2 py-0.5 text-[10px] font-bold"
                  >
                    Valid Until {validUntilFormatted}
                  </span>
                ) : null}
              </div>
            </main>

            {/* Footer: 1–3 Signatories + Embossed/Uploaded Stamp + QR Verification */}
            <footer className="relative z-10 flex items-end justify-between gap-6 border-t border-slate-200/80 pt-3.5">
              {/* Signatories Area (supports wet-ink manual signing space OR transparent digital PNGs) */}
              <div className={`grid flex-1 gap-6 ${sigGridCols}`}>
                {effectiveSignatories.map((sig, idx) => {
                  const trustedSigUrl = sanitizeTrustedStorageUrl(sig.signature_url);
                  const useDigitalImage =
                    enableDigitalSigs &&
                    sig.signing_mode === 'digital' &&
                    Boolean(trustedSigUrl);
                  return (
                    <div
                      key={`${sig.name}-${idx}`}
                      className={`flex min-w-0 flex-col ${isModern ? 'items-start text-left' : 'items-center text-center'}`}
                    >
                      {/* Dedicated signature zone: transparent PNG when enabled, or clean unobstructed white space for wet-ink signing */}
                      <div className="flex h-[38px] w-full items-end justify-center pb-1">
                        {useDigitalImage && trustedSigUrl ? (
                          <img
                            src={trustedSigUrl}
                            alt={`Digital signature of ${sig.name}`}
                            width={130}
                            height={38}
                            decoding="async"
                            className="max-h-full max-w-[130px] object-contain mix-blend-multiply"
                          />
                        ) : null}
                      </div>
                      <div className="w-full border-t border-slate-700 pt-1">
                        <p className="truncate text-[12px] font-bold text-slate-900">
                          {sig.name}
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-600">
                          {sig.title}
                        </p>
                        {sig.organization ? (
                          <p className="truncate text-[9px] text-slate-500">
                            {sig.organization}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Institutional Embossed Seal / Uploaded Corporate Stamp + QR Verification Code */}
              <div className="flex shrink-0 items-end gap-4">
                {resolvedStampMode === 'uploaded_stamp' && trustedStampImageUrl ? (
                  <div className="flex h-[78px] w-[78px] items-center justify-center">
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
                    className="flex h-[80px] w-[80px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-full border-2 border-dashed bg-amber-50/40 p-1 text-center"
                  >
                    <div
                      style={{ borderColor: primary }}
                      className="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-full border px-1.5 py-1"
                    >
                      <span
                        style={{ color: accent }}
                        className="line-clamp-3 max-w-full break-words text-[7px] leading-[1.15] font-extrabold tracking-[0.06em] uppercase"
                      >
                        {sealText}
                      </span>
                      {!sealText.toUpperCase().includes('TSL ACADEMY') ? (
                        <span
                          translate="no"
                          className="mt-0.5 max-w-full shrink-0 truncate text-[6.5px] leading-none font-bold text-slate-700"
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
                        width={70}
                        height={70}
                        decoding="async"
                        className="h-[70px] w-[70px] rounded border border-slate-200 bg-white p-0.5"
                      />
                    ) : (
                      <div className="h-[70px] w-[70px] rounded border border-dashed border-slate-300 bg-slate-50" />
                    )}
                    <p
                      translate="no"
                      className="mt-0.5 font-mono text-[8.5px] font-bold text-slate-800"
                    >
                      {data.certificate_code}
                    </p>
                    <p className="text-[7.5px] text-slate-500">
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
                className="relative z-10 mt-2.5 flex flex-col items-center gap-1.5 border-t border-slate-200/70 pt-2"
              >
                <p className="text-[8.5px] font-bold tracking-[0.16em] text-slate-500 uppercase">
                  {partnerBranding.footer_label}
                </p>
                <div className="flex w-full flex-nowrap items-center justify-center gap-5 overflow-hidden">
                  {footerSponsors.map((sp, idx) => (
                    <img
                      key={sp.partner_id || sp.slug || `${sp.name}-${idx}`}
                      src={sp.logo_url}
                      alt={sp.name}
                      width={96}
                      height={28}
                      decoding="async"
                      className={`${footerLogoSizeClass} shrink-0 object-contain ${
                        partnerBranding.monochrome_sponsors ? 'grayscale opacity-75' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {template.footer_note ? (
              <p className="relative z-10 mt-1.5 text-center text-[8.5px] text-slate-500">
                {template.footer_note}
              </p>
            ) : null}
          </div>
        </article>
      </div>
    </div>
  );
}

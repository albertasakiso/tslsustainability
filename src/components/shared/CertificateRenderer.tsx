import { useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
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
}

export interface CertificateData {
  certificate_code: string;
  recipient_name: string;
  organization?: string | null;
  program_title: string;
  event_title?: string | null;
  completion_date?: string | null;
  issue_date: string;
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
  const logoSrc = template.logo_url || orgLogoUrl || TSL_DEFAULT_LOGO_URL;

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
  const sealText = template.seal_text?.trim() || 'OFFICIAL REGISTRY SEAL';
  const issueDateFormatted = formatDate(data.issue_date);
  const completionDateFormatted = data.completion_date ? formatDate(data.completion_date) : null;

  const isModern = layoutKey === 'modern_executive';
  const isGoldSummit = layoutKey === 'gold_seal_summit';
  const isMinimal = layoutKey === 'minimal_academic';
  const isSerifTitle = layoutKey === 'classic_institutional' || layoutKey === 'gold_seal_summit';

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
          backgroundImage: template.background_image_url
            ? `linear-gradient(rgba(255,255,255,0.92), rgba(255,255,255,0.94)), url(${template.background_image_url})`
            : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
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
            orientation === 'portrait' ? 'p-[5.5%]' : 'p-[4.2%]'
          }`}
        >
          {showBorder && !isModern ? (
            <>
              <div
                aria-hidden="true"
                style={{
                  borderColor: isGoldSummit ? accent : primary,
                  borderWidth: isMinimal ? '1px' : '2.5px',
                }}
                className="pointer-events-none absolute inset-[2.4%] rounded-sm border"
              />
              {!isMinimal ? (
                <div
                  aria-hidden="true"
                  style={{
                    borderColor: isGoldSummit ? primary : accent,
                  }}
                  className="pointer-events-none absolute inset-[3.4%] border border-solid opacity-75"
                />
              ) : null}
            </>
          ) : null}

          {/* Header Band: Institutional Logo(s) + Issuer Identification */}
          <header
            className={`relative z-10 flex items-center justify-between gap-4 ${
              isGoldSummit ? 'rounded-lg px-[3.5%] py-[2%] text-white' : ''
            }`}
            style={isGoldSummit ? { backgroundColor: primary } : undefined}
          >
            <div className="flex items-center gap-[clamp(8px,1.5cqi,16px)]">
              <img
                src={logoSrc}
                alt={`${orgName} official emblem`}
                width={58}
                height={58}
                decoding="async"
                className="h-[clamp(28px,6.2cqi,58px)] w-[clamp(28px,6.2cqi,58px)] shrink-0 rounded-full border border-slate-200 bg-white object-contain p-0.5"
              />
              <div className="text-left">
                <p
                  translate="no"
                  style={!isGoldSummit ? { color: primary } : undefined}
                  className={`text-[clamp(9px,1.55cqi,16px)] font-extrabold tracking-[0.12em] uppercase ${
                    isGoldSummit ? 'text-white' : ''
                  }`}
                >
                  {orgName}
                </p>
                <p
                  className={`text-[clamp(7px,1.05cqi,11px)] font-semibold tracking-[0.1em] uppercase ${
                    isGoldSummit ? 'text-amber-200' : 'text-slate-600'
                  }`}
                >
                  ISSB &amp; ESG Executive Training Registry · Accra, Ghana
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {template.partner_logo_url ? (
                <img
                  src={template.partner_logo_url}
                  alt="Partner institution logo"
                  width={110}
                  height={46}
                  decoding="async"
                  className="h-[clamp(24px,5cqi,46px)] max-w-[110px] rounded bg-white/95 object-contain px-1.5 py-0.5"
                />
              ) : null}
              {cpdLabel ? (
                <span
                  style={{
                    borderColor: isGoldSummit ? '#FDE68A' : accent,
                    color: isGoldSummit ? '#FEF3C7' : primary,
                  }}
                  className="rounded-full border px-[clamp(8px,1.2cqi,14px)] py-[clamp(2px,0.4cqi,5px)] text-[clamp(7px,1.05cqi,11px)] font-bold tracking-wider uppercase tabular-nums"
                >
                  {cpdLabel}
                </span>
              ) : null}
            </div>
          </header>

          {/* Center Award Body */}
          <main
            className={`relative z-10 flex flex-1 flex-col justify-center py-[2.5%] ${
              isModern ? 'items-start text-left' : 'items-center text-center'
            }`}
          >
            <p
              style={{ color: secondary }}
              className="text-[clamp(7.5px,1.15cqi,12px)] font-bold tracking-[0.26em] uppercase"
            >
              Official Institutional Credential
            </p>

            <h1
              style={{
                color: primary,
                fontFamily: isSerifTitle
                  ? "Georgia, 'Times New Roman', serif"
                  : 'inherit',
              }}
              className="mt-[0.8%] text-[clamp(16px,3.7cqi,42px)] leading-tight font-bold tracking-tight"
            >
              {titleText}
            </h1>

            <p className="mt-[1.4%] text-[clamp(8px,1.25cqi,13px)] font-medium tracking-wide text-slate-600">
              {subtitleText}
            </p>

            {/* Recipient Name */}
            <p
              style={{
                fontFamily: isSerifTitle
                  ? "Georgia, 'Times New Roman', serif"
                  : 'inherit',
                borderColor: accent,
              }}
              className={`mt-[1.2%] border-b-2 pb-[0.8%] text-[clamp(16px,3.4cqi,38px)] leading-tight font-extrabold tracking-tight text-slate-950 ${
                isModern ? 'pr-8' : 'px-8'
              }`}
            >
              {data.recipient_name}
            </p>

            {data.organization ? (
              <p className="mt-[0.9%] text-[clamp(8px,1.3cqi,14px)] font-semibold text-slate-700">
                {data.organization}
              </p>
            ) : null}

            <p
              className={`mt-[1.6%] max-w-[82%] text-[clamp(8px,1.25cqi,13.5px)] leading-relaxed text-slate-700 ${
                isModern ? 'max-w-[90%]' : ''
              }`}
            >
              {bodyText}
            </p>

            <p
              style={{ color: primary }}
              className="mt-[1.2%] max-w-[86%] text-[clamp(10px,1.8cqi,20px)] leading-snug font-bold"
            >
              {data.program_title}
            </p>

            <p className="mt-[1%] text-[clamp(7.5px,1.1cqi,12px)] font-medium text-slate-600 tabular-nums">
              {completionDateFormatted
                ? `Completed ${completionDateFormatted} · Issued ${issueDateFormatted}`
                : `Issued ${issueDateFormatted}`}
            </p>
          </main>

          {/* Footer: 1–3 Signatories + Embossed Seal + QR Verification */}
          <footer className="relative z-10 flex items-end justify-between gap-4 border-t border-slate-200/80 pt-[2.2%]">
            {/* Signatories Area (supports wet-ink manual signing space OR transparent digital PNGs) */}
            <div className={`grid flex-1 gap-[clamp(10px,2.2cqi,26px)] ${sigGridCols}`}>
              {effectiveSignatories.map((sig, idx) => {
                const useDigitalImage =
                  enableDigitalSigs &&
                  sig.signing_mode === 'digital' &&
                  Boolean(sig.signature_url);
                return (
                  <div
                    key={`${sig.name}-${idx}`}
                    className={`flex flex-col ${isModern ? 'items-start text-left' : 'items-center text-center'}`}
                  >
                    {/* Dedicated signature zone: transparent PNG when enabled, or clean unobstructed white space for wet-ink signing */}
                    <div className="flex h-[clamp(24px,4.5cqi,48px)] w-full items-end justify-center pb-1">
                      {useDigitalImage && sig.signature_url ? (
                        <img
                          src={sig.signature_url}
                          alt={`Digital signature of ${sig.name}`}
                          width={140}
                          height={48}
                          decoding="async"
                          className="max-h-full max-w-[140px] object-contain mix-blend-multiply"
                        />
                      ) : null}
                    </div>
                    <div className="w-full border-t border-slate-700 pt-1">
                      <p className="truncate text-[clamp(8px,1.2cqi,12.5px)] font-bold text-slate-900">
                        {sig.name}
                      </p>
                      <p className="truncate text-[clamp(7px,0.95cqi,10.5px)] font-medium text-slate-600">
                        {sig.title}
                      </p>
                      {sig.organization ? (
                        <p className="truncate text-[clamp(6.5px,0.9cqi,9.5px)] text-slate-500">
                          {sig.organization}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Institutional Embossed Seal + QR Verification Code */}
            <div className="flex shrink-0 items-end gap-[clamp(8px,1.4cqi,16px)]">
              {showSeal ? (
                <div
                  style={{
                    borderColor: accent,
                    color: primary,
                  }}
                  className="flex h-[clamp(44px,8.5cqi,86px)] w-[clamp(44px,8.5cqi,86px)] flex-col items-center justify-center rounded-full border-2 border-dashed bg-amber-50/40 p-1.5 text-center"
                >
                  <div
                    style={{ borderColor: primary }}
                    className="flex h-full w-full flex-col items-center justify-center rounded-full border px-1"
                  >
                    <span
                      style={{ color: accent }}
                      className="text-[clamp(6px,0.8cqi,8.5px)] leading-tight font-extrabold tracking-widest uppercase"
                    >
                      {sealText}
                    </span>
                    <span
                      translate="no"
                      className="mt-0.5 text-[clamp(6px,0.75cqi,8px)] font-bold text-slate-700"
                    >
                      TSL ACADEMY
                    </span>
                  </div>
                </div>
              ) : null}

              {showQr ? (
                <div className="flex flex-col items-center text-center">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt={`Verify certificate ${data.certificate_code}`}
                      width={78}
                      height={78}
                      decoding="async"
                      className="h-[clamp(42px,8cqi,78px)] w-[clamp(42px,8cqi,78px)] rounded border border-slate-200 bg-white p-0.5"
                    />
                  ) : (
                    <div className="h-[clamp(42px,8cqi,78px)] w-[clamp(42px,8cqi,78px)] rounded border border-dashed border-slate-300 bg-slate-50" />
                  )}
                  <p
                    translate="no"
                    className="mt-0.5 font-mono text-[clamp(6px,0.85cqi,9px)] font-bold text-slate-800"
                  >
                    {data.certificate_code}
                  </p>
                  <p className="text-[clamp(5.5px,0.75cqi,8px)] text-slate-500">
                    tslsustainability.com/verify
                  </p>
                </div>
              ) : null}
            </div>
          </footer>

          {template.footer_note ? (
            <p className="relative z-10 mt-1.5 text-center text-[clamp(6px,0.85cqi,9px)] text-slate-500">
              {template.footer_note}
            </p>
          ) : null}
        </div>
      </article>
    </div>
  );
}

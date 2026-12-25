import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Calendar,
  Download,
  Eye,
  EyeOff,
  Handshake,
  Image as ImageIcon,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  PageHero,
  Section,
  Skeleton,
} from '../../components/ui';
import {
  CertificateRenderer,
  type CertificateData,
  type CertificateTemplateConfig,
} from '../../components/shared/CertificateRenderer';
import { CertificateQrScannerDialog } from '../../components/sections/engage/CertificateQrScannerDialog';
import {
  CertificateVerificationCard,
  type VerifiedCertificateRecord,
} from '../../components/sections/engage/CertificateVerificationCard';
import {
  extractCertificateCode,
  formatCertificateInput,
} from '../../components/sections/engage/engageUtils';
import { useCms } from '../../context/CmsContext';
import {
  normalizeCertificateFontPairing,
  normalizeCertificateStampMode,
  normalizePartnerBrandingConfig,
  normalizeWatermarkOpacity,
} from '../../lib/documentBranding';
import { formatDate } from '../../lib/format';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const SAMPLE_VERIFICATION_CODE = 'TSL-CERT-2026-IFRS-0001';

export function VerifyCertificatePage() {
  const { code: paramCode } = useParams<{ code?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, getSection } = useCms();
  const heroSection = getSection('verify', 'hero');

  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const initialCode = extractCertificateCode(paramCode || searchParams.get('code') || '');

  const [codeInput, setCodeInput] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [searchedCode, setSearchedCode] = useState<string | null>(null);
  const [record, setRecord] = useState<VerifiedCertificateRecord | null>(null);
  const [verifiedAtIso, setVerifiedAtIso] = useState<string>(() => new Date().toISOString());
  const [error, setError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [showCertPreview, setShowCertPreview] = useState(true);
  const [certExportBusy, setCertExportBusy] = useState<'print' | 'pdf' | 'png' | null>(null);
  const [certExportNotice, setCertExportNotice] = useState<string | null>(null);
  const certElementId = `tsl-verified-cert-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const rawRenderedMeta = useMemo<Record<string, unknown> | null>(() => {
    return record?.rendered_metadata && typeof record.rendered_metadata === 'object'
      ? (record.rendered_metadata as Record<string, unknown>)
      : null;
  }, [record]);

  const rawTemplateSnapshot = useMemo<Partial<CertificateTemplateConfig> | null>(() => {
    return rawRenderedMeta?.template && typeof rawRenderedMeta.template === 'object'
      ? (rawRenderedMeta.template as Partial<CertificateTemplateConfig>)
      : null;
  }, [rawRenderedMeta]);

  const normalizedPartnerBranding = useMemo(
    () => normalizePartnerBrandingConfig(rawTemplateSnapshot?.partner_branding_config),
    [rawTemplateSnapshot]
  );

  const resolvedValidUntil = useMemo<string | null>(() => {
    const fromMeta = rawRenderedMeta?.valid_until;
    if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();
    return null;
  }, [rawRenderedMeta]);

  const isRenewalDue = useMemo(() => {
    if (!resolvedValidUntil) return false;
    const parsed = Date.parse(resolvedValidUntil);
    if (!Number.isFinite(parsed)) return false;
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    return parsed < todayStart.getTime();
  }, [resolvedValidUntil]);

  const resolvedAccreditationCode = useMemo<string | null>(() => {
    if (
      typeof rawTemplateSnapshot?.accreditation_code === 'string' &&
      rawTemplateSnapshot.accreditation_code.trim()
    ) {
      return rawTemplateSnapshot.accreditation_code.trim();
    }
    if (
      typeof rawRenderedMeta?.accreditation_code === 'string' &&
      rawRenderedMeta.accreditation_code.trim()
    ) {
      return rawRenderedMeta.accreditation_code.trim();
    }
    return null;
  }, [rawTemplateSnapshot, rawRenderedMeta]);

  const resolvedCertTemplate = useMemo<CertificateTemplateConfig>(() => {
    const snap = rawTemplateSnapshot;

    return {
      layout_style: snap?.layout_style || 'classic_institutional',
      orientation: snap?.orientation === 'portrait' ? 'portrait' : 'landscape',
      primary_color: snap?.primary_color || '#024526',
      secondary_color: snap?.secondary_color || '#0C6460',
      accent_color: snap?.accent_color || '#B45309',
      logo_url: snap?.logo_url || settings.logo_url,
      partner_logo_url: snap?.partner_logo_url || null,
      title_text: snap?.title_text || 'Certificate of Completion',
      subtitle_text: snap?.subtitle_text || 'This official credential is awarded to',
      body_template:
        snap?.body_template ||
        'For successfully completing the executive curriculum and institutional assessment requirements of {program_title}.',
      footer_note: snap?.footer_note || null,
      cpd_hours_label:
        snap?.cpd_hours_label ||
        (typeof rawRenderedMeta?.cpd_credits === 'string' ? rawRenderedMeta.cpd_credits : null),
      show_seal: snap?.show_seal ?? true,
      show_qr: snap?.show_qr ?? snap?.show_qr_verification ?? true,
      show_border: snap?.show_border ?? true,
      enable_digital_signatures: Boolean(snap?.enable_digital_signatures),
      signatories: snap?.signatories,
      background_image_url: snap?.background_image_url || null,
      seal_text: snap?.seal_text || 'ISSB TRAINING PARTNER',
      serial_prefix: snap?.serial_prefix || null,
      accreditation_code: resolvedAccreditationCode,
      validity_years: snap?.validity_years ?? null,
      font_pairing: snap?.font_pairing
        ? normalizeCertificateFontPairing(snap.font_pairing)
        : null,
      stamp_mode: snap?.stamp_mode
        ? normalizeCertificateStampMode(snap.stamp_mode)
        : undefined,
      stamp_image_url: snap?.stamp_image_url || null,
      watermark_enabled: Boolean(snap?.watermark_enabled),
      watermark_image_url: snap?.watermark_image_url || null,
      watermark_opacity:
        snap?.watermark_opacity !== undefined && snap?.watermark_opacity !== null
          ? normalizeWatermarkOpacity(snap.watermark_opacity)
          : undefined,
      partner_branding_config: normalizedPartnerBranding,
    };
  }, [
    rawTemplateSnapshot,
    rawRenderedMeta,
    settings.logo_url,
    resolvedAccreditationCode,
    normalizedPartnerBranding,
  ]);

  const isRecordValid = Boolean(
    record && record.is_valid && (record.status || '').trim().toLowerCase() === 'valid'
  );

  usePageSeo({
    title: searchedCode
      ? `Certificate Verification: ${searchedCode}`
      : 'Verify TSL Academy Certificate',
    description:
      'Authenticate an official TSL Academy IFRS S1/S2 workshop or ESG executive training certificate using its unique verification code or printed QR seal.',
    path: initialCode ? `/verify/${encodeURIComponent(initialCode)}` : '/verify',
    noIndex: Boolean(initialCode || searchedCode),
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'Public Certificate Registry & Credential Check',
        description:
          'Check the authenticity of official TSL Academy executive training certificates by code or QR seal.',
        path: '/verify',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Verify Certificate', path: '/verify' },
      ]),
    ],
  });

  const runVerification = useCallback(async (rawCode: string) => {
    const clean = extractCertificateCode(rawCode);
    if (clean.length < 4) {
      setError(
        'Enter a valid certificate code of at least 4 characters (for example, TSL-CERT-2026-IFRS-0001).'
      );
      setLiveStatus('Enter a valid certificate code of at least 4 characters.');
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    setError(null);
    setSearchedCode(clean);
    setLiveStatus(`Verifying certificate ${clean}…`);

    try {
      if (!isSupabaseConfigured) {
        setError('The certificate verification registry is currently unavailable.');
        setRecord(null);
        setLiveStatus('Verification registry is currently unavailable.');
        return;
      }

      const { data, error: rpcError } = await supabase.rpc('verify_certificate', {
        cert_code: clean,
      });

      if (rpcError) {
        setError('Could not query the verification registry right now. Please try again.');
        setRecord(null);
        setLiveStatus('Could not query the verification registry.');
      } else {
        const first = Array.isArray(data)
          ? (data[0] as VerifiedCertificateRecord | undefined)
          : undefined;
        setRecord(first ?? null);
        setVerifiedAtIso(new Date().toISOString());
        if (first) {
          setLiveStatus(
            first.is_valid
              ? `Authentic credential confirmed for ${first.recipient_name}.`
              : `Credential found with status ${first.status}.`
          );
        } else {
          setLiveStatus(`No matching certificate record found for ${clean}.`);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      setCodeInput(initialCode);
      void runVerification(initialCode);
    } else {
      setCodeInput('');
      setSearchedCode('');
      setRecord(null);
      setError(null);
      setLiveStatus('');
    }
  }, [initialCode, runVerification]);

  function submitCode(rawValue: string) {
    const clean = extractCertificateCode(rawValue);
    setCodeInput(clean);
    if (clean.length < 4) {
      setError(
        'Enter a valid certificate code of at least 4 characters (for example, TSL-CERT-2026-IFRS-0001).'
      );
      inputRef.current?.focus();
      return;
    }
    if (clean === initialCode) {
      void runVerification(clean);
    } else {
      navigate(`/verify/${encodeURIComponent(clean)}`, { replace: true });
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitCode(codeInput);
  }

  const primaryEmail = settings.primary_email || 'info@tslsustainability.com';

  const verifiedCertData = useMemo<CertificateData | null>(() => {
    if (!record) return null;
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://tslsustainability.com';
    return {
      certificate_code: record.certificate_code,
      recipient_name: record.recipient_name,
      organization: record.organization,
      program_title: record.program_title,
      event_title: record.event_title,
      completion_date: record.completion_date,
      issue_date: record.issue_date,
      valid_until: resolvedValidUntil,
      accreditation_code: resolvedAccreditationCode,
      cpd_credits:
        record.rendered_metadata &&
        typeof record.rendered_metadata === 'object' &&
        typeof (record.rendered_metadata as Record<string, unknown>).cpd_credits === 'string'
          ? String((record.rendered_metadata as Record<string, unknown>).cpd_credits)
          : null,
      verify_url: `${origin}/verify/${encodeURIComponent(record.certificate_code)}`,
    };
  }, [record, resolvedValidUntil, resolvedAccreditationCode]);

  async function handleVerifiedCertExport(mode: 'print' | 'pdf' | 'png') {
    if (!verifiedCertData || certExportBusy) return;
    setCertExportBusy(mode);
    setCertExportNotice(null);
    try {
      const {
        printCertificateExact,
        downloadCertificatePdf,
        downloadCertificateImage300Dpi,
      } = await import('../../lib/certificateExport');
      const opts = {
        orgName: settings.org_name || 'TSL Sustainability & TSL Academy',
        orgLogoUrl: settings.logo_url,
        filenameBase: `TSL-Certificate-${verifiedCertData.certificate_code}`,
      };
      if (mode === 'print') {
        await printCertificateExact(resolvedCertTemplate, verifiedCertData, opts);
      } else if (mode === 'pdf') {
        const file = await downloadCertificatePdf(resolvedCertTemplate, verifiedCertData, opts);
        setCertExportNotice(`Downloaded high-resolution A4 PDF (${file}).`);
      } else {
        const res = await downloadCertificateImage300Dpi(
          resolvedCertTemplate,
          verifiedCertData,
          opts
        );
        setCertExportNotice(
          `Downloaded ${res.dpi} DPI HD PNG (${res.filename} · ${res.width}×${res.height}px).`
        );
      }
    } catch {
      setCertExportNotice('Unable to generate certificate export. Please try again.');
    } finally {
      setCertExportBusy(null);
    }
  }

  return (
    <>
      <div className="no-print">
        <PageHero
          eyebrow={heroSection?.eyebrow || 'TSL Academy Registry'}
          title={heroSection?.title || 'Verify Certificate Authenticity'}
          lede={
            heroSection?.subtitle ||
            'Employers, regulators, audit committees, and participants can confirm the authenticity and standing of any certificate issued by TSL Sustainability and TSL Academy.'
          }
          breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Verify Certificate' }]}
        />
      </div>

      <Section tone="plain" padding="md" container="default" containerClassName="max-w-4xl">
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </div>

        {/* Lookup Card */}
        <search className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)] sm:p-8">
          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor={inputId} className="block text-sm font-bold text-slate-900">
              Certificate Verification Code
            </label>
            <p id={`${inputId}-hint`} className="mt-1 text-xs leading-relaxed text-slate-600">
              Enter or paste the code printed beneath the QR verification seal (for example,{' '}
              <code
                translate="no"
                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800"
              >
                {SAMPLE_VERIFICATION_CODE}
              </code>
              ), or scan the certificate QR code using your device camera.
            </p>

            <div className="mt-3.5 flex flex-col gap-3 md:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  id={inputId}
                  name="certificate_code"
                  type="text"
                  enterKeyHint="search"
                  spellCheck={false}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  autoComplete="off"
                  value={codeInput}
                  aria-invalid={Boolean(error)}
                  aria-describedby={
                    error ? `${inputId}-hint ${inputId}-err` : `${inputId}-hint`
                  }
                  onChange={(e) => {
                    setCodeInput(formatCertificateInput(e.target.value));
                    if (error) setError(null);
                  }}
                  placeholder="TSL-CERT-2026-IFRS-0001…"
                  className={`w-full rounded-xl border bg-white py-3 pr-11 pl-11 font-mono text-sm font-semibold text-slate-900 uppercase placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 sm:text-base ${
                    error ? 'border-rose-600 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {codeInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCodeInput('');
                      setError(null);
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear certificate code"
                    className="absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-wrap gap-2.5 sm:flex-nowrap">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={loading}
                  loadingText="Verifying…"
                  iconLeft={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  className="flex-1 sm:flex-none"
                >
                  Verify Credential
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={() => setScannerOpen(true)}
                  iconLeft={<QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  className="flex-1 sm:flex-none"
                >
                  Scan QR
                </Button>
              </div>
            </div>

            {error ? (
              <p
                id={`${inputId}-err`}
                role="alert"
                className="mt-3 flex items-start gap-2 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600">
              <span>Want to view a sample certificate check?</span>
              <button
                type="button"
                onClick={() => submitCode(SAMPLE_VERIFICATION_CODE)}
                className="inline-flex min-h-11 touch-manipulation items-center font-semibold text-[#0C6460] underline-offset-4 hover:underline"
              >
                Check sample code <span translate="no" className="ml-1 font-mono">{SAMPLE_VERIFICATION_CODE}</span>
              </button>
            </div>
          </form>
        </search>

        {/* Verification Output */}
        <div className="mt-8">
          {loading ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8">
              <Skeleton variant="line" count={5} />
            </div>
          ) : null}

          {!loading && searchedCode && !record && !error ? (
            <div
              role="status"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-6 sm:p-8"
            >
              <div className="flex items-start gap-4">
                <XCircle
                  className="mt-0.5 h-6 w-6 shrink-0 text-rose-700"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-wider text-rose-800 uppercase">
                    Status: Not Found
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-rose-950">
                    No Matching Certificate Record Found
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-rose-900">
                    Certificate code{' '}
                    <strong translate="no" className="font-mono">
                      {searchedCode}
                    </strong>{' '}
                    does not match a record in the <span translate="no">TSL Academy</span> registry.
                    Check the exact characters printed on the certificate (including hyphens and
                    zeroes versus the letter O), or contact our registry desk at{' '}
                    <a
                      href={`mailto:${primaryEmail}`}
                      translate="no"
                      className="font-semibold underline underline-offset-2"
                    >
                      {primaryEmail}
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {!loading && record ? (
            <div className="space-y-8">
              <CertificateVerificationCard
                record={record}
                orgName={settings.org_name || 'TSL Sustainability'}
                logoUrl={settings.logo_url}
                verifiedAtIso={verifiedAtIso}
              />

              {/* Frozen Snapshot Accreditation, Renewal Standing & Co-Issuing Partners */}
              {resolvedAccreditationCode ||
              resolvedValidUntil ||
              normalizedPartnerBranding.header_co_issuers.length > 0 ||
              normalizedPartnerBranding.client_co_brand ||
              normalizedPartnerBranding.footer_sponsors.length > 0 ? (
                <section
                  aria-label="Accreditation standing and co-issuing partners"
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)] sm:p-7"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                    <div className="flex items-center gap-2.5">
                      <Handshake className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Accreditation Standing &amp; Co-Issuing Partners
                        </h2>
                        <p className="text-xs text-slate-600">
                          Preserved permanently from the original credential issuance record.
                        </p>
                      </div>
                    </div>
                    {resolvedValidUntil ? (
                      <Badge
                        label={isRenewalDue ? 'Renewal Due' : 'Active'}
                        tone={isRenewalDue ? 'amber' : 'emerald'}
                        size="md"
                      />
                    ) : null}
                  </div>

                  {resolvedAccreditationCode || resolvedValidUntil ? (
                    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                      {resolvedAccreditationCode ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                          <dt className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                            Accreditation Reference Code
                          </dt>
                          <dd className="mt-1 font-mono text-sm font-bold text-[#024526]">
                            {resolvedAccreditationCode}
                          </dd>
                        </div>
                      ) : null}
                      {resolvedValidUntil ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                          <dt className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                            Validity / Renewal Date
                          </dt>
                          <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 tabular-nums">
                            <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                            <span>{formatDate(resolvedValidUntil)}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                isRenewalDue
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-emerald-100 text-emerald-900'
                              }`}
                            >
                              {isRenewalDue ? 'Renewal Due' : 'Active'}
                            </span>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}

                  {normalizedPartnerBranding.header_co_issuers.length > 0 ? (
                    <div className="mt-5">
                      <p className="text-[11px] font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                        Co-Issuing Institutions
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        {normalizedPartnerBranding.header_co_issuers.map((partner, idx) => (
                          <div
                            key={partner.partner_id || partner.slug || `${partner.name}-${idx}`}
                            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                          >
                            <img
                              src={partner.logo_url}
                              alt={`${partner.name} logo`}
                              width={72}
                              height={32}
                              decoding="async"
                              className="h-8 max-w-[72px] rounded bg-white object-contain p-1"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900">{partner.name}</p>
                              {partner.role_label ? (
                                <p className="text-[11px] text-slate-600">{partner.role_label}</p>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {normalizedPartnerBranding.client_co_brand ? (
                    <div className="mt-5">
                      <p className="text-[11px] font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                        {normalizedPartnerBranding.client_co_brand.role_label ||
                          'Executive Programme Delivered For'}
                      </p>
                      <div className="mt-2 inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5">
                        <img
                          src={normalizedPartnerBranding.client_co_brand.logo_url}
                          alt={`${normalizedPartnerBranding.client_co_brand.name} logo`}
                          width={80}
                          height={32}
                          decoding="async"
                          className="h-8 max-w-[80px] rounded bg-white object-contain p-1"
                        />
                        <span className="text-sm font-bold text-slate-900">
                          {normalizedPartnerBranding.client_co_brand.name}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {normalizedPartnerBranding.footer_sponsors.length > 0 ? (
                    <div className="mt-5 border-t border-slate-200/80 pt-4">
                      <p className="text-[11px] font-bold tracking-[0.12em] text-slate-500 uppercase">
                        {normalizedPartnerBranding.footer_label}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        {normalizedPartnerBranding.footer_sponsors.map((sp, idx) => (
                          <div
                            key={sp.partner_id || sp.slug || `${sp.name}-${idx}`}
                            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                          >
                            <img
                              src={sp.logo_url}
                              alt={`${sp.name} logo`}
                              width={64}
                              height={24}
                              decoding="async"
                              className="h-6 max-w-[64px] object-contain"
                            />
                            <span className="text-xs font-semibold text-slate-700">{sp.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {isRecordValid ? (
                <section
                  aria-label="Official printable certificate"
                  className="no-print rounded-3xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)] sm:p-7"
                >
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFFDFC] text-[#0C6460]">
                        <Award className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Official TSL Academy Certificate
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Official A4 credential layout ready for institutional archival or printing.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setShowCertPreview((prev) => !prev)}
                        iconLeft={
                          showCertPreview ? (
                            <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          )
                        }
                      >
                        {showCertPreview ? 'Hide Preview' : 'Preview'}
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-cta="verify_print_official_certificate"
                        loading={certExportBusy === 'print'}
                        loadingText="Preparing…"
                        disabled={certExportBusy !== null && certExportBusy !== 'print'}
                        onClick={() => void handleVerifiedCertExport('print')}
                        iconLeft={<Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Print
                      </Button>

                      <a
                        href={`/api/my-pass?action=download_certificate_pdf&code=${encodeURIComponent(record.certificate_code)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={`TSL-Certificate-${record.certificate_code}.pdf`}
                        data-cta="verify_download_archival_server_pdf"
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#024526] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0C6460]"
                      >
                        <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Download Archival PDF</span>
                      </a>

                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        data-cta="verify_download_certificate_pdf"
                        loading={certExportBusy === 'pdf'}
                        loadingText="Building PDF…"
                        disabled={certExportBusy !== null && certExportBusy !== 'pdf'}
                        onClick={() => void handleVerifiedCertExport('pdf')}
                        iconLeft={<Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        High-Res PDF
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-cta="verify_download_certificate_300dpi_png"
                        loading={certExportBusy === 'png'}
                        loadingText="Rendering 300 DPI…"
                        disabled={certExportBusy !== null && certExportBusy !== 'png'}
                        onClick={() => void handleVerifiedCertExport('png')}
                        iconLeft={<ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        HD 300 DPI Image
                      </Button>
                    </div>
                  </div>

                  {certExportNotice ? (
                    <p
                      role="status"
                      className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-950"
                    >
                      {certExportNotice}
                    </p>
                  ) : null}

                  {showCertPreview && verifiedCertData ? (
                    <div className="mt-5 overflow-x-auto rounded-2xl bg-slate-100/90 p-3 sm:p-5">
                      <CertificateRenderer
                        elementId={certElementId}
                        template={resolvedCertTemplate}
                        orgName={settings.org_name || 'TSL Sustainability & TSL Academy'}
                        orgLogoUrl={settings.logo_url}
                        data={verifiedCertData}
                      />
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Registry Privacy & Verification Policy Note */}
        <aside
          aria-label="About certificate verification"
          className="no-print mt-10 rounded-2xl border border-slate-200 bg-slate-50/80 p-5 text-sm text-slate-700 sm:p-6"
        >
          <h2 className="text-base font-bold text-slate-900">
            About the <span translate="no">TSL Academy</span> Verification Registry
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Every certificate issued by <span translate="no">TSL Academy</span> carries a unique
            alphanumeric identifier and QR code linked directly to this registry. To protect
            participant privacy under the Ghana Data Protection Act, 2012 (Act 843), public
            verification requires an exact certificate code and displays only credential standing,
            recipient name, institutional affiliation where recorded, programme title, and dates.
          </p>
        </aside>
      </Section>

      {/* Camera & Image-Upload Fallback QR Scanner Dialog */}
      <CertificateQrScannerDialog
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onCodeDetected={(code) => {
          setScannerOpen(false);
          submitCode(code);
        }}
        onFallbackToManual={() => {
          setScannerOpen(false);
          window.requestAnimationFrame(() => {
            inputRef.current?.focus();
          });
        }}
      />
    </>
  );
}

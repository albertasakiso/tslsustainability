import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatDate } from '../../../lib/format';
import { Badge, Button, useToast } from '../../ui';

export interface VerifiedCertificateRecord {
  certificate_code: string;
  status: string;
  is_valid: boolean;
  recipient_name: string;
  organization: string | null;
  program_title: string;
  completion_date: string | null;
  issue_date: string;
  event_title: string | null;
  event_slug: string | null;
  program_slug: string | null;
  rendered_metadata: unknown;
}

interface CertificateVerificationCardProps {
  record: VerifiedCertificateRecord;
  orgName: string;
  logoUrl?: string | null;
  verifiedAtIso: string;
}

interface SafeCredentialMeta {
  accreditation: string | null;
  cpdCredits: string | null;
  deliveryMode: string | null;
  isSample: boolean;
}

/**
 * Strictly allowlists only non-PII accreditation metadata from rendered_metadata
 * so no unexpected personal fields can ever surface in the public statement.
 */
function extractSafeMetadata(raw: unknown): SafeCredentialMeta {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { accreditation: null, cpdCredits: null, deliveryMode: null, isSample: false };
  }
  const obj = raw as Record<string, unknown>;
  const asCleanString = (val: unknown) =>
    typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 120
      ? val.trim()
      : null;

  return {
    accreditation: asCleanString(obj.accreditation),
    cpdCredits: asCleanString(obj.cpd_credits),
    deliveryMode: asCleanString(obj.delivery_mode),
    isSample: Boolean(obj.is_verification_sample),
  };
}

export function CertificateVerificationCard({
  record,
  orgName,
  logoUrl,
  verifiedAtIso,
}: CertificateVerificationCardProps) {
  const { notify } = useToast();
  const normalizedStatus = (record.status || '').trim().toLowerCase();
  const isValid = Boolean(record.is_valid && normalizedStatus === 'valid');
  const isRevoked = normalizedStatus === 'revoked';
  const meta = extractSafeMetadata(record.rendered_metadata);

  const verifiedTimestamp = formatDate(verifiedAtIso, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  const bannerClasses = isValid
    ? 'bg-[#024526] text-white'
    : isRevoked
      ? 'bg-[#991B1B] text-white'
      : 'bg-[#92400E] text-white';

  const borderClasses = isValid
    ? 'border-[#024526]'
    : isRevoked
      ? 'border-[#991B1B]'
      : 'border-[#92400E]';

  const statusBadgeTone = isValid ? 'emerald' : isRevoked ? 'rose' : 'amber';
  const statusLabel = isValid
    ? 'Status: Valid'
    : isRevoked
      ? 'Status: Revoked'
      : `Status: ${record.status ? record.status.toUpperCase() : 'UNVERIFIED'}`;

  const statusHeading = isValid
    ? 'Authentic Credential Confirmed'
    : isRevoked
      ? 'Revoked Credential'
      : `Credential Status: ${record.status.toUpperCase()}`;

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(record.certificate_code);
      notify({
        title: 'Certificate ID copied',
        description: `${record.certificate_code} copied to your clipboard.`,
        tone: 'success',
      });
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <article
      className={`overflow-hidden rounded-3xl border-2 bg-white shadow-[var(--shadow-md)] ${borderClasses}`}
    >
      {/* Authoritative Status Banner — Colour + Icon + Explicit Text */}
      <div
        data-theme="dark"
        className={`flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8 ${bannerClasses}`}
      >
        <div className="flex min-w-0 items-center gap-3.5">
          {isValid ? (
            <CheckCircle2
              className="h-6 w-6 shrink-0 text-emerald-300"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : isRevoked ? (
            <XCircle
              className="h-6 w-6 shrink-0 text-rose-200"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="h-6 w-6 shrink-0 text-amber-200"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-white/85 uppercase">
              Official Registry Verification Statement
            </p>
            <h2 className="mt-0.5 text-xl font-bold tracking-tight text-white">{statusHeading}</h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold tracking-wider uppercase ${
              isValid
                ? 'border-emerald-300/50 bg-emerald-950/50 text-emerald-100'
                : isRevoked
                  ? 'border-rose-200/50 bg-rose-950/50 text-rose-100'
                  : 'border-amber-200/50 bg-amber-950/50 text-amber-100'
            }`}
          >
            {statusLabel}
          </span>

          <Button
            variant="inverse"
            size="md"
            onClick={() => window.print()}
            className="no-print"
            iconLeft={<Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          >
            Print Statement
          </Button>
        </div>
      </div>

      {/* Revocation / Non-Valid Notice Strip */}
      {!isValid ? (
        <div
          role="alert"
          className={`border-b px-6 py-4 text-sm sm:px-8 ${
            isRevoked
              ? 'border-rose-200 bg-rose-50 text-rose-950'
              : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          {isRevoked ? (
            <p>
              <strong>Revocation Notice:</strong> This certificate record has been revoked in the{' '}
              <span translate="no">TSL Academy</span> registry and should not be relied upon as an
              active credential.
            </p>
          ) : (
            <p>
              <strong>Status Notice:</strong> This credential is recorded with status{' '}
              <strong className="uppercase">{record.status}</strong> and is not currently valid.
            </p>
          )}
        </div>
      ) : null}

      {/* Statement Body */}
      <div className="p-6 sm:p-8">
        {/* Issuer Seal + Status Badge Header */}
        <div className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#0C6460]/30 bg-white p-1 shadow-[var(--shadow-xs)]">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={`${orgName} official emblem`}
                  width={56}
                  height={56}
                  decoding="async"
                  className="h-full w-full rounded-full object-contain"
                />
              ) : (
                <ShieldCheck
                  className="h-6 w-6 text-[#024526]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                Issuing Institution Seal
              </p>
              <p translate="no" className="mt-0.5 text-base font-bold text-slate-900">
                {orgName} / TSL Academy
              </p>
              <p className="text-xs text-slate-600">
                {meta.accreditation || 'ISSB Training Partner'} · Accra, Ghana
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Badge label={statusLabel} tone={statusBadgeTone} size="md" />
            {meta.isSample ? (
              <Badge label="Verification Portal Sample Record" tone="slate" />
            ) : null}
          </div>
        </div>

        {/* Recipient & Certificate ID */}
        <div className="mt-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
              Awarded Recipient
            </p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {record.recipient_name}
            </p>
            {record.organization ? (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <Building2
                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{record.organization}</span>
              </p>
            ) : null}
          </div>

          <div className="shrink-0 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] px-4 py-3">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
              Certificate Code
            </p>
            <div className="mt-1 flex items-center gap-2">
              <code
                translate="no"
                className="font-mono text-sm font-bold text-[#024526] tabular-nums sm:text-base"
              >
                {record.certificate_code}
              </code>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label="Copy certificate code"
                className="no-print inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-lg text-[#0C6460] transition-colors hover:bg-white"
              >
                <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Programme, Event & Dates */}
        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
              <Award className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Programme / Workshop Completed
            </dt>
            <dd className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
              {record.program_title}
            </dd>
            {record.event_title && record.event_title !== record.program_title ? (
              <dd className="mt-1 text-sm text-slate-600">Convening: {record.event_title}</dd>
            ) : null}
          </div>

          {record.completion_date ? (
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Completion Date
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                {formatDate(record.completion_date)}
              </dd>
            </div>
          ) : null}

          <div>
            <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
              <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
              Date Issued
            </dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {formatDate(record.issue_date)}
            </dd>
          </div>

          {meta.cpdCredits ? (
            <div>
              <dt className="text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
                Continuing Professional Development
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                {meta.cpdCredits}
              </dd>
            </div>
          ) : null}

          {meta.deliveryMode ? (
            <div>
              <dt className="text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">
                Delivery Format
              </dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900">{meta.deliveryMode}</dd>
            </div>
          ) : null}
        </dl>

        {/* Registry Statement Footer & Links */}
        <div className="mt-8 flex flex-col justify-between gap-4 border-t border-slate-200 pt-5 text-xs text-slate-600 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <p>
              Confirmed against the <strong translate="no">{orgName} / TSL Academy</strong> public
              credential registry on <span className="tabular-nums">{verifiedTimestamp}</span>.
            </p>
            <p className="font-mono text-[11px] text-slate-600">
              Registry URL: https://tslsustainability.com/verify/
              {encodeURIComponent(record.certificate_code)}
            </p>
          </div>

          <div className="no-print flex shrink-0 flex-wrap items-center gap-4">
            {record.program_slug ? (
              <Link
                to={`/academy/${record.program_slug}`}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#0C6460] underline-offset-4 hover:underline"
              >
                View Programme
                <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : null}
            {record.event_slug ? (
              <Link
                to={`/events/${record.event_slug}`}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#0C6460] underline-offset-4 hover:underline"
              >
                View Event
                <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

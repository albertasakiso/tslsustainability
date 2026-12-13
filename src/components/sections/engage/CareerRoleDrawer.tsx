import { useId, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  Clock,
  Link2,
  MapPin,
  X,
} from 'lucide-react';
import type { CareerOpeningRow } from '../../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import { asStringArray, formatDate } from '../../../lib/format';
import { Badge, Button, useToast } from '../../ui';

interface CareerRoleDrawerProps {
  role: CareerOpeningRow | null;
  open: boolean;
  onClose: () => void;
  onApply: (role: CareerOpeningRow) => void;
}

function splitToPlainParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function ensureSentencePunctuation(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export function CareerRoleDrawer({ role, open, onClose, onApply }: CareerRoleDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  const { notify } = useToast();

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  const requirements = role ? asStringArray(role.requirements) : [];
  const descriptionParagraphs = role?.description ? splitToPlainParagraphs(role.description) : [];

  async function handleCopyLink() {
    if (!role || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/careers?role=${encodeURIComponent(role.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      notify({
        title: 'Role link copied',
        description: `Direct link for ${role.title} copied to your clipboard.`,
        tone: 'success',
      });
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      notify({
        title: 'Copy link manually',
        description: shareUrl,
        tone: 'info',
      });
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="mr-0 ml-auto h-dvh max-h-dvh w-full max-w-2xl rounded-none border-y-0 border-r-0 border-l border-slate-200 bg-white p-0 sm:rounded-l-2xl"
      style={{
        maxBlockSize: '100dvh',
        maxInlineSize: 'min(42rem, 100vw)',
        marginBlock: 0,
        marginInlineEnd: 0,
      }}
      {...getClosedByProps('any')}
    >
      {role ? (
        <div className="flex h-full flex-col">
          {/* Drawer Header */}
          <div className="border-b border-slate-200 bg-[#024526] px-5 py-5 text-white sm:px-7 sm:py-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {role.department ? <Badge label={role.department} tone="inverse" /> : null}
                  {role.employment_type ? (
                    <Badge label={role.employment_type} tone="inverse" />
                  ) : null}
                </div>
                <h1 id={titleId} className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
                  {role.title}
                </h1>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-emerald-100">
                  {role.location ? (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                      {role.location}
                    </span>
                  ) : null}
                  {role.deadline ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                      Applications close {formatDate(role.deadline)}
                    </span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                autoFocus
                onClick={onClose}
                aria-label="Close role specification"
                className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-7">
            {role.summary ? (
              <section aria-label="Role summary">
                <h3 className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Position Overview
                </h3>
                <p className="mt-2 text-base leading-relaxed font-medium text-slate-900">
                  {role.summary}
                </p>
              </section>
            ) : null}

            {descriptionParagraphs.length > 0 ? (
              <section aria-label="Role responsibilities">
                <h3 className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Responsibilities and Scope
                </h3>
                <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-slate-700">
                  {descriptionParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ) : null}

            {requirements.length > 0 ? (
              <section aria-label="Qualifications and requirements">
                <h3 className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Qualifications and Experience
                </h3>
                <ul role="list" className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-700">
                  {requirements.map((req, idx) => (
                    <li
                      key={`${role.id}-req-${idx}`}
                      className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0C6460]"
                      />
                      <span>{ensureSentencePunctuation(req)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section
              aria-label="Working arrangement and application notice"
              className="rounded-2xl border border-[#0C6460]/20 bg-[#EFFDFC]/70 p-4 text-sm text-slate-700"
            >
              <div className="flex items-start gap-3">
                <Building2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#024526]">
                    Working Arrangement and Recruitment Process
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700">
                    This position operates on a hybrid schedule anchored at TSL Sustainability’s
                    Accra office in Teshie-Nungua Estates. Applications are reviewed by our People
                    and Talent team, and shortlisted candidates are contacted directly.
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Sticky Drawer Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-7">
            <Button
              variant="secondary"
              size="md"
              onClick={handleCopyLink}
              iconLeft={
                copied ? (
                  <Check className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )
              }
            >
              {copied ? 'Link Copied' : 'Copy Role Link'}
            </Button>

            <div className="flex items-center gap-2.5">
              <Button variant="ghost" size="md" onClick={onClose}>
                Close
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => onApply(role)}
                iconLeft={<Briefcase className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Apply for This Role
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

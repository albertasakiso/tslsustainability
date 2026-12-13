import { useId, useRef } from 'react';
import { ArrowRight, Mail, X } from 'lucide-react';
import { Button, ButtonLink, MediaFrame } from '../../ui';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import { TSL_STORAGE_PUBLIC_BASE } from '../../../lib/mediaDefaults';

export interface LeadershipMember {
  name?: string;
  role?: string;
  photo_url?: string;
  bio?: string;
  email?: string;
  focus_areas?: string[];
}

export function LeadershipProfileDialog({
  member,
  open,
  onClose,
}: {
  member: LeadershipMember | null;
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useModalDialog(dialogRef, open && Boolean(member), onClose, { lightDismiss: true });

  const name = member?.name || 'Leadership Profile';
  const role = member?.role || 'TSL Sustainability';
  const photo = member?.photo_url || `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-2xl p-0"
      {...getClosedByProps('any')}
    >
      {member ? (
        <div className="flex flex-col bg-white">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                Leadership Profile
              </p>
              <h1 id={headingId} className="mt-1 text-xl font-bold tracking-tight text-white">
                {name}
              </h1>
              <p className="mt-1 text-xs font-medium text-emerald-100/90">{role}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close profile for ${name}`}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-6 p-6 sm:grid-cols-12 sm:p-7">
            <div className="sm:col-span-5">
              <MediaFrame
                src={photo}
                alt={name}
                kind="portrait"
                ratio="4/5"
                width={480}
                height={600}
              />
            </div>

            <div className="flex min-w-0 flex-col sm:col-span-7">
              <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                Biography &amp; Mandate
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 whitespace-pre-line sm:text-base">
                {member.bio ||
                  'Member of the TSL Sustainability executive and advisory team based in Accra, Ghana.'}
              </p>

              {member.email ? (
                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[11px] font-semibold tracking-[0.1em] text-slate-500 uppercase">
                    Direct Correspondence
                  </p>
                  <a
                    href={`mailto:${member.email}`}
                    className="mt-1.5 inline-flex items-center gap-2 text-sm font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
                  >
                    <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="break-all">{member.email}</span>
                  </a>
                </div>
              ) : null}

              <div className="mt-auto flex flex-wrap items-center justify-end gap-3 pt-6">
                <ButtonLink
                  to="/contact"
                  variant="secondary"
                  size="sm"
                  onClick={onClose}
                  iconRight={
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  Contact Accra Office
                </ButtonLink>
                <Button variant="primary" size="sm" onClick={onClose} autoFocus>
                  Close Profile
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

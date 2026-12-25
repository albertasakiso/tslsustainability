import { useId, useRef, useState } from 'react';
import { ArrowRight, Mail, X } from 'lucide-react';
import { Button, ButtonLink } from '../../ui';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';

export interface LeadershipMember {
  name?: string;
  role?: string;
  photo_url?: string | null;
  bio?: string;
  email?: string;
  focus_areas?: string[];
}

const HONORIFIC_TOKENS = new Set([
  'dr',
  'dr.',
  'ing',
  'ing.',
  'dr.-ing.',
  'mr',
  'mr.',
  'ms',
  'ms.',
  'mrs',
  'mrs.',
  'prof',
  'prof.',
  'rev',
  'rev.',
]);

export function getMemberInitials(name?: string | null): string {
  if (!name) return 'TS';
  const words = name
    .replace(/[^a-zA-Z\s.-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !HONORIFIC_TOKENS.has(token.toLowerCase()));
  if (words.length === 0) return 'TS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function TeamMemberPortrait({
  photoUrl,
  name,
  role,
  className = '',
}: {
  photoUrl?: string | null;
  name?: string;
  role?: string;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const cleanUrl = typeof photoUrl === 'string' ? photoUrl.trim() : '';
  const showPhoto = Boolean(cleanUrl && failedUrl !== cleanUrl);
  const initials = getMemberInitials(name);

  return (
    <div
      className={`relative aspect-[4/5] w-full overflow-hidden border border-slate-200 bg-slate-100 ${className}`}
    >
      {showPhoto ? (
        <img
          src={cleanUrl}
          alt={name || 'TSL Sustainability leadership member'}
          width={480}
          height={600}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(cleanUrl)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div
          role="img"
          aria-label={`${name || 'TSL Sustainability team member'} executive monogram crest`}
          className="relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#022c22] via-[#024526] to-[#0C6460] px-5 text-center text-white"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-xl border border-white/15"
          />
          <div
            aria-hidden="true"
            className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-amber-300/65 bg-white/10 font-display text-2xl font-bold tracking-wider text-white shadow-xs"
          >
            {initials}
          </div>
          <p className="mt-4 max-w-[14rem] text-[11px] font-semibold tracking-[0.16em] text-amber-200/95 uppercase">
            TSL Sustainability
          </p>
          {role ? (
            <p className="mt-1 line-clamp-2 max-w-[13rem] text-xs font-medium text-emerald-100/85">
              {role}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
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
              <h2 id={headingId} className="mt-1 text-xl font-bold tracking-tight text-white">
                {name}
              </h2>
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
              <TeamMemberPortrait
                photoUrl={member.photo_url}
                name={name}
                role={role}
                className="rounded-2xl"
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

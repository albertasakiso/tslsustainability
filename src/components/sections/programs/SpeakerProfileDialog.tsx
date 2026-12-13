import { useId, useRef } from 'react';
import { Building2, User, X } from 'lucide-react';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';

export interface EventSpeakerProfile {
  name?: string;
  role?: string;
  organization?: string;
  photo_url?: string;
  bio?: string;
}

interface SpeakerProfileDialogProps {
  speaker: EventSpeakerProfile | null;
  eventTitle: string;
  onClose: () => void;
}

export function SpeakerProfileDialog({
  speaker,
  eventTitle,
  onClose,
}: SpeakerProfileDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const open = Boolean(speaker);

  useModalDialog(dialogRef, open, onClose, { lightDismiss: true });

  const initials = (speaker?.name || 'TSL')
    .replace(/^(Dr\.|Ing\.|Prof\.|Hon\.|Mr\.|Ms\.|Mrs\.|Sir)\s+/gi, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-lg p-0"
      {...getClosedByProps('any')}
    >
      {speaker ? (
        <div className="bg-white">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider text-emerald-200 uppercase">
                Speaker Profile
              </p>
              <h1 id={headingId} className="mt-1 text-lg font-bold text-white">
                {speaker.name || 'Event Speaker'}
              </h1>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close speaker profile dialog"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="p-6">
            <div className="flex flex-col items-start gap-5 sm:flex-row">
              {speaker.photo_url ? (
                <img
                  src={speaker.photo_url}
                  alt={speaker.name || 'Speaker portrait'}
                  width={112}
                  height={112}
                  loading="lazy"
                  decoding="async"
                  className="h-28 w-28 shrink-0 rounded-xl border border-slate-200 object-cover object-top"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC] text-xl font-bold text-[#024526]"
                >
                  {initials || <User className="h-8 w-8 text-[#0C6460]" strokeWidth={1.75} />}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                {speaker.role ? (
                  <p className="text-sm font-semibold text-[#0C6460]">{speaker.role}</p>
                ) : null}
                {speaker.organization ? (
                  <p className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                    <Building2 className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                    <span>{speaker.organization}</span>
                  </p>
                ) : null}
                <p className="pt-1 text-sm leading-relaxed text-slate-600">
                  {speaker.bio ||
                    `Featured faculty member and speaker for ${eventTitle}, convened by TSL Sustainability and TSL Academy.`}
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-slate-200 pt-4">
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#0C6460] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

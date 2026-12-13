import { useEffect, useId, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Rss,
} from 'lucide-react';
import {
  buildGoogleCalendarUrl,
  buildOffice365CalendarUrl,
  buildOutlookCalendarUrl,
  buildSingleEventIcsPath,
  buildYahooCalendarUrl,
  downloadEventIcs,
  getCalendarFeedUrls,
  type CalendarSyncEventInput,
} from './calendarSync';

interface CalendarSyncMenuProps {
  event: CalendarSyncEventInput;
  variant?: 'default' | 'compact' | 'inverse' | 'full';
  align?: 'start' | 'end';
  label?: string;
}

/**
 * Accessible "Sync to Calendar" action panel (button-revealing-a-button-group pattern per Modern Web Guidance).
 * Avoids misusing role="menu" / aria-haspopup="menu" for a plain link/button group.
 * Supports Esc dismissal, click-outside dismissal, keyboard Tab navigation, and aria-live copy confirmation.
 */
export function CalendarSyncMenu({
  event,
  variant = 'default',
  align = 'end',
  label = 'Sync to Calendar',
}: CalendarSyncMenuProps) {
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const { webcalUrl, path: feedPath } = getCalendarFeedUrls();
  const googleUrl = buildGoogleCalendarUrl(event);
  const outlookUrl = buildOutlookCalendarUrl(event);
  const office365Url = buildOffice365CalendarUrl(event);
  const yahooUrl = buildYahooCalendarUrl(event);
  const icsHref = buildSingleEventIcsPath(event);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  async function handleCopyWebcal() {
    try {
      await navigator.clipboard.writeText(webcalUrl);
      setCopiedFeed(true);
      setStatusMessage('Live TSL Events calendar subscription URL copied to clipboard.');
      window.setTimeout(() => setCopiedFeed(false), 2500);
    } catch {
      setStatusMessage(`Copy calendar URL: ${webcalUrl}`);
    }
  }

  async function handleDownloadIcs(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    setDownloading(true);
    try {
      await downloadEventIcs(event);
      setStatusMessage(`Calendar file downloaded for ${event.title}.`);
      setOpen(false);
    } finally {
      setDownloading(false);
    }
  }

  const triggerClasses: Record<NonNullable<CalendarSyncMenuProps['variant']>, string> = {
    default:
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:border-[#0C6460]/50 hover:bg-slate-50',
    compact:
      'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460]/50 hover:bg-slate-50',
    inverse:
      'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20',
    full:
      'flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:border-[#0C6460]/50 hover:bg-slate-50',
  };

  return (
    <div ref={containerRef} className={`relative ${variant === 'full' ? 'w-full' : 'inline-block'}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className={triggerClasses[variant]}
      >
        <CalendarPlus
          className={`h-4 w-4 shrink-0 ${variant === 'inverse' ? 'text-emerald-200' : 'text-[#0C6460]'}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>{label}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 motion-safe:transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>

      <div aria-live="polite" className="visually-hidden">
        {statusMessage}
      </div>

      {open ? (
        <div
          id={panelId}
          className={`absolute top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-2 text-left text-slate-900 shadow-lg ${
            align === 'start' ? 'left-0' : 'right-0'
          }`}
        >
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
            Add This Event
          </p>

          <div className="space-y-0.5">
            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Google Calendar
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <a
              href={office365Url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Outlook / Office 365
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <a
              href={outlookUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Outlook.com (Personal)
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <a
              href={yahooUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Yahoo Calendar
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <a
              href={icsHref}
              download={`${event.slug}.ics`}
              onClick={(e) => void handleDownloadIcs(e)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Download className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                {downloading ? 'Preparing .ics…' : 'Download Apple / Outlook (.ics)'}
              </span>
            </a>
          </div>

          <hr aria-hidden="true" className="my-2 border-slate-200" />

          <div className="px-2.5 pb-1.5">
            <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
              Live TSL Events Calendar
            </p>
            <div className="mt-1.5 flex flex-col gap-1">
              <a
                href={webcalUrl}
                className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-[#0C6460] transition-colors hover:bg-[#EFFDFC]"
              >
                <span className="inline-flex items-center gap-2">
                  <Rss className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Subscribe via Calendar App
                </span>
                <span className="font-mono text-[10px] text-slate-600">webcal</span>
              </a>

              <a
                href={feedPath}
                download="tsl-events.ics"
                className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <Download className="h-4 w-4 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                  Download Full Calendar Feed (.ics)
                </span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopyWebcal()}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#0C6460]/40 hover:bg-[#EFFDFC] hover:text-[#024526]"
              >
                <span className="inline-flex min-w-0 items-center gap-2 truncate">
                  {copiedFeed ? (
                    <Check className="h-4 w-4 shrink-0 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {copiedFeed ? 'Subscription URL Copied' : 'Copy webcal:// Subscription URL'}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Compact calendar subscription bar for the Events catalogue header.
 */
export function CalendarFeedSubscribeButton() {
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState('');
  const { webcalUrl, path } = getCalendarFeedUrls();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(webcalUrl);
      setCopied(true);
      setStatus('TSL live calendar feed URL copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatus(`Calendar feed URL: ${webcalUrl}`);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div aria-live="polite" className="visually-hidden">
        {status}
      </div>
      <a
        href={webcalUrl}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#0C6460]/30 bg-[#EFFDFC] px-3.5 py-2 text-xs font-semibold text-[#024526] transition-colors hover:border-[#0C6460] hover:bg-[#0C6460] hover:text-white"
      >
        <Rss className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        Subscribe to TSL Calendar
      </a>
      <a
        href={path}
        download="tsl-events.ics"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        <Download className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
        .ics Feed
      </a>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        {copied ? (
          <Check className="h-4 w-4 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
        )}
        {copied ? 'Copied URL' : 'Copy webcal://'}
      </button>
    </div>
  );
}

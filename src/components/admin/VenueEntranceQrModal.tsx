import { useEffect, useId, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  QrCode,
  UserPlus,
} from 'lucide-react';
import { AdminDialog } from './AdminDialog';
import { callAdminApi, slugify } from './adminUtils';
import { downloadQrCleanPng } from '../../lib/qrFlyerExport';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';

export interface VenueQrEventOption {
  id: string;
  slug: string;
  title: string;
  start_date?: string | null;
  location_name?: string | null;
}

interface VenueEntranceQrModalProps {
  open: boolean;
  onClose: () => void;
  events: VenueQrEventOption[];
  selectedEventId: string;
  orgName?: string;
  orgLogoUrl?: string | null;
}

export function VenueEntranceQrModal({
  open,
  onClose,
  events,
  selectedEventId,
  orgName = 'TSL Sustainability & TSL Academy',
  orgLogoUrl,
}: VenueEntranceQrModalProps) {
  const [scope, setScope] = useState<'all_live' | 'single_event'>(
    selectedEventId ? 'single_event' : 'all_live'
  );
  const [chosenEventId, setChosenEventId] = useState(selectedEventId || events[0]?.id || '');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState<'white' | 'transparent' | null>(null);
  const [downloadNote, setDownloadNote] = useState<string | null>(null);

  useEffect(() => {
    if (selectedEventId) {
      setChosenEventId(selectedEventId);
    } else if (!chosenEventId && events[0]?.id) {
      setChosenEventId(events[0].id);
    }
  }, [selectedEventId, events, chosenEventId]);

  const activeEvent = events.find((e) => e.id === chosenEventId) ?? null;
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://tslsustainability.com';

  const checkInUrl =
    scope === 'single_event' && activeEvent?.slug
      ? `${origin}/checkin/${encodeURIComponent(activeEvent.slug)}`
      : `${origin}/checkin`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(checkInUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#022c22', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, checkInUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(checkInUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadVenuePng = async (transparent: boolean) => {
    setDownloadingPng(transparent ? 'transparent' : 'white');
    setDownloadNote(null);
    try {
      const title =
        scope === 'single_event' && activeEvent
          ? activeEvent.title
          : 'Venue Entrance Self-Check-In';
      const baseName =
        scope === 'single_event' && activeEvent?.slug
          ? `venue-checkin-${slugify(activeEvent.slug)}`
          : 'venue-checkin-all-live-events';
      const res = await downloadQrCleanPng(
        {
          url: checkInUrl,
          title,
          orgName,
          orgLogoUrl: orgLogoUrl || TSL_DEFAULT_LOGO_URL,
          includeCenterLogo: true,
          colorPreset: 'forest',
          filenameBase: baseName,
        },
        { transparent, sizePx: 1200 }
      );
      setDownloadNote(`Downloaded ${res.filename} (${res.width}×${res.height} px · ${res.dpi} DPI).`);
    } catch {
      setDownloadNote('Unable to generate 300 DPI PNG right now. Try again.');
    } finally {
      setDownloadingPng(null);
    }
  };

  const handlePrintStandee = () => {
    if (!qrDataUrl || typeof document === 'undefined') return;
    const portalId = 'tsl-venue-qr-standee-print-portal';
    const styleId = 'tsl-venue-qr-standee-print-style';
    document.getElementById(portalId)?.remove();
    document.getElementById(styleId)?.remove();

    const logoSrc = orgLogoUrl || TSL_DEFAULT_LOGO_URL;
    const headline =
      scope === 'single_event' && activeEvent
        ? activeEvent.title
        : 'Welcome — Live Event Attendance Check-In';
    const subline =
      scope === 'single_event' && activeEvent?.location_name
        ? activeEvent.location_name
        : 'Scan to Select Today’s Event & Collect Your Name Badge';

    const portal = document.createElement('div');
    portal.id = portalId;
    portal.innerHTML = `
      <div style="width:209.4mm;height:296.4mm;overflow:hidden;padding:15mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;background:#ffffff;color:#0f172a;font-family:Inter,system-ui,-apple-system,sans-serif;border:4mm solid #024526;">
        <div style="text-align:center;">
          <img src="${logoSrc}" alt="${orgName}" style="width:24mm;height:24mm;object-fit:contain;border-radius:999px;border:1px solid #cbd5e1;padding:2mm;background:#fff;margin:0 auto 5mm;display:block;" />
          <div style="font-size:11pt;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#0C6460;">${orgName}</div>
          <h1 style="font-size:24pt;font-weight:800;line-height:1.18;margin:4mm 0 2mm;color:#024526;">${headline.replace(/</g, '&lt;')}</h1>
          <p style="font-size:12pt;color:#475569;margin:0;">${subline.replace(/</g, '&lt;')}</p>
        </div>

        <div style="text-align:center;margin:6mm auto;">
          <div style="display:inline-block;padding:6mm;border:2px solid #0C6460;border-radius:6mm;background:#ffffff;">
            <img src="${qrDataUrl}" alt="Venue Entrance Check-In QR" style="width:108mm;height:108mm;display:block;" />
          </div>
          <div style="margin-top:4mm;font-size:14pt;font-weight:800;color:#024526;letter-spacing:0.04em;">SCAN TO SIGN IN ATTENDANCE</div>
          <div style="margin-top:1.5mm;font-family:monospace;font-size:10pt;color:#475569;">${checkInUrl}</div>
        </div>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:4mm;padding:6mm 8mm;">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5mm;text-align:center;font-size:10pt;">
            <div>
              <div style="font-weight:800;color:#0C6460;font-size:12pt;">1. Scan QR</div>
              <div style="color:#334155;margin-top:1mm;">Open your phone camera and scan the code above.</div>
            </div>
            <div>
              <div style="font-weight:800;color:#0C6460;font-size:12pt;">2. Select &amp; Sign In</div>
              <div style="color:#334155;margin-top:1mm;">Choose today's event and enter your details or code.</div>
            </div>
            <div>
              <div style="font-weight:800;color:#0C6460;font-size:12pt;">3. Collect Badge</div>
              <div style="color:#334155;margin-top:1mm;">Pick up your printed physical name tag at the desk.</div>
            </div>
          </div>
          <div style="text-align:center;margin-top:4mm;padding-top:3mm;border-top:1px solid #e2e8f0;font-size:9.5pt;color:#475569;">
            <strong>Using a feature phone?</strong> Please approach the entrance desk for instant staff-assisted check-in and badge printing.
          </div>
        </div>
      </div>
    `;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      #${portalId} { display: none; }
      @media print {
        @page { size: A4 portrait; margin: 0; }
        html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body > *:not(#${portalId}) { display: none !important; }
        #${portalId} { display: block !important; position: fixed !important; inset: 0 !important; }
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
    window.setTimeout(() => window.print(), 100);
    window.setTimeout(cleanup, 60_000);
  };

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title="Venue Entrance Self-Check-In QR"
      description="Display this QR on an entrance tablet/screen or print an A4 standee. Attendees scan it on their phone to select a live event, record attendance, and send their badge straight to your print queue."
      size="lg"
    >
      <div className="space-y-5">
        {/* Mode Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setScope('all_live')}
            className={`text-left p-3.5 rounded-xl border transition-colors ${
              scope === 'all_live'
                ? 'bg-[#EFFDFC] border-[#0C6460] ring-1 ring-[#0C6460]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <p className="text-sm font-bold text-slate-900">All Live Events QR</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Attendees see every live activity taking place and choose theirs.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setScope('single_event')}
            className={`text-left p-3.5 rounded-xl border transition-colors ${
              scope === 'single_event'
                ? 'bg-[#EFFDFC] border-[#0C6460] ring-1 ring-[#0C6460]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <p className="text-sm font-bold text-slate-900">Single Event Entrance QR</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Pre-selects one specific event immediately on scan.
            </p>
          </button>
        </div>

        {scope === 'single_event' && events.length > 0 ? (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Event for Standee QR
            </label>
            <select
              value={chosenEventId}
              onChange={(e) => setChosenEventId(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Large Scannable QR Display */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 flex flex-col items-center text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
            <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Live Venue Self-Check-In Endpoint
          </div>

          {qrDataUrl ? (
            <div className="p-3 bg-white rounded-2xl border-2 border-[#0C6460] shadow-xs">
              <img
                src={qrDataUrl}
                alt="Venue entrance self-check-in QR code"
                width={260}
                height={260}
                className="w-60 h-60 sm:w-64 sm:h-64 block"
              />
            </div>
          ) : (
            <div className="w-60 h-60 rounded-2xl bg-slate-200 animate-pulse" />
          )}

          <p className="text-xs font-mono text-slate-700 break-all max-w-md">{checkInUrl}</p>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={handlePrintStandee}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Print A4 Venue Entrance Standee
            </button>

            <button
              type="button"
              disabled={downloadingPng !== null}
              onClick={() => void handleDownloadVenuePng(false)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-emerald-100/70 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {downloadingPng === 'white' ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              Download QR PNG (300 DPI)
            </button>

            <button
              type="button"
              disabled={downloadingPng !== null}
              onClick={() => void handleDownloadVenuePng(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {downloadingPng === 'transparent' ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              Download Transparent PNG
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {copied ? 'Link Copied' : 'Copy Link'}
            </button>

            <a
              href={checkInUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Preview Phone Form
            </a>
          </div>

          {downloadNote && (
            <p className="text-xs font-medium text-[#024526] bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
              {downloadNote}
            </p>
          )}
        </div>
      </div>
    </AdminDialog>
  );
}

/* ============================================================================
 * Feature-Phone / Walk-In Desk Check-In Modal (Staff-Assisted Instant Entry)
 * ============================================================================ */
export interface DeskWalkInCreatedAttendee {
  id: string;
  registration_id: string;
  event_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  organization: string | null;
  job_title: string | null;
  ticket_qr_code: string;
  checkin_pin: string;
  attendee_role: 'delegate' | 'speaker' | 'vip' | 'sponsor' | 'faculty' | 'staff' | 'media';
  badge_printed: boolean;
  badge_printed_at: string | null;
  checked_in: boolean;
  checked_in_at: string | null;
  event_title: string;
  registration_code: string;
}

interface DeskWalkInModalProps {
  open: boolean;
  onClose: () => void;
  events: VenueQrEventOption[];
  selectedEventId: string;
  sessionLabel: string;
  onCheckedIn: (attendee: DeskWalkInCreatedAttendee, printNow: boolean) => void;
}

export function DeskWalkInModal({
  open,
  onClose,
  events,
  selectedEventId,
  sessionLabel,
  onCheckedIn,
}: DeskWalkInModalProps) {
  const fid = useId();
  const [eventId, setEventId] = useState(selectedEventId || events[0]?.id || '');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [role, setRole] = useState('delegate');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedEventId) setEventId(selectedEventId);
    else if (!eventId && events[0]?.id) setEventId(events[0].id);
  }, [selectedEventId, events, eventId]);

  const submit = async (printNow: boolean) => {
    if (!eventId) {
      setError('Select an event first.');
      return;
    }
    if (fullName.trim().length < 2 || phone.trim().length < 6) {
      setError('Enter the participant’s full name and phone number.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await callAdminApi<{
        ok?: boolean;
        error?: string;
        attendee?: DeskWalkInCreatedAttendee;
      }>('/api/venue-checkin', {
        method: 'POST',
        body: {
          action: 'manual_desk_walkin',
          event_id: eventId,
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          organization: organization.trim(),
          job_title: jobTitle.trim(),
          attendee_role: role,
          session_label: sessionLabel || 'Main Plenary',
        },
      });
      if (!res.ok || !res.data?.attendee) {
        setError(res.error || res.data?.error || 'Could not record desk check-in.');
        return;
      }
      const created = res.data.attendee;
      setFullName('');
      setPhone('');
      setEmail('');
      setOrganization('');
      setJobTitle('');
      onClose();
      onCheckedIn(created, printNow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save desk walk-in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(true);
  };

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title="Feature-Phone / Walk-In Desk Check-In"
      description="Register an arriving participant manually, record their attendance immediately, and print their physical name badge in one step."
      size="md"
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs font-medium"
          >
            {error}
          </div>
        ) : null}

        <div>
          <label htmlFor={`${fid}-ev`} className="block text-xs font-semibold text-slate-700 mb-1">
            Live Event
          </label>
          <select
            id={`${fid}-ev`}
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${fid}-fn`} className="block text-xs font-semibold text-slate-700 mb-1">
              Full Name <span className="text-red-600">*</span>
            </label>
            <input
              id={`${fid}-fn`}
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Participant full name"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-ph`} className="block text-xs font-semibold text-slate-700 mb-1">
              Phone Number <span className="text-red-600">*</span>
            </label>
            <input
              id={`${fid}-ph`}
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+233 24 000 0000"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${fid}-org`} className="block text-xs font-semibold text-slate-700 mb-1">
              Organization
            </label>
            <input
              id={`${fid}-org`}
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Institution / Company"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-jt`} className="block text-xs font-semibold text-slate-700 mb-1">
              Job Title
            </label>
            <input
              id={`${fid}-jt`}
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Finance Director"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${fid}-em`} className="block text-xs font-semibold text-slate-700 mb-1">
              Email (Optional)
            </label>
            <input
              id={`${fid}-em`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional email"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-rl`} className="block text-xs font-semibold text-slate-700 mb-1">
              Badge Role Band
            </label>
            <select
              id={`${fid}-rl`}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              <option value="delegate">Delegate</option>
              <option value="speaker">Speaker</option>
              <option value="vip">VIP Guest</option>
              <option value="sponsor">Sponsor</option>
              <option value="faculty">Faculty</option>
              <option value="media">Media / Press</option>
              <option value="staff">Staff</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit(false)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Check In Only
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {submitting ? 'Saving…' : 'Check In & Print Name Badge'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

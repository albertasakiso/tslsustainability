import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  IdCard,
  KeyRound,
  MapPin,
  Printer,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { formatDate } from '../../lib/format';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

interface LiveVenueEvent {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: string | null;
  delivery_mode: string;
  start_date: string;
  end_date: string;
  location_name: string | null;
  location_address: string | null;
  banner_image_url: string | null;
  status: string;
  require_payment: boolean;
  is_live_today: boolean;
  sessions: string[];
}

interface DisambiguationCandidate {
  id: string;
  full_name: string;
  organization: string | null;
  job_title: string | null;
  checked_in: boolean;
}

interface CheckInPassPayload {
  attendee_id: string;
  full_name: string;
  organization: string | null;
  job_title: string | null;
  attendee_role: string;
  ticket_qr_code: string;
  checkin_pin: string;
  registration_code: string;
  event_id: string;
  event_title: string;
  location_name: string | null;
  session_label: string;
  badge_printed: boolean;
  checked_in_at: string;
}

type CheckInTab = 'walkin' | 'registered';

const ROLE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'delegate', label: 'Delegate / Participant' },
  { value: 'speaker', label: 'Speaker / Panelist' },
  { value: 'vip', label: 'VIP / Dignitary' },
  { value: 'sponsor', label: 'Sponsor / Partner' },
  { value: 'faculty', label: 'Faculty / Facilitator' },
  { value: 'media', label: 'Media / Press' },
  { value: 'staff', label: 'Organizer / Staff' },
];

export function VenueCheckInPage() {
  const { slug } = useParams<{ slug?: string }>();
  const { settings } = useCms();
  const fid = useId();

  usePageSeo({
    title: 'Venue Entrance Attendance Check-In | TSL Sustainability',
    description:
      'Scan the venue entrance QR code to select a live TSL Sustainability or TSL Academy event, sign attendance, and queue your physical name tag for printing.',
    path: slug ? `/checkin/${slug}` : '/checkin',
    noIndex: true,
  });

  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [events, setEvents] = useState<LiveVenueEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [selectedSession, setSelectedSession] = useState<string>('Main Plenary');
  const [activeTab, setActiveTab] = useState<CheckInTab>('walkin');

  // Walk-in form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [attendeeRole, setAttendeeRole] = useState('delegate');
  const [honeypot, setHoneypot] = useState('');

  // Registered lookup state
  const [lookupInput, setLookupInput] = useState('');
  const [candidates, setCandidates] = useState<DisambiguationCandidate[]>([]);

  // Submission & confirmation state
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedPass, setConfirmedPass] = useState<{
    pass: CheckInPassPayload;
    alreadyCheckedIn: boolean;
    queuePosition: number;
  } | null>(null);
  const [passQrUrl, setPassQrUrl] = useState<string>('');

  const loadLiveEvents = useCallback(async () => {
    setLoadingEvents(true);
    setEventsError(null);
    try {
      const qs = slug ? `?slug=${encodeURIComponent(slug)}` : '';
      const res = await fetch(`/api/venue-checkin${qs}`, {
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'Venue check-in API returned an unexpected response. Confirm serverless functions are deployed and active.'
        );
      }
      const json = (await res.json()) as {
        ok?: boolean;
        events?: LiveVenueEvent[];
        selected_event_id?: string | null;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Unable to load active events.');
      }
      const list = json.events ?? [];
      setEvents(list);
      const initialId = json.selected_event_id || list[0]?.id || '';
      setSelectedEventId(initialId);
      const initialEv = list.find((e) => e.id === initialId);
      if (initialEv?.sessions?.[0]) {
        setSelectedSession(initialEv.sessions[0]);
      }
    } catch (err) {
      setEventsError(
        err instanceof Error ? err.message : 'Unable to connect to the venue check-in service.'
      );
    } finally {
      setLoadingEvents(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadLiveEvents();
  }, [loadLiveEvents]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId]
  );

  useEffect(() => {
    if (selectedEvent?.sessions?.length) {
      setSelectedSession(selectedEvent.sessions[0]);
    }
  }, [selectedEvent]);

  useEffect(() => {
    if (!confirmedPass?.pass.ticket_qr_code) {
      setPassQrUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(confirmedPass.pass.ticket_qr_code, {
      width: 280,
      margin: 1,
      color: { dark: '#022c22', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setPassQrUrl(url);
      })
      .catch(() => {
        if (active) setPassQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [confirmedPass]);

  const submitRegisteredCheckIn = async (overrideAttendeeId?: string) => {
    if (!selectedEventId) {
      setFormError('Select the event you are attending first.');
      return;
    }
    if (!overrideAttendeeId && lookupInput.trim().length < 3) {
      setFormError('Enter your registration code, 6-digit PIN, email, or phone number.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/venue-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'registered_checkin',
          event_id: selectedEventId,
          lookup: overrideAttendeeId ? undefined : lookupInput.trim(),
          attendee_id: overrideAttendeeId,
          session_label: selectedSession || 'Main Plenary',
          company_website_url: honeypot,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setFormError(
          'Venue check-in API is unreachable on this deployment. Please alert the front desk.'
        );
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        needs_disambiguation?: boolean;
        matches?: DisambiguationCandidate[];
        already_checked_in?: boolean;
        queue_position?: number;
        pass?: CheckInPassPayload;
      };
      if (!res.ok || !json.ok) {
        setFormError(json.error || 'Could not match your registration.');
        return;
      }
      if (json.needs_disambiguation && json.matches) {
        setCandidates(json.matches);
        return;
      }
      if (json.pass) {
        setCandidates([]);
        setConfirmedPass({
          pass: json.pass,
          alreadyCheckedIn: Boolean(json.already_checked_in),
          queuePosition: json.queue_position ?? 1,
        });
      }
    } catch {
      setFormError('Network error while checking in. Please try again or alert the front desk.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisteredSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitRegisteredCheckIn();
  };

  const handleWalkInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedEventId) {
      setFormError('Select the event you are attending first.');
      return;
    }
    if (fullName.trim().length < 2) {
      setFormError('Enter your full name to record attendance.');
      return;
    }
    if (phone.trim().length < 7) {
      setFormError('Enter a valid mobile phone number.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/venue-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'walkin_signin',
          event_id: selectedEventId,
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          organization: organization.trim(),
          job_title: jobTitle.trim(),
          attendee_role: attendeeRole,
          session_label: selectedSession || 'Main Plenary',
          company_website_url: honeypot,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setFormError(
          'Venue check-in API is unreachable on this deployment. Please alert the front desk.'
        );
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        already_checked_in?: boolean;
        queue_position?: number;
        pass?: CheckInPassPayload;
      };
      if (!res.ok || !json.ok || !json.pass) {
        setFormError(json.error || 'Unable to record your attendance.');
        return;
      }
      setConfirmedPass({
        pass: json.pass,
        alreadyCheckedIn: Boolean(json.already_checked_in),
        queuePosition: json.queue_position ?? 1,
      });
    } catch {
      setFormError('Network error while recording attendance. Please try again or alert the front desk.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForNextPerson = () => {
    setConfirmedPass(null);
    setCandidates([]);
    setFormError(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setOrganization('');
    setJobTitle('');
    setLookupInput('');
  };

  const logoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const orgName = settings.org_name || 'TSL Sustainability';

  return (
    <div className="min-h-dvh bg-[#F6F8F7] text-slate-900 flex flex-col">
      {/* Focused Institutional Venue Header */}
      <header className="bg-[#024526] text-white border-b border-emerald-900/60">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={logoUrl}
              alt={orgName}
              width={40}
              height={40}
              className="w-10 h-10 rounded-full bg-white p-1 object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{orgName}</p>
              <p className="text-xs text-emerald-200 truncate">Venue Entrance Attendance Check-In</p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:text-white bg-white/10 hover:bg-white/15 rounded-lg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Website
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 sm:py-8 space-y-6">
        {confirmedPass ? (
          /* STEP 3: INSTANT CHECK-IN CONFIRMATION & BADGE DESK QUEUE PASS */
          <section
            aria-label="Attendance confirmed"
            className="bg-white border border-emerald-200 rounded-2xl shadow-sm overflow-hidden"
          >
            <div className="bg-[#024526] text-white px-6 py-6 text-center space-y-2">
              <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-300/40 text-emerald-200 mx-auto">
                <CheckCircle2 className="w-8 h-8" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                {confirmedPass.alreadyCheckedIn
                  ? 'Already Checked In'
                  : 'Attendance Recorded Successfully'}
              </h1>
              <p className="text-sm text-emerald-100">
                {confirmedPass.pass.event_title} · {confirmedPass.pass.session_label}
              </p>
            </div>

            <div className="p-6 space-y-5">
              {/* Front-Desk Name Badge Print Queue Alert */}
              {!confirmedPass.pass.badge_printed ? (
                <div
                  role="status"
                  className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3"
                >
                  <Printer
                    className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-sm text-amber-950">
                    <p className="font-bold">
                      Proceed to the Badge Desk — Queue #{confirmedPass.queuePosition}
                    </p>
                    <p className="text-xs text-amber-900 leading-relaxed">
                      Your attendance has been sent live to the front-desk administrator. Give your
                      name or show this screen to collect your printed physical name badge.
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-sm text-emerald-950"
                >
                  <IdCard className="w-5 h-5 text-[#024526] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <p className="font-semibold">
                    Your physical name badge is already marked as printed. Welcome to the event.
                  </p>
                </div>
              )}

              {/* Digital Attendance Pass */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col sm:flex-row items-center gap-5">
                {passQrUrl ? (
                  <img
                    src={passQrUrl}
                    alt={`Attendance QR pass ${confirmedPass.pass.ticket_qr_code}`}
                    width={144}
                    height={144}
                    className="w-36 h-36 rounded-xl border border-slate-200 bg-white p-2 shrink-0"
                  />
                ) : null}

                <div className="min-w-0 flex-1 text-center sm:text-left space-y-1.5">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/25">
                    {confirmedPass.pass.attendee_role}
                  </span>
                  <h2 className="text-xl font-bold text-slate-950 leading-tight">
                    {confirmedPass.pass.full_name}
                  </h2>
                  {confirmedPass.pass.job_title ? (
                    <p className="text-sm font-medium text-slate-700">
                      {confirmedPass.pass.job_title}
                    </p>
                  ) : null}
                  {confirmedPass.pass.organization ? (
                    <p className="text-sm text-slate-600">{confirmedPass.pass.organization}</p>
                  ) : null}
                  <div className="pt-2 flex flex-wrap justify-center sm:justify-start gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 font-bold">
                      PIN: {confirmedPass.pass.checkin_pin}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700">
                      {confirmedPass.pass.ticket_qr_code}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={resetForNextPerson}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/25 hover:bg-[#dafaf8] rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Check In Another Participant
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Intro Banner */}
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0C6460]">
                Live Venue Attendance Portal
              </p>
              <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
                Select Your Event &amp; Sign In
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Choose the live activity taking place today and record your attendance. Your name
                tag will be queued immediately at the front desk for printing.
              </p>
            </div>

            {/* STEP 1: LIVE EVENTS SELECTOR */}
            <section
              aria-label="Live and active events"
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  1. Select Live Event / Programme
                </h2>
                <button
                  type="button"
                  onClick={() => void loadLiveEvents()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline min-h-[36px] px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingEvents ? 'motion-safe:animate-spin' : ''}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
              </div>

              {eventsError ? (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{eventsError}</span>
                </div>
              ) : loadingEvents ? (
                <div className="space-y-2.5 py-2">
                  <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                </div>
              ) : events.length === 0 ? (
                <p className="text-sm text-slate-600 py-4 text-center">
                  No active events are open for check-in right now. Please notify the venue desk.
                </p>
              ) : (
                <div className="space-y-2.5" role="radiogroup" aria-label="Active events">
                  {events.map((ev) => {
                    const isSelected = ev.id === selectedEventId;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedEventId(ev.id);
                          setCandidates([]);
                          setFormError(null);
                        }}
                        className={`w-full text-left p-4 rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                          isSelected
                            ? 'bg-[#EFFDFC] border-[#0C6460] ring-1 ring-[#0C6460]'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-slate-950 leading-snug">
                            {ev.title}
                          </p>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                              ev.is_live_today
                                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {ev.is_live_today ? 'Live Now' : 'Active'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                            {formatDate(ev.start_date)}
                          </span>
                          {ev.location_name ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                              {ev.location_name}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Session Selector when event selected */}
              {selectedEvent && selectedEvent.sessions.length > 1 ? (
                <div className="pt-2 border-t border-slate-100">
                  <label
                    htmlFor={`${fid}-session`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Session / Activity
                  </label>
                  <select
                    id={`${fid}-session`}
                    value={selectedSession}
                    onChange={(e) => setSelectedSession(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {selectedEvent.sessions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </section>

            {/* STEP 2: CHECK-IN FORM (WALK-IN ATTENDANCE SHEET OR ALREADY REGISTERED) */}
            {selectedEvent ? (
              <section
                aria-label="Attendance sign-in form"
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-5"
              >
                <div className="space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ClipboardCheck
                      className="w-4 h-4 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    2. Enter Your Attendance Details
                  </h2>

                  <div
                    role="tablist"
                    aria-label="Check-in mode"
                    className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'walkin'}
                      onClick={() => {
                        setActiveTab('walkin');
                        setFormError(null);
                        setCandidates([]);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        activeTab === 'walkin'
                          ? 'bg-[#0C6460] text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <UserPlus className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>Sign Attendance</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'registered'}
                      onClick={() => {
                        setActiveTab('registered');
                        setFormError(null);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        activeTab === 'registered'
                          ? 'bg-[#0C6460] text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <KeyRound className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>Already Registered</span>
                    </button>
                  </div>
                </div>

                {formError ? (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                ) : null}

                {activeTab === 'walkin' ? (
                  <form onSubmit={(e) => void handleWalkInSubmit(e)} noValidate className="space-y-4">
                    {/* Honeypot field hidden from human users */}
                    <div className="visually-hidden" aria-hidden="true">
                      <label htmlFor={`${fid}-hp`}>Website</label>
                      <input
                        id={`${fid}-hp`}
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`${fid}-name`}
                        className="block text-xs font-semibold text-slate-800 mb-1"
                      >
                        Full Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        id={`${fid}-name`}
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Dr. Kwame Mensah"
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={`${fid}-phone`}
                          className="block text-xs font-semibold text-slate-800 mb-1"
                        >
                          Mobile Phone <span className="text-red-600">*</span>
                        </label>
                        <input
                          id={`${fid}-phone`}
                          type="tel"
                          required
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+233 24 000 0000"
                          className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`${fid}-email`}
                          className="block text-xs font-semibold text-slate-800 mb-1"
                        >
                          Email Address <span className="text-slate-500 font-normal">(Optional)</span>
                        </label>
                        <input
                          id={`${fid}-email`}
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@organization.com"
                          className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={`${fid}-org`}
                          className="block text-xs font-semibold text-slate-800 mb-1"
                        >
                          Organization / Institution
                        </label>
                        <input
                          id={`${fid}-org`}
                          type="text"
                          autoComplete="organization"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder="Company or Agency name"
                          className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`${fid}-title`}
                          className="block text-xs font-semibold text-slate-800 mb-1"
                        >
                          Job Title / Designation
                        </label>
                        <input
                          id={`${fid}-title`}
                          type="text"
                          autoComplete="organization-title"
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="e.g. ESG Manager"
                          className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`${fid}-role`}
                        className="block text-xs font-semibold text-slate-800 mb-1"
                      >
                        Participant Category (Printed on Name Tag)
                      </label>
                      <select
                        id={`${fid}-role`}
                        value={attendeeRole}
                        onChange={(e) => setAttendeeRole(e.target.value)}
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3 text-base font-bold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-60 rounded-xl shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                    >
                      <UserCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                      {submitting ? 'Recording Attendance…' : 'Record Attendance & Request Name Tag'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleRegisteredSubmit} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor={`${fid}-lookup`}
                        className="block text-xs font-semibold text-slate-800 mb-1"
                      >
                        Registration Code, 6-Digit PIN, Email, or Phone Number
                      </label>
                      <input
                        id={`${fid}-lookup`}
                        type="text"
                        required
                        value={lookupInput}
                        onChange={(e) => {
                          setLookupInput(e.target.value);
                          setCandidates([]);
                        }}
                        placeholder="e.g. 482910, TSL-REG-..., or +233 24..."
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    {candidates.length > 1 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                        <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                          Multiple delegates matched — tap your name to check in:
                        </p>
                        <div className="space-y-2">
                          {candidates.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              disabled={submitting}
                              onClick={() => void submitRegisteredCheckIn(c.id)}
                              className="w-full text-left p-3 rounded-lg bg-white border border-amber-200 hover:border-[#0C6460] flex items-center justify-between gap-2 min-h-[48px] transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-950 truncate">
                                  {c.full_name}
                                </p>
                                <p className="text-xs text-slate-600 truncate">
                                  {[c.job_title, c.organization].filter(Boolean).join(' · ') ||
                                    'Registered Delegate'}
                                </p>
                              </div>
                              <span className="shrink-0 text-xs font-semibold text-[#0C6460]">
                                {c.checked_in ? 'Checked In' : 'Check In →'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3 text-base font-bold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-60 rounded-xl shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                    >
                      <UserCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                      {submitting ? 'Checking In…' : 'Check In & Request Name Tag'}
                    </button>
                  </form>
                )}

                <p className="text-xs text-slate-500 text-center pt-1">
                  Using a feature phone or need assistance? Visit the entrance desk for immediate
                  staff-assisted check-in and badge printing.
                </p>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

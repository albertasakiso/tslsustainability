import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  KeyRound,
  Maximize2,
  Minimize2,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { PaymentStatus, TableRow } from '../../../lib/database.types';
import { useAdminOptional } from '../../../components/admin/AdminContext';
import {
  formatDate,
  formatNumber,
  logAudit,
  type AdminActor,
} from '../../../components/admin/adminUtils';

type EventRow = Pick<
  TableRow<'events'>,
  'id' | 'title' | 'slug' | 'start_date' | 'location_name' | 'status' | 'badge_template_id'
>;
type RegistrationRow = Pick<
  TableRow<'event_registrations'>,
  'id' | 'event_id' | 'registration_code' | 'payment_status' | 'status' | 'primary_contact_phone'
>;
type AttendeeRow = TableRow<'registration_attendees'>;
type BadgeTemplateRow = TableRow<'badge_templates'>;

interface KioskAttendee extends AttendeeRow {
  event_title: string;
  registration_code: string;
  payment_status: PaymentStatus;
  phone_digits: string;
}

interface ArrivalCardState {
  status: 'checked_in' | 'already_checked_in' | 'invalid';
  headline: string;
  subline: string;
  attendee?: KioskAttendee;
  sessionLabel?: string;
  recordedAt?: string;
}

type StationFilter = 'awaiting' | 'all' | 'checked_in';

const SESSION_PRESETS = [
  'Main Plenary',
  'Day 1 Morning',
  'Day 1 Afternoon',
  'Day 2 Morning',
  'Custom',
] as const;

const FALLBACK_TEMPLATE: BadgeTemplateRow = {
  id: 'kiosk-default-template',
  name: 'TSL Standard Lanyard Badge',
  description: null,
  orientation: 'portrait',
  width_mm: 90,
  height_mm: 125,
  primary_color: '#0C6460',
  accent_color: '#B45309',
  background_color: '#FFFFFF',
  logo_url: null,
  show_qr: true,
  show_photo: false,
  show_organization: true,
  show_role_ribbon: true,
  is_default: true,
  custom_fields: [],
  layout_config: {},
  created_at: '',
  updated_at: '',
};

function normalizeDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D+/g, '');
}

function formatAccraClock(now: Date): { time: string; date: string } {
  try {
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now);
    const date = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(now);
    return { time, date };
  } catch {
    return { time: now.toTimeString().slice(0, 8), date: now.toDateString() };
  }
}

function formatAccraTimestamp(iso?: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return formatDate(iso, true);
  }
}

function playKioskChime(kind: 'success' | 'warning' | 'error', muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(990, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(420, now + 0.1);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    }
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Ignore audio context block
  }
}

function getAccessibleInkColor(hexColor: string): string {
  const clean = hexColor.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => `${c}${c}`)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#FFFFFF';
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(full.slice(0, 2), 16));
  const g = toLinear(parseInt(full.slice(2, 4), 16));
  const b = toLinear(parseInt(full.slice(4, 6), 16));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.179 ? '#0F172A' : '#FFFFFF';
}

export function AttendanceKioskPage() {
  const { eventId: routeEventId } = useParams<{ eventId?: string }>();
  const navigate = useNavigate();
  const adminCtx = useAdminOptional();
  const fid = useId();

  const [fallbackActor, setFallbackActor] = useState<AdminActor>({
    id: '',
    email: '',
    full_name: 'Front-Desk Operator',
    role: 'event_coordinator',
  });

  const actor: AdminActor = adminCtx?.actor ?? fallbackActor;

  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );
  const showNotice = useCallback(
    (tone: 'success' | 'error' | 'info', text: string) => {
      if (adminCtx?.notify) {
        adminCtx.notify(tone, text);
      }
      setToast({ tone, text });
    },
    [adminCtx]
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Resolve current staff actor if mounted outside AdminContext
  useEffect(() => {
    if (adminCtx) return;
    void supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setFallbackActor({
          id: data.user.id,
          email: data.user.email ?? '',
          full_name:
            (data.user.user_metadata?.full_name as string | undefined) ??
            data.user.email ??
            'Front-Desk Operator',
          role: 'event_coordinator',
        });
      }
    });
  }, [adminCtx]);

  // Live Africa/Accra clock
  const [clock, setClock] = useState(() => formatAccraClock(new Date()));
  useEffect(() => {
    const interval = setInterval(() => {
      setClock(formatAccraClock(new Date()));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fullscreen state
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showNotice('info', 'Browser fullscreen mode is restricted in this window.');
    }
  };

  // Kiosk data
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [badgeTemplates, setBadgeTemplates] = useState<BadgeTemplateRow[]>([]);

  const [selectedEventId, setSelectedEventId] = useState<string>(routeEventId || '');
  const [sessionPreset, setSessionPreset] =
    useState<(typeof SESSION_PRESETS)[number]>('Main Plenary');
  const [customSession, setCustomSession] = useState('');
  const [soundMuted, setSoundMuted] = useState(false);

  // Scanner + Handheld + Feature-Phone Station
  const [scannerInput, setScannerInput] = useState('');
  const [stationSearch, setStationSearch] = useState('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('awaiting');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [arrivalCard, setArrivalCard] = useState<ArrivalCardState | null>(null);
  const [busyAttendeeId, setBusyAttendeeId] = useState<string | null>(null);

  // Instant Physical Tag Printing
  const [printTarget, setPrintTarget] = useState<{
    attendee: KioskAttendee;
    qrDataUrl: string;
  } | null>(null);

  const handheldInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ value: string; ts: number }>({ value: '', ts: 0 });
  const scannerElementId = 'tsl-kiosk-qr-reader';

  const effectiveSessionLabel = useMemo(() => {
    if (sessionPreset === 'Custom') {
      return customSession.trim() || 'General Session';
    }
    return sessionPreset;
  }, [sessionPreset, customSession]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, regRes, attRes, badgeRes] = await Promise.all([
        supabase
          .from('events')
          .select('id, title, slug, start_date, location_name, status, badge_template_id')
          .order('start_date', { ascending: false }),
        supabase
          .from('event_registrations')
          .select('id, event_id, registration_code, payment_status, status, primary_contact_phone'),
        supabase.from('registration_attendees').select('*').order('full_name', { ascending: true }),
        supabase.from('badge_templates').select('*').order('is_default', { ascending: false }),
      ]);

      const err = evRes.error || regRes.error || attRes.error || badgeRes.error;
      if (err) {
        showNotice('error', err.message);
      }

      const evList = (evRes.data ?? []) as EventRow[];
      setEvents(evList);
      setRegistrations((regRes.data ?? []) as RegistrationRow[]);
      setAttendees((attRes.data ?? []) as AttendeeRow[]);
      setBadgeTemplates((badgeRes.data ?? []) as BadgeTemplateRow[]);

      setSelectedEventId((prev) => {
        if (routeEventId && evList.some((e) => e.id === routeEventId)) return routeEventId;
        if (prev && evList.some((e) => e.id === prev)) return prev;
        const preferred =
          evList.find((e) => e.status === 'registration_open') ??
          evList.find((e) => e.status === 'published') ??
          evList[0];
        return preferred?.id ?? '';
      });
    } finally {
      setLoading(false);
    }
  }, [routeEventId, showNotice]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (routeEventId) {
      setSelectedEventId(routeEventId);
    }
  }, [routeEventId]);

  // Auto-focus USB handheld input on initial load
  useEffect(() => {
    handheldInputRef.current?.focus();
  }, []);

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const regMap = useMemo(() => new Map(registrations.map((r) => [r.id, r])), [registrations]);

  const allKioskAttendees = useMemo<KioskAttendee[]>(() => {
    return attendees.map((att) => {
      const reg = regMap.get(att.registration_id);
      const ev = eventMap.get(att.event_id);
      const phone = att.phone || reg?.primary_contact_phone || '';
      return {
        ...att,
        phone: phone || null,
        event_title: ev?.title ?? 'TSL Sustainability Event',
        registration_code: reg?.registration_code ?? '—',
        payment_status: reg?.payment_status ?? 'pending',
        phone_digits: normalizeDigits(phone),
      };
    });
  }, [attendees, regMap, eventMap]);

  const scopedAttendees = useMemo(() => {
    if (!selectedEventId) return allKioskAttendees;
    return allKioskAttendees.filter((a) => a.event_id === selectedEventId);
  }, [allKioskAttendees, selectedEventId]);

  const stats = useMemo(() => {
    const total = scopedAttendees.length;
    const checked = scopedAttendees.filter((a) => a.checked_in).length;
    const printed = scopedAttendees.filter((a) => a.badge_printed).length;
    const remaining = Math.max(0, total - checked);
    const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
    return { total, checked, printed, remaining, pct };
  }, [scopedAttendees]);

  const activeEvent = selectedEventId ? eventMap.get(selectedEventId) ?? null : null;

  const activeTemplate = useMemo(() => {
    if (activeEvent?.badge_template_id) {
      const matched = badgeTemplates.find((b) => b.id === activeEvent.badge_template_id);
      if (matched) return matched;
    }
    return badgeTemplates.find((b) => b.is_default) ?? badgeTemplates[0] ?? FALLBACK_TEMPLATE;
  }, [activeEvent, badgeTemplates]);

  // Print Single Physical Tag directly from Kiosk
  const printSingleTag = useCallback(
    async (att: KioskAttendee) => {
      try {
        const qrDataUrl = await QRCode.toDataURL(att.ticket_qr_code, { width: 160, margin: 1 });
        setPrintTarget({ attendee: att, qrDataUrl });
        await new Promise((resolve) => setTimeout(resolve, 120));
        window.print();
        const nowIso = new Date().toISOString();
        await supabase
          .from('registration_attendees')
          .update({ badge_printed: true, badge_printed_at: nowIso })
          .eq('id', att.id);
        setAttendees((prev) =>
          prev.map((row) =>
            row.id === att.id ? { ...row, badge_printed: true, badge_printed_at: nowIso } : row
          )
        );
        await logAudit(actor, {
          action: 'attendance.kiosk_print_tag',
          entityType: 'registration_attendees',
          entityId: att.id,
          summary: `Printed lanyard tag for ${att.full_name} (PIN ${att.checkin_pin}) from Front-Desk Kiosk`,
          metadata: { event_id: att.event_id, template_id: activeTemplate.id },
        });
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : 'Unable to print lanyard tag.');
      }
    },
    [activeTemplate.id, actor, showNotice]
  );

  // Core Kiosk Check-In Action
  const checkInAttendee = useCallback(
    async (
      att: KioskAttendee,
      method: 'qr_scan' | 'manual',
      opts?: { printAfter?: boolean }
    ) => {
      setBusyAttendeeId(att.id);
      try {
        if (att.checked_in) {
          playKioskChime('warning', soundMuted);
          setArrivalCard({
            status: 'already_checked_in',
            headline: `Already Checked In — ${att.full_name}`,
            subline: `${att.organization || att.event_title} · Originally checked in at ${formatAccraTimestamp(att.checked_in_at ?? undefined)}`,
            attendee: att,
            sessionLabel: effectiveSessionLabel,
            recordedAt: att.checked_in_at ?? undefined,
          });
          if (opts?.printAfter) {
            await printSingleTag(att);
          }
          return;
        }

        const nowIso = new Date().toISOString();
        const [updRes, logRes] = await Promise.all([
          supabase
            .from('registration_attendees')
            .update({ checked_in: true, checked_in_at: nowIso })
            .eq('id', att.id),
          supabase.from('attendance_logs').insert({
            event_id: att.event_id,
            attendee_id: att.id,
            session_label: effectiveSessionLabel,
            action: 'check_in',
            method,
            scanned_by: actor.id || null,
            recorded_at: nowIso,
          }),
        ]);

        if (updRes.error || logRes.error) {
          playKioskChime('error', soundMuted);
          showNotice('error', (updRes.error || logRes.error)?.message || 'Check-in failed.');
          return;
        }

        const updated: KioskAttendee = { ...att, checked_in: true, checked_in_at: nowIso };
        setAttendees((prev) =>
          prev.map((row) =>
            row.id === att.id ? { ...row, checked_in: true, checked_in_at: nowIso } : row
          )
        );

        await logAudit(actor, {
          action: 'attendance.kiosk_check_in',
          entityType: 'registration_attendees',
          entityId: att.id,
          summary: `Kiosk checked in ${att.full_name} (PIN ${att.checkin_pin}) for ${effectiveSessionLabel} via ${method}`,
          metadata: {
            event_id: att.event_id,
            session_label: effectiveSessionLabel,
            method,
            checkin_pin: att.checkin_pin,
          },
        });

        playKioskChime('success', soundMuted);
        setArrivalCard({
          status: 'checked_in',
          headline: `Welcome, ${att.full_name}`,
          subline: `${att.organization || att.event_title}`,
          attendee: updated,
          sessionLabel: effectiveSessionLabel,
          recordedAt: nowIso,
        });

        if (opts?.printAfter) {
          await printSingleTag(updated);
        }
      } finally {
        setBusyAttendeeId(null);
      }
    },
    [actor, effectiveSessionLabel, printSingleTag, showNotice, soundMuted]
  );

  // Resolve QR / Handheld / Feature-Phone PIN input
  const resolveCode = useCallback(
    async (raw: string, method: 'qr_scan' | 'manual') => {
      const cleaned = raw.trim();
      if (!cleaned) return;
      const upper = cleaned.toUpperCase();
      const digits = normalizeDigits(cleaned);
      const pool = scopedAttendees.length > 0 ? scopedAttendees : allKioskAttendees;

      const byQr =
        pool.find((a) => a.ticket_qr_code.toUpperCase() === upper) ??
        allKioskAttendees.find((a) => a.ticket_qr_code.toUpperCase() === upper);
      if (byQr) {
        await checkInAttendee(byQr, method);
        return;
      }

      if (/^\d{6}$/.test(digits)) {
        const byPin =
          pool.find((a) => a.checkin_pin === digits) ??
          allKioskAttendees.find((a) => a.checkin_pin === digits);
        if (byPin) {
          await checkInAttendee(byPin, method);
          return;
        }
      }

      const byReg = pool.filter((a) => a.registration_code.toUpperCase() === upper);
      if (byReg.length === 1) {
        await checkInAttendee(byReg[0], method);
        return;
      }
      if (byReg.length > 1) {
        setStationSearch(upper);
        setStationFilter('all');
        showNotice('info', `Group booking ${upper} has ${byReg.length} delegates — shown on right.`);
        return;
      }

      if (digits.length >= 4) {
        const byPhone = pool.filter(
          (a) => a.phone_digits && (a.phone_digits === digits || a.phone_digits.endsWith(digits))
        );
        if (byPhone.length === 1) {
          await checkInAttendee(byPhone[0], method);
          return;
        }
        if (byPhone.length > 1) {
          setStationSearch(digits);
          setStationFilter('all');
          showNotice('info', `${byPhone.length} delegates matched phone "${digits}" — select on right.`);
          return;
        }
      }

      playKioskChime('error', soundMuted);
      setArrivalCard({
        status: 'invalid',
        headline: `Pass Not Found — "${cleaned}"`,
        subline:
          'Verify the QR code or 6-digit PIN, or search the delegate by name or phone number on the Feature-Phone Check-In Station.',
      });
    },
    [allKioskAttendees, checkInAttendee, scopedAttendees, showNotice, soundMuted]
  );

  const handleHandheldSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!scannerInput.trim()) return;
    await resolveCode(scannerInput, 'manual');
    setScannerInput('');
    handheldInputRef.current?.focus();
  };

  // Camera Scanner Lifecycle
  const stopCamera = useCallback(async () => {
    const current = scannerRef.current;
    scannerRef.current = null;
    if (current) {
      try {
        await current.stop();
      } catch {
        // Ignore already stopped
      }
      try {
        current.clear();
      } catch {
        // Ignore clear error
      }
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      await stopCamera();
      setCameraActive(true);
      await new Promise((resolve) => setTimeout(resolve, 75));
      const scanner = new Html5Qrcode(scannerElementId);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (decodedText) => {
          const cleaned = decodedText.trim();
          const now = Date.now();
          if (
            !cleaned ||
            (lastScanRef.current.value === cleaned && now - lastScanRef.current.ts < 3500)
          ) {
            return;
          }
          lastScanRef.current = { value: cleaned, ts: now };
          void resolveCode(cleaned, 'qr_scan');
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `${err.message}. Use the USB handheld input above or Feature-Phone Station on the right.`
          : 'Camera permission unavailable. Use the USB handheld input or Feature-Phone Station.'
      );
    }
  };

  // Filtered Delegate List for Feature-Phone Manual Check-In Station
  const filteredStationAttendees = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    const digits = normalizeDigits(stationSearch);
    return scopedAttendees.filter((a) => {
      if (stationFilter === 'awaiting' && a.checked_in) return false;
      if (stationFilter === 'checked_in' && !a.checked_in) return false;
      if (!q) return true;
      if (a.full_name.toLowerCase().includes(q)) return true;
      if ((a.organization ?? '').toLowerCase().includes(q)) return true;
      if ((a.job_title ?? '').toLowerCase().includes(q)) return true;
      if (a.registration_code.toLowerCase().includes(q)) return true;
      if (a.ticket_qr_code.toLowerCase().includes(q)) return true;
      if (digits.length >= 1 && a.checkin_pin.includes(digits)) return true;
      if (digits.length >= 2 && a.phone_digits.includes(digits)) return true;
      return false;
    });
  }, [scopedAttendees, stationFilter, stationSearch]);

  const ribbonBg = activeTemplate.accent_color || '#B45309';
  const ribbonInk = getAccessibleInkColor(ribbonBg);
  const exitHref = selectedEventId
    ? `/admin/attendance?event=${selectedEventId}`
    : '/admin/attendance';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col">
      <div className="no-print flex-1 flex flex-col">
        {/* TOP FULL-SCREEN KIOSK HEADER BAR */}
        <header className="bg-[#024526] border-b border-emerald-800/80 px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center">
                  <ScanLine className="w-5 h-5 text-emerald-200" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">
                    TSL Front-Desk Kiosk
                  </p>
                  <h1 className="text-sm sm:text-base font-bold text-white leading-tight">
                    Live Attendance Check-In
                  </h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={`${fid}-kevent`} className="sr-only">
                  Active kiosk event
                </label>
                <select
                  id={`${fid}-kevent`}
                  value={selectedEventId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedEventId(nextId);
                    setArrivalCard(null);
                    navigate(nextId ? `/admin/kiosk/${nextId}` : '/admin/kiosk', { replace: true });
                  }}
                  className="min-h-[44px] w-full sm:w-auto max-w-full sm:max-w-[280px] px-3 py-1.5 text-sm font-medium bg-emerald-950/90 text-white border border-emerald-600/70 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <option value="">All Events</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>

                <label htmlFor={`${fid}-ksess`} className="sr-only">
                  Active kiosk session
                </label>
                <select
                  id={`${fid}-ksess`}
                  value={sessionPreset}
                  onChange={(e) =>
                    setSessionPreset(e.target.value as (typeof SESSION_PRESETS)[number])
                  }
                  className="min-h-[44px] px-3 py-1.5 text-sm font-medium bg-emerald-950/90 text-white border border-emerald-600/70 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  {SESSION_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset === 'Custom' ? 'Custom Session…' : preset}
                    </option>
                  ))}
                </select>

                {sessionPreset === 'Custom' && (
                  <input
                    type="text"
                    aria-label="Custom session label"
                    value={customSession}
                    onChange={(e) => setCustomSession(e.target.value)}
                    placeholder="Session name…"
                    className="min-h-[44px] w-40 px-3 py-1.5 text-sm bg-emerald-950 text-white placeholder:text-emerald-300/70 border border-emerald-600/70 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Live Africa/Accra Clock */}
              <div
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/80 border border-emerald-700/70 text-emerald-100 tabular-nums"
                aria-label="Current time in Accra"
              >
                <Clock className="w-4 h-4 text-emerald-300 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div className="leading-tight">
                  <p className="text-sm font-mono font-bold text-white">{clock.time} GMT</p>
                  <p className="text-[10px] text-emerald-200">{clock.date} · Accra</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void loadData()}
                aria-label="Refresh attendance roster"
                title="Refresh roster"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSoundMuted((m) => !m)}
                aria-pressed={!soundMuted}
                aria-label={soundMuted ? 'Unmute check-in chime' : 'Mute check-in chime'}
                title={soundMuted ? 'Audio Chime Muted' : 'Audio Chime On'}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                {soundMuted ? (
                  <VolumeX className="w-4 h-4 text-amber-200" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-200" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? 'Windowed' : 'Fullscreen'}</span>
              </button>

              <Link
                to={exitHref}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold rounded-lg bg-white text-[#024526] hover:bg-emerald-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Exit Kiosk
              </Link>
            </div>
          </div>
        </header>

        {/* LIVE CHECKED-IN / TOTAL PROGRESS BAR */}
        <div className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2 text-xs sm:text-sm tabular-nums">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-bold text-white">
                Checked In:{' '}
                <span className="text-emerald-300">
                  {formatNumber(stats.checked)} / {formatNumber(stats.total)}
                </span>{' '}
                <span className="text-slate-300 font-normal">({stats.pct}%)</span>
              </span>
              <span className="text-slate-300">
                Awaiting: <strong className="text-amber-300">{formatNumber(stats.remaining)}</strong>
              </span>
              <span className="text-slate-300">
                Tags Printed: <strong className="text-sky-300">{formatNumber(stats.printed)}</strong>
              </span>
            </div>
            <span className="text-xs text-slate-300">
              Session: <strong className="text-white">{effectiveSessionLabel}</strong>
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Event check-in progress"
            aria-valuenow={stats.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-emerald-400 transition-[width] duration-300"
              style={{ width: `${stats.pct}%` }}
            />
          </div>
        </div>

        {/* INLINE KIOSK TOAST */}
        {toast && (
          <div className="px-4 sm:px-6 pt-3">
            <div
              role="status"
              aria-live="polite"
              className={`px-4 py-2.5 rounded-lg text-sm font-medium border flex items-center justify-between gap-3 ${
                toast.tone === 'error'
                  ? 'bg-rose-950 border-rose-700 text-rose-100'
                  : toast.tone === 'success'
                    ? 'bg-emerald-950 border-emerald-700 text-emerald-100'
                    : 'bg-slate-900 border-slate-700 text-slate-100'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss message"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-current opacity-80 hover:opacity-100"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* HIGH-VISIBILITY ARRIVAL CONFIRMATION CARD */}
        {arrivalCard && (
          <section
            aria-live="polite"
            aria-label="Latest arrival status"
            className="px-4 sm:px-6 pt-4"
          >
            <div
              className={`rounded-2xl border-2 p-5 sm:p-6 shadow-lg flex flex-wrap items-center justify-between gap-5 ${
                arrivalCard.status === 'checked_in'
                  ? 'bg-emerald-50 border-emerald-500 text-slate-950'
                  : arrivalCard.status === 'already_checked_in'
                    ? 'bg-amber-50 border-amber-500 text-slate-950'
                    : 'bg-rose-50 border-rose-500 text-slate-950'
              }`}
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                {arrivalCard.status === 'checked_in' ? (
                  <CheckCircle2
                    className="w-10 h-10 text-emerald-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : arrivalCard.status === 'already_checked_in' ? (
                  <KeyRound
                    className="w-10 h-10 text-amber-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="w-10 h-10 text-rose-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                        arrivalCard.status === 'checked_in'
                          ? 'bg-emerald-700 text-white'
                          : arrivalCard.status === 'already_checked_in'
                            ? 'bg-amber-700 text-white'
                            : 'bg-rose-700 text-white'
                      }`}
                    >
                      {arrivalCard.status === 'checked_in'
                        ? 'Checked In'
                        : arrivalCard.status === 'already_checked_in'
                          ? 'Already Checked In'
                          : 'Invalid Pass'}
                    </span>
                    {arrivalCard.attendee && (
                      <>
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider"
                          style={{ backgroundColor: ribbonBg, color: ribbonInk }}
                        >
                          Accredited Delegate
                        </span>
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white border border-slate-300 font-mono text-xs font-bold text-[#024526] tracking-wider tabular-nums"
                          translate="no"
                        >
                          PIN {arrivalCard.attendee.checkin_pin}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-950 leading-tight">
                    {arrivalCard.headline}
                  </h2>
                  <p className="text-sm text-slate-700">
                    {arrivalCard.subline}
                    {arrivalCard.attendee?.job_title ? ` · ${arrivalCard.attendee.job_title}` : ''}
                  </p>
                  {arrivalCard.sessionLabel && arrivalCard.recordedAt && (
                    <p className="text-xs font-mono text-slate-600 tabular-nums">
                      {arrivalCard.sessionLabel} · Recorded {formatAccraTimestamp(arrivalCard.recordedAt)} GMT
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {arrivalCard.attendee && (
                  <button
                    type="button"
                    onClick={() => void printSingleTag(arrivalCard.attendee!)}
                    className="inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-bold text-white bg-[#024526] hover:bg-[#0C6460] rounded-xl shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Printer className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                    Print Physical Tag
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setArrivalCard(null);
                    handheldInputRef.current?.focus();
                  }}
                  aria-label="Dismiss arrival card"
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[48px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </section>
        )}

        {/* DUAL-PANE FRONT-DESK WORKSPACE */}
        <main className="flex-1 p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT PANE: LIVE CAMERA QR SCANNER + HANDHELD USB SCANNER INPUT */}
          <section
            aria-label="QR Scanner and USB Handheld Input"
            className="lg:col-span-5 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white inline-flex items-center gap-2">
                  <ScanLine className="w-5 h-5 text-emerald-400 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  Handheld Scanner &amp; Instant PIN Input
                </h2>
              </div>
              <p className="text-xs text-slate-300">
                Keep cursor here for USB barcode scanners, or type any 6-digit PIN / QR ticket code and press Enter.
              </p>
              <form onSubmit={handleHandheldSubmit} className="flex items-stretch gap-2 min-w-0">
                <label htmlFor={`${fid}-usb`} className="sr-only">
                  Scan QR code or enter 6-digit PIN
                </label>
                <input
                  ref={handheldInputRef}
                  id={`${fid}-usb`}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={scannerInput}
                  onChange={(e) => setScannerInput(e.target.value)}
                  placeholder="Scan QR or enter 6-digit PIN + Enter…"
                  className="flex-1 min-w-0 w-full min-h-[50px] px-3.5 py-2.5 text-sm sm:text-base font-mono bg-slate-950 text-white placeholder:text-slate-400 border border-slate-700 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                />
                <button
                  type="submit"
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[50px] px-4 text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Go
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white inline-flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                  Live Camera QR Scanner
                </h3>
                <button
                  type="button"
                  onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 text-xs font-bold rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                    cameraActive
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-[#0C6460] hover:bg-emerald-700 text-white'
                  }`}
                >
                  {cameraActive ? (
                    <>
                      <CameraOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Stop Camera
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Start Camera
                    </>
                  )}
                </button>
              </div>

              <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[280px] flex items-center justify-center relative">
                <div id={scannerElementId} className="w-full" />
                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                    <QrCode
                      className="w-12 h-12 text-emerald-400/80 mb-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-white">Camera Scanner Standby</p>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Start the device camera for QR passes, or check in feature-phone delegates directly from the right station.
                    </p>
                  </div>
                )}
              </div>

              {cameraError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-amber-950/90 border border-amber-700 text-xs text-amber-100"
                >
                  {cameraError}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT PANE: FEATURE-PHONE MANUAL CHECK-IN STATION */}
          <section
            aria-label="Feature-Phone Manual Check-In Station"
            className="lg:col-span-7 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white inline-flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                  Feature-Phone Manual Check-In Station
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Tap to search by 6-digit SMS PIN, phone number (+233… or last 4 digits), delegate name, or organization.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                Showing {formatNumber(filteredStationAttendees.length)} of {formatNumber(scopedAttendees.length)}
              </span>
            </div>

            {/* Large High-Contrast Touch Search Bar */}
            <div className="relative">
              <Search
                className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <label htmlFor={`${fid}-station-search`} className="sr-only">
                Search delegates by 6-digit PIN, phone number, name, or organization
              </label>
              <input
                id={`${fid}-station-search`}
                type="search"
                autoComplete="off"
                value={stationSearch}
                onChange={(e) => setStationSearch(e.target.value)}
                placeholder="Type 6-digit PIN, last 4 phone digits, or delegate name…"
                className="w-full min-h-[54px] pl-12 pr-12 py-3 text-base bg-white text-slate-950 placeholder:text-slate-500 border-2 border-slate-300 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              />
              {stationSearch && (
                <button
                  type="button"
                  onClick={() => setStationSearch('')}
                  aria-label="Clear delegate search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* High-Contrast Touch Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'awaiting' as const, label: `Awaiting Arrival (${formatNumber(stats.remaining)})` },
                { key: 'all' as const, label: `All Delegates (${formatNumber(stats.total)})` },
                { key: 'checked_in' as const, label: `Checked In (${formatNumber(stats.checked)})` },
              ].map((pill) => {
                const active = stationFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStationFilter(pill.key)}
                    className={`min-h-[44px] px-4 py-2 text-xs font-bold rounded-xl border transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                      active
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Matching Touch Delegate Cards */}
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-300">
                Loading event delegates…
              </div>
            ) : filteredStationAttendees.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                <p className="text-sm font-semibold text-white">No matching delegates</p>
                <p className="text-xs text-slate-300">
                  {stationFilter === 'awaiting' && stats.total > 0 && !stationSearch
                    ? 'Every delegate for this event has already checked in.'
                    : 'Try searching by surname, 6-digit PIN, or switch to All Delegates.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
                {filteredStationAttendees.slice(0, 40).map((att) => {
                  const busy = busyAttendeeId === att.id;
                  return (
                    <div
                      key={att.id}
                      className="rounded-xl bg-white text-slate-950 p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-4 shadow-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-bold text-slate-950">{att.full_name}</p>
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#EFFDFC] border border-[#0C6460]/35 font-mono text-xs font-bold text-[#024526] tracking-wider tabular-nums"
                            translate="no"
                          >
                            PIN {att.checkin_pin}
                          </span>
                          {att.checked_in && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Checked In
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-700">
                          {att.organization || 'Individual Delegate'}
                          {att.job_title ? ` · ${att.job_title}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                          {att.phone && (
                            <span className="inline-flex items-center gap-1 font-mono" translate="no">
                              <Phone className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                              {att.phone}
                            </span>
                          )}
                          <span className="font-mono" translate="no">
                            {att.registration_code}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!att.checked_in ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void checkInAttendee(att, 'manual')}
                              className="inline-flex items-center gap-1.5 min-h-[48px] px-4 text-sm font-bold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-50 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              Check In
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void checkInAttendee(att, 'manual', { printAfter: true })}
                              className="inline-flex items-center gap-1.5 min-h-[48px] px-4 text-sm font-bold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/40 hover:bg-emerald-100 disabled:opacity-50 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              Check In &amp; Print Tag
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void printSingleTag(att)}
                            className="inline-flex items-center gap-1.5 min-h-[48px] px-4 text-sm font-bold text-slate-900 bg-slate-100 border border-slate-300 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            Print Physical Tag
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* PRINT-ONLY PHYSICAL TAG FOR INSTANT KIOSK PRINTING */}
      {printTarget && (
        <div className="hidden print:grid print-badge-sheet">
          <div className="print-badge-card">
            <KioskLanyardTagCard
              template={activeTemplate}
              attendee={printTarget.attendee}
              qrDataUrl={printTarget.qrDataUrl}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function KioskLanyardTagCard({
  template,
  attendee,
  qrDataUrl,
}: {
  template: BadgeTemplateRow;
  attendee: KioskAttendee;
  qrDataUrl: string;
}) {
  const primaryBg = template.primary_color || '#0C6460';
  const primaryInk = getAccessibleInkColor(primaryBg);
  const ribbonBg = template.accent_color || '#B45309';
  const ribbonInk = getAccessibleInkColor(ribbonBg);

  return (
    <div
      className="w-full h-full flex flex-col justify-between overflow-hidden"
      style={{ backgroundColor: template.background_color || '#FFFFFF' }}
    >
      <div
        className="px-4 py-3 flex flex-col items-center text-center"
        style={{ backgroundColor: primaryBg, color: primaryInk }}
      >
        <div
          className="w-12 h-2 rounded-full mb-2"
          style={{
            backgroundColor:
              primaryInk === '#FFFFFF' ? 'rgba(255,255,255,0.3)' : 'rgba(15,23,42,0.2)',
          }}
          aria-hidden="true"
        />
        {template.logo_url ? (
          <img
            src={template.logo_url}
            alt="TSL Sustainability"
            width={96}
            height={28}
            className="h-7 w-auto object-contain mb-1 bg-white/95 rounded px-1.5 py-0.5"
          />
        ) : (
          <p className="text-[11px] font-bold tracking-widest uppercase">
            TSL Sustainability Academy
          </p>
        )}
        <p className="text-[11px] opacity-90 line-clamp-1 mt-0.5">{attendee.event_title}</p>
      </div>

      <div className="px-4 py-3 flex-1 flex flex-col items-center justify-center text-center gap-1">
        <p className="text-lg font-bold text-slate-900 leading-tight">{attendee.full_name}</p>
        {attendee.job_title && (
          <p className="text-xs font-medium text-slate-600">{attendee.job_title}</p>
        )}
        {template.show_organization && attendee.organization && (
          <p className="text-xs font-semibold text-[#0C6460]">{attendee.organization}</p>
        )}
        <div className="mt-2 flex items-center justify-center gap-2.5">
          {template.show_qr && qrDataUrl && (
            <img
              src={qrDataUrl}
              alt={`Check-in QR code for ${attendee.full_name}`}
              width={80}
              height={80}
              className="w-[80px] h-[80px] border border-slate-200 rounded p-0.5 bg-white"
            />
          )}
          <div className="text-left">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">
              Check-In PIN
            </span>
            <span
              className="inline-block font-mono text-sm font-bold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/30 rounded px-2 py-0.5 tracking-widest tabular-nums"
              translate="no"
            >
              {attendee.checkin_pin}
            </span>
            <span className="block text-[9px] font-mono text-slate-500 mt-1" translate="no">
              {attendee.ticket_qr_code}
            </span>
          </div>
        </div>
      </div>

      {template.show_role_ribbon && (
        <div
          className="px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest"
          style={{ backgroundColor: ribbonBg, color: ribbonInk }}
        >
          Accredited Delegate
        </div>
      )}
    </div>
  );
}

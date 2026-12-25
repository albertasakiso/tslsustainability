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
  UserPlus,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { supabase, subscribeToTableChanges } from '../../../lib/supabase';
import {
  DeskWalkInModal,
  VenueEntranceQrModal,
  type DeskWalkInCreatedAttendee,
} from '../../../components/admin/VenueEntranceQrModal';
import { useCms } from '../../../context/CmsContext';
import { TSL_DEFAULT_LOGO_URL } from '../../../lib/mediaDefaults';
import type {
  PaymentStatus,
  RegistrationStatus,
  TableRow,
  UserRole,
} from '../../../lib/database.types';
import { useAdminOptional } from '../../../components/admin/AdminContext';
import {
  formatDate,
  formatNumber,
  logAudit,
  type AdminActor,
} from '../../../components/admin/adminUtils';
import {
  BadgePrintSheet,
  triggerBadgePrint,
  type BadgePrintMode,
  type BadgeSponsorLogo,
  type BadgeTemplateConfig,
} from '../../../components/shared/BadgePrintEngine';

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
type AttendanceLogRow = TableRow<'attendance_logs'>;

interface ActiveSessionAttendance {
  sessionKey: string;
  sessionLabel: string;
  recordedAt: string;
  method: string;
}

function normalizeSessionKey(label: string): string {
  return label.trim().toLowerCase();
}

function buildActiveSessionsByAttendee(
  logs: AttendanceLogRow[]
): Map<string, Map<string, ActiveSessionAttendance>> {
  const byAttendee = new Map<string, Map<string, ActiveSessionAttendance>>();
  // Logs are ordered descending by recorded_at; iterate reverse for chronological replay
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    const log = logs[i];
    const key = normalizeSessionKey(log.session_label || 'General Session');
    let sessMap = byAttendee.get(log.attendee_id);
    if (!sessMap) {
      sessMap = new Map<string, ActiveSessionAttendance>();
      byAttendee.set(log.attendee_id, sessMap);
    }
    if (log.action === 'check_in') {
      sessMap.set(key, {
        sessionKey: key,
        sessionLabel: log.session_label || 'General Session',
        recordedAt: log.recorded_at,
        method: log.method,
      });
    } else if (log.action === 'check_out') {
      sessMap.delete(key);
    }
  }
  return byAttendee;
}

interface KioskAttendee extends AttendeeRow {
  event_title: string;
  registration_code: string;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  phone_digits: string;
}

interface ArrivalCardState {
  status: 'checked_in' | 'already_checked_in' | 'invalid' | 'cancelled' | 'disambiguate';
  headline: string;
  subline: string;
  attendee?: KioskAttendee;
  sessionLabel?: string;
  recordedAt?: string;
}

const ROSTER_PREVIEW_LIMIT = 40;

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
  preset_standard: 'conference_90x125',
  print_mode: 'thermal_single',
  show_role_band: true,
  show_checkin_pin: true,
  show_sponsors_strip: false,
  show_lanyard_slot: true,
  role_colors: {},
  event_type: null,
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
  const { settings, partnersSponsors } = useCms();
  const brandLogoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const brandName = settings.org_name || 'TSL Sustainability';
  const { eventId: routeEventId } = useParams<{ eventId?: string }>();
  const navigate = useNavigate();
  const adminCtx = useAdminOptional();
  const fid = useId();

  const [fallbackActor, setFallbackActor] = useState<AdminActor>({
    id: '',
    email: '',
    full_name: 'Front-Desk Operator',
    role: 'viewer',
  });
  const [fallbackCanCheckIn, setFallbackCanCheckIn] = useState(false);

  const actor: AdminActor = adminCtx?.actor ?? fallbackActor;
  const canCheckIn = adminCtx ? adminCtx.hasPermission('events.checkin') : fallbackCanCheckIn;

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

  // Resolve current staff actor and real RBAC permission if mounted outside AdminContext
  useEffect(() => {
    if (adminCtx) return;
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (!user || !active) return;

      const { data: profile } = await supabase
        .from('user_profiles')
        .select('role, full_name, is_active')
        .eq('id', user.id)
        .maybeSingle();

      if (!active) return;
      const resolvedRole = (profile?.role as UserRole | undefined) ?? 'viewer';
      const isActiveStaff = profile?.is_active !== false;

      setFallbackActor({
        id: user.id,
        email: user.email ?? '',
        full_name:
          profile?.full_name ||
          (user.user_metadata?.full_name as string | undefined) ||
          user.email ||
          'Front-Desk Operator',
        role: resolvedRole,
      });

      if (!isActiveStaff) {
        setFallbackCanCheckIn(false);
        return;
      }
      if (resolvedRole === 'super_admin') {
        setFallbackCanCheckIn(true);
        return;
      }
      const { data: permRows } = await supabase
        .from('role_permissions')
        .select('permission')
        .eq('role', resolvedRole)
        .eq('permission', 'events.checkin');
      if (active) {
        setFallbackCanCheckIn(Boolean(permRows && permRows.length > 0));
      }
    })();
    return () => {
      active = false;
    };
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
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLogRow[]>([]);
  const [badgeTemplates, setBadgeTemplates] = useState<BadgeTemplateRow[]>([]);

  const [selectedEventId, setSelectedEventId] = useState<string>(routeEventId || '');
  const hasInitializedEventRef = useRef<boolean>(Boolean(routeEventId));
  const prevRouteEventIdRef = useRef<string | undefined>(routeEventId);
  const [sessionPreset, setSessionPreset] =
    useState<(typeof SESSION_PRESETS)[number]>('Main Plenary');
  const [customSession, setCustomSession] = useState('');
  const [soundMuted, setSoundMuted] = useState(false);

  // Scanner + Handheld + Feature-Phone Station
  const [scannerInput, setScannerInput] = useState('');
  const [stationSearch, setStationSearch] = useState('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('awaiting');
  const [showAllRoster, setShowAllRoster] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [arrivalCard, setArrivalCard] = useState<ArrivalCardState | null>(null);
  const [pinDisambiguation, setPinDisambiguation] = useState<KioskAttendee[]>([]);
  const [busyAttendeeId, setBusyAttendeeId] = useState<string | null>(null);

  // Instant Physical Tag Printing
  const [kioskPrintMode, setKioskPrintMode] = useState<BadgePrintMode>('thermal_single');
  const [printTarget, setPrintTarget] = useState<{
    attendee: KioskAttendee;
    qrDataUrl: string;
  } | null>(null);
  const [venueQrOpen, setVenueQrOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);

  const handheldInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanMapRef = useRef<Map<string, number>>(new Map());
  const inFlightScanRef = useRef<Set<string>>(new Set());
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
      const [evRes, regRes, attRes, logRes, badgeRes] = await Promise.all([
        supabase
          .from('events')
          .select('id, title, slug, start_date, location_name, status, badge_template_id')
          .order('start_date', { ascending: false }),
        supabase
          .from('event_registrations')
          .select('id, event_id, registration_code, payment_status, status, primary_contact_phone'),
        supabase.from('registration_attendees').select('*').order('full_name', { ascending: true }),
        supabase
          .from('attendance_logs')
          .select('*')
          .order('recorded_at', { ascending: false })
          .limit(5000),
        supabase.from('badge_templates').select('*').order('is_default', { ascending: false }),
      ]);

      const err = evRes.error || regRes.error || attRes.error || logRes.error || badgeRes.error;
      if (err) {
        showNotice('error', err.message);
      }

      const evList = (evRes.data ?? []) as EventRow[];
      if (!evRes.error) {
        setEvents(evList);
        const shouldAutoSelect = !hasInitializedEventRef.current;
        hasInitializedEventRef.current = true;
        setSelectedEventId((prev) => {
          if (prev) {
            return evList.some((e) => e.id === prev) ? prev : '';
          }
          if (!shouldAutoSelect) {
            return '';
          }
          const preferred =
            evList.find((e) => e.status === 'registration_open') ??
            evList.find((e) => e.status === 'published') ??
            evList[0];
          return preferred?.id ?? '';
        });
      }
      if (!regRes.error) setRegistrations((regRes.data ?? []) as RegistrationRow[]);
      if (!attRes.error) setAttendees((attRes.data ?? []) as AttendeeRow[]);
      if (!logRes.error) setAttendanceLogs((logRes.data ?? []) as AttendanceLogRow[]);
      if (!badgeRes.error) setBadgeTemplates((badgeRes.data ?? []) as BadgeTemplateRow[]);
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (routeEventId !== prevRouteEventIdRef.current) {
      prevRouteEventIdRef.current = routeEventId;
      hasInitializedEventRef.current = true;
      setSelectedEventId(routeEventId || '');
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
        registration_status: reg?.status ?? 'pending',
        phone_digits: normalizeDigits(phone),
      };
    });
  }, [attendees, regMap, eventMap]);

  const scopedAttendees = useMemo(() => {
    if (!selectedEventId) return allKioskAttendees;
    return allKioskAttendees.filter((a) => a.event_id === selectedEventId);
  }, [allKioskAttendees, selectedEventId]);

  const activeSessionsMap = useMemo(
    () => buildActiveSessionsByAttendee(attendanceLogs),
    [attendanceLogs]
  );

  const currentSessionKey = useMemo(
    () => normalizeSessionKey(effectiveSessionLabel),
    [effectiveSessionLabel]
  );

  const getAttendeeSessions = useCallback(
    (attendeeId: string): ActiveSessionAttendance[] => {
      const map = activeSessionsMap.get(attendeeId);
      return map ? Array.from(map.values()) : [];
    },
    [activeSessionsMap]
  );

  const isCheckedInForCurrentSession = useCallback(
    (attendeeId: string): boolean => {
      return Boolean(activeSessionsMap.get(attendeeId)?.has(currentSessionKey));
    },
    [activeSessionsMap, currentSessionKey]
  );

  const stats = useMemo(() => {
    const total = scopedAttendees.length;
    const checkedSession = scopedAttendees.filter((a) => isCheckedInForCurrentSession(a.id)).length;
    const checkedAny = scopedAttendees.filter(
      (a) => a.checked_in || (activeSessionsMap.get(a.id)?.size ?? 0) > 0
    ).length;
    const printed = scopedAttendees.filter((a) => a.badge_printed).length;
    const remaining = Math.max(0, total - checkedSession);
    const pct = total > 0 ? Math.round((checkedSession / total) * 100) : 0;
    return { total, checked: checkedSession, checkedAny, printed, remaining, pct };
  }, [scopedAttendees, isCheckedInForCurrentSession, activeSessionsMap]);

  const activeEvent = selectedEventId ? eventMap.get(selectedEventId) ?? null : null;

  const activeTemplate = useMemo(() => {
    if (activeEvent?.badge_template_id) {
      const matched = badgeTemplates.find((b) => b.id === activeEvent.badge_template_id);
      if (matched) return matched;
    }
    return badgeTemplates.find((b) => b.is_default) ?? badgeTemplates[0] ?? FALLBACK_TEMPLATE;
  }, [activeEvent, badgeTemplates]);

  const activeTemplateConfig = useMemo<BadgeTemplateConfig>(
    () => ({
      ...activeTemplate,
      role_colors:
        activeTemplate.role_colors &&
        typeof activeTemplate.role_colors === 'object' &&
        !Array.isArray(activeTemplate.role_colors)
          ? (activeTemplate.role_colors as Record<string, string>)
          : undefined,
    }),
    [activeTemplate]
  );

  const activeSponsors = useMemo<BadgeSponsorLogo[]>(() => {
    return partnersSponsors
      .filter(
        (p) =>
          p.is_published &&
          Boolean(p.logo_url) &&
          ((Boolean(selectedEventId) && p.event_id === selectedEventId) ||
            (p.show_on_event_badges === true &&
              (!p.event_id || !selectedEventId || p.event_id === selectedEventId)))
      )
      .sort((a, b) => {
        const aEventMatch = Boolean(selectedEventId && a.event_id === selectedEventId) ? 0 : 1;
        const bEventMatch = Boolean(selectedEventId && b.event_id === selectedEventId) ? 0 : 1;
        if (aEventMatch !== bEventMatch) return aEventMatch - bEventMatch;
        const aBadgeFlag = a.show_on_event_badges === true ? 0 : 1;
        const bBadgeFlag = b.show_on_event_badges === true ? 0 : 1;
        if (aBadgeFlag !== bBadgeFlag) return aBadgeFlag - bBadgeFlag;
        return (a.display_order ?? 0) - (b.display_order ?? 0);
      })
      .slice(0, 4)
      .map((p) => ({ name: p.name, logo_url: p.logo_url }));
  }, [partnersSponsors, selectedEventId]);

  // Print Single Physical Tag directly from Kiosk (via BadgePrintEngine)
  const printSingleTag = useCallback(
    async (att: KioskAttendee) => {
      if (!canCheckIn) {
        showNotice('error', 'You do not have permission to print tags or modify check-in state.');
        return;
      }
      if (att.registration_status === 'cancelled') {
        showNotice('error', `Cannot print tag: registration ${att.registration_code} is cancelled.`);
        return;
      }
      try {
        const qrDataUrl = await QRCode.toDataURL(att.ticket_qr_code, { width: 220, margin: 1 });
        setPrintTarget({ attendee: att, qrDataUrl });
        await new Promise((resolve) => setTimeout(resolve, 140));
        triggerBadgePrint('tsl-kiosk-badge-print-sheet', activeTemplateConfig, kioskPrintMode);
        const nowIso = new Date().toISOString();
        const { error: printErr } = await supabase
          .from('registration_attendees')
          .update({
            badge_printed: true,
            badge_printed_at: nowIso,
            badge_print_requested: false,
          })
          .eq('id', att.id);
        if (printErr) {
          showNotice(
            'error',
            `Print dialog opened, but failed to mark tag as printed: ${printErr.message}`
          );
          return;
        }
        setAttendees((prev) =>
          prev.map((row) =>
            row.id === att.id
              ? {
                  ...row,
                  badge_printed: true,
                  badge_printed_at: nowIso,
                  badge_print_requested: false,
                }
              : row
          )
        );
        await logAudit(actor, {
          action: 'attendance.kiosk_print_tag',
          entityType: 'registration_attendees',
          entityId: att.id,
          summary: `Printed ${kioskPrintMode} physical badge for ${att.full_name} (PIN ${att.checkin_pin}) from Front-Desk Kiosk`,
          metadata: {
            event_id: att.event_id,
            template_id: activeTemplate.id,
            print_mode: kioskPrintMode,
          },
        });
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : 'Unable to print lanyard tag.');
      }
    },
    [activeTemplate.id, activeTemplateConfig, actor, canCheckIn, kioskPrintMode, showNotice]
  );

  // Core Kiosk Check-In Action (Sequential & Atomic)
  const checkInAttendee = useCallback(
    async (
      att: KioskAttendee,
      method: 'qr_scan' | 'manual',
      opts?: { printAfter?: boolean }
    ) => {
      if (!canCheckIn) {
        showNotice('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      setPinDisambiguation([]);
      setBusyAttendeeId(att.id);
      try {
        if (att.registration_status === 'cancelled') {
          playKioskChime('error', soundMuted);
          setArrivalCard({
            status: 'cancelled',
            headline: `Registration Cancelled — ${att.full_name}`,
            subline: `${att.organization || att.event_title} · Booking ${att.registration_code} is cancelled and cannot be checked in.`,
            attendee: att,
          });
          showNotice(
            'error',
            `Blocked check-in: ${att.full_name} (${att.registration_code}) is cancelled.`
          );
          return;
        }

        const attendeeSessionMap = activeSessionsMap.get(att.id);
        const existingSessionLog = attendeeSessionMap?.get(currentSessionKey);
        if (existingSessionLog) {
          playKioskChime('warning', soundMuted);
          const sessionList = Array.from(attendeeSessionMap?.values() ?? [])
            .map((s) => s.sessionLabel)
            .join(', ');
          setArrivalCard({
            status: 'already_checked_in',
            headline: `Already Checked In (${effectiveSessionLabel}) — ${att.full_name}`,
            subline: `${att.organization || att.event_title} · Checked into ${effectiveSessionLabel} at ${formatAccraTimestamp(existingSessionLog.recordedAt)} GMT${sessionList ? ` · Sessions: ${sessionList}` : ''}`,
            attendee: att,
            sessionLabel: effectiveSessionLabel,
            recordedAt: existingSessionLog.recordedAt,
          });
          if (opts?.printAfter) {
            await printSingleTag(att);
          }
          return;
        }

        const nowIso = new Date().toISOString();
        const hadEarlierSessions = att.checked_in || (attendeeSessionMap?.size ?? 0) > 0;
        const nextCheckedInAt = att.checked_in_at || nowIso;

        // Step 1: Set registration_attendees.checked_in on first check-in (preserve earliest timestamp)
        if (!att.checked_in) {
          const { data: updRows, error: updErr } = await supabase
            .from('registration_attendees')
            .update({ checked_in: true, checked_in_at: nextCheckedInAt })
            .eq('id', att.id)
            .select('id');

          if (updErr || !updRows || updRows.length === 0) {
            playKioskChime('error', soundMuted);
            showNotice(
              'error',
              updErr?.message || 'Check-in failed: unable to update delegate record.'
            );
            return;
          }
        }

        // Step 2: Insert attendance log for current session; rollback only if no prior session logs existed
        const { data: insertedLog, error: logErr } = await supabase
          .from('attendance_logs')
          .insert({
            event_id: att.event_id,
            attendee_id: att.id,
            session_label: effectiveSessionLabel,
            action: 'check_in',
            method,
            scanned_by: actor.id || null,
            recorded_at: nowIso,
          })
          .select('*')
          .single();

        if (logErr) {
          if (!hadEarlierSessions) {
            await supabase
              .from('registration_attendees')
              .update({ checked_in: false, checked_in_at: null })
              .eq('id', att.id);
          }
          playKioskChime('error', soundMuted);
          showNotice('error', logErr.message || 'Check-in failed while recording attendance log.');
          return;
        }

        const updated: KioskAttendee = {
          ...att,
          checked_in: true,
          checked_in_at: nextCheckedInAt,
        };
        setAttendees((prev) =>
          prev.map((row) =>
            row.id === att.id
              ? { ...row, checked_in: true, checked_in_at: nextCheckedInAt }
              : row
          )
        );
        if (insertedLog) {
          setAttendanceLogs((prev) => [insertedLog as AttendanceLogRow, ...prev]);
        }

        const totalSessionsNow = (attendeeSessionMap?.size ?? 0) + 1;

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
            sessions_attended_count: totalSessionsNow,
          },
        });

        playKioskChime('success', soundMuted);
        setArrivalCard({
          status: 'checked_in',
          headline: `Welcome, ${att.full_name}`,
          subline: `${att.organization || att.event_title} · ${totalSessionsNow} session${
            totalSessionsNow === 1 ? '' : 's'
          } attended`,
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
    [
      activeSessionsMap,
      actor,
      canCheckIn,
      currentSessionKey,
      effectiveSessionLabel,
      printSingleTag,
      showNotice,
      soundMuted,
    ]
  );

  // Resolve QR / Handheld / Feature-Phone PIN input
  const resolveCode = useCallback(
    async (raw: string, method: 'qr_scan' | 'manual') => {
      if (!canCheckIn) {
        showNotice('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      const cleaned = raw.trim();
      if (!cleaned) return;
      const upper = cleaned.toUpperCase();
      const digits = normalizeDigits(cleaned);
      const pool = selectedEventId ? scopedAttendees : allKioskAttendees;

      setPinDisambiguation([]);

      // 1. Exact QR ticket code match (globally unique)
      const byQr =
        pool.find((a) => a.ticket_qr_code.toUpperCase() === upper) ??
        allKioskAttendees.find((a) => a.ticket_qr_code.toUpperCase() === upper);
      if (byQr) {
        await checkInAttendee(byQr, method);
        return;
      }

      // 2. 6-Digit Feature-Phone PIN match (with cross-event collision disambiguation)
      if (/^\d{6}$/.test(digits)) {
        const scopedPinMatches = pool.filter((a) => a.checkin_pin === digits);
        if (scopedPinMatches.length === 1) {
          await checkInAttendee(scopedPinMatches[0], method);
          return;
        }
        if (scopedPinMatches.length > 1) {
          setPinDisambiguation(scopedPinMatches);
          playKioskChime('warning', soundMuted);
          setArrivalCard({
            status: 'disambiguate',
            headline: `PIN ${digits} Matches ${scopedPinMatches.length} Events`,
            subline:
              'Multiple events share this 6-digit PIN in All Events mode. Select the arriving delegate and event below.',
          });
          return;
        }
        if (selectedEventId) {
          const crossEventMatches = allKioskAttendees.filter((a) => a.checkin_pin === digits);
          if (crossEventMatches.length > 0) {
            setPinDisambiguation(crossEventMatches);
            playKioskChime('warning', soundMuted);
            setArrivalCard({
              status: 'disambiguate',
              headline: `PIN ${digits} Found in Another Event`,
              subline:
                'This PIN is not registered in the currently selected event desk. Confirm below if you intend to check them in.',
            });
            return;
          }
        }
      }

      // 3. Registration code match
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

      // 4. Phone number match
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
    [allKioskAttendees, canCheckIn, checkInAttendee, scopedAttendees, selectedEventId, showNotice, soundMuted]
  );

  // Keep latest scan resolver in a ref so Html5Qrcode never calls stale state closures
  const resolveCodeRef = useRef(resolveCode);
  useEffect(() => {
    resolveCodeRef.current = resolveCode;
  }, [resolveCode]);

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
    if (!canCheckIn) {
      showNotice('error', 'You do not have permission to activate the check-in scanner.');
      return;
    }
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
          if (!cleaned) return;
          const key = cleaned.toUpperCase();
          const now = Date.now();
          const prevTs = lastScanMapRef.current.get(key) ?? 0;
          if (now - prevTs < 3500 || inFlightScanRef.current.has(key)) {
            return;
          }
          lastScanMapRef.current.set(key, now);
          inFlightScanRef.current.add(key);
          void resolveCodeRef.current(cleaned, 'qr_scan').finally(() => {
            inFlightScanRef.current.delete(key);
          });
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

  // Subscribe to Supabase Realtime so phone self-check-ins push into the Badge Print Queue live
  useEffect(() => {
    const unsub = subscribeToTableChanges(
      'tsl-kiosk-live-arrivals',
      ['attendance_logs', 'registration_attendees'],
      (payload) => {
        if (payload.eventType === 'INSERT') {
          playKioskChime('success', soundMuted);
        }
        void loadData();
      }
    );
    return unsub;
  }, [loadData, soundMuted]);

  const badgePrintQueue = useMemo(() => {
    return scopedAttendees
      .filter((a) => a.checked_in && !a.badge_printed && a.registration_status !== 'cancelled')
      .sort((a, b) => {
        if (a.badge_print_requested !== b.badge_print_requested) {
          return a.badge_print_requested ? -1 : 1;
        }
        const tA = new Date(a.badge_print_requested_at || a.checked_in_at || a.created_at).getTime();
        const tB = new Date(b.badge_print_requested_at || b.checked_in_at || b.created_at).getTime();
        return tB - tA;
      });
  }, [scopedAttendees]);

  const handleDeskWalkInCreated = useCallback(
    async (created: DeskWalkInCreatedAttendee, printNow: boolean) => {
      await loadData();
      const kioskRow: KioskAttendee = {
        ...created,
        dietary_requirements: null,
        badge_print_requested: true,
        badge_print_requested_at: created.checked_in_at,
        checkin_source: 'feature_phone',
        certificate_issued: false,
        certificate_code: null,
        created_at: created.checked_in_at || new Date().toISOString(),
        payment_status: 'pending',
        registration_status: 'confirmed',
        phone_digits: normalizeDigits(created.phone),
      };
      playKioskChime('success', soundMuted);
      setArrivalCard({
        status: 'checked_in',
        headline: `Desk Check-In Recorded — ${created.full_name}`,
        subline: `${created.organization || created.event_title} · PIN ${created.checkin_pin} · Feature-Phone / Walk-In`,
        attendee: kioskRow,
        sessionLabel: effectiveSessionLabel,
        recordedAt: created.checked_in_at ?? undefined,
      });
      if (printNow) {
        await printSingleTag(kioskRow);
      }
    },
    [effectiveSessionLabel, loadData, printSingleTag, soundMuted]
  );

  // Filtered Delegate List for Feature-Phone Manual Check-In Station
  const filteredStationAttendees = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    const digits = normalizeDigits(stationSearch);
    return scopedAttendees.filter((a) => {
      const checkedThisSession = isCheckedInForCurrentSession(a.id);
      if (stationFilter === 'awaiting' && checkedThisSession) return false;
      if (stationFilter === 'checked_in' && !checkedThisSession) return false;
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
  }, [scopedAttendees, stationFilter, stationSearch, isCheckedInForCurrentSession]);

  const isRosterTruncated =
    !showAllRoster && filteredStationAttendees.length > ROSTER_PREVIEW_LIMIT;
  const visibleStationAttendees = isRosterTruncated
    ? filteredStationAttendees.slice(0, ROSTER_PREVIEW_LIMIT)
    : filteredStationAttendees;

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
                <div className="w-10 h-10 rounded-lg bg-white p-1 ring-1 ring-white/25 flex items-center justify-center shrink-0">
                  <img
                    src={brandLogoUrl}
                    alt={brandName}
                    width={36}
                    height={36}
                    className="w-8 h-8 object-contain"
                  />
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
                    hasInitializedEventRef.current = true;
                    setSelectedEventId(nextId);
                    setArrivalCard(null);
                    setPinDisambiguation([]);
                    setShowAllRoster(false);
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

                <label htmlFor={`${fid}-kprintmode`} className="sr-only">
                  Badge printer output mode
                </label>
                <select
                  id={`${fid}-kprintmode`}
                  value={kioskPrintMode}
                  onChange={(e) => setKioskPrintMode(e.target.value as BadgePrintMode)}
                  className="min-h-[44px] px-3 py-1.5 text-xs font-semibold bg-emerald-950/90 text-emerald-100 border border-emerald-600/70 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <option value="thermal_single">Thermal Single Roll</option>
                  <option value="pvc_direct">PVC Direct-to-Card</option>
                  <option value="a4_sheet_cropmarks">A4 Cut-Sheet + Crop Marks</option>
                </select>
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
                onClick={() => setVenueQrOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-bold rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              >
                <QrCode className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>Venue Entrance QR</span>
              </button>

              {canCheckIn && (
                <button
                  type="button"
                  onClick={() => setWalkInOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden md:inline">Feature-Phone / Walk-In</span>
                </button>
              )}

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
                {effectiveSessionLabel}:{' '}
                <span className="text-emerald-300">
                  {formatNumber(stats.checked)} / {formatNumber(stats.total)}
                </span>{' '}
                <span className="text-slate-300 font-normal">({stats.pct}%)</span>
              </span>
              <span className="text-slate-300">
                Unique Attended:{' '}
                <strong className="text-teal-300">{formatNumber(stats.checkedAny)}</strong>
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

        {/* READ-ONLY RBAC BANNER */}
        {!canCheckIn && (
          <div className="px-4 sm:px-6 pt-4">
            <div
              role="alert"
              className="rounded-xl border border-amber-500/70 bg-amber-950/90 px-4 py-3 text-sm text-amber-100 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                <strong className="text-white">Read-Only Kiosk Mode:</strong> Your role does not hold the <code className="font-mono text-amber-200">events.checkin</code> permission. Live scanning, check-in, and tag printing controls are disabled.
              </span>
            </div>
          </div>
        )}

        {/* LIVE SELF-CHECK-IN & BADGE PRINT QUEUE */}
        {badgePrintQueue.length > 0 && (
          <section
            aria-label="Live Badge Print Queue"
            className="px-4 sm:px-6 pt-4"
          >
            <div className="rounded-2xl border border-amber-400/60 bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-400/20 text-amber-300">
                    <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      Live Badge Print Queue
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950 tabular-nums">
                        {badgePrintQueue.length} waiting
                      </span>
                    </h2>
                    <p className="text-xs text-slate-300">
                      Participants who signed in via Venue Entrance QR or desk entry awaiting physical name badge printing.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {badgePrintQueue.slice(0, 6).map((att) => (
                  <div
                    key={att.id}
                    className="rounded-xl bg-slate-950/90 border border-slate-700/80 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold text-white truncate">{att.full_name}</p>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-950 text-emerald-300 border border-emerald-700/70">
                          {att.checkin_source === 'self_qr_walkin'
                            ? 'Venue QR Walk-In'
                            : att.checkin_source === 'self_qr'
                              ? 'Venue QR'
                              : att.checkin_source === 'feature_phone'
                                ? 'Feature Phone'
                                : att.attendee_role || 'Delegate'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 truncate mt-0.5">
                        {[att.organization, `PIN ${att.checkin_pin}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canCheckIn}
                      onClick={() => void printSingleTag(att)}
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[42px] px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                    >
                      <Printer className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      Print Tag
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* HIGH-VISIBILITY ARRIVAL CONFIRMATION CARD */}
        {arrivalCard && (
          <section
            aria-live="polite"
            aria-label="Latest arrival status"
            className="px-4 sm:px-6 pt-4"
          >
            <div
              className={`rounded-2xl border-2 p-5 sm:p-6 shadow-lg space-y-4 ${
                arrivalCard.status === 'checked_in'
                  ? 'bg-emerald-50 border-emerald-500 text-slate-950'
                  : arrivalCard.status === 'already_checked_in' || arrivalCard.status === 'disambiguate'
                    ? 'bg-amber-50 border-amber-500 text-slate-950'
                    : 'bg-rose-50 border-rose-600 text-slate-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-5">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  {arrivalCard.status === 'checked_in' ? (
                    <CheckCircle2
                      className="w-10 h-10 text-emerald-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : arrivalCard.status === 'already_checked_in' || arrivalCard.status === 'disambiguate' ? (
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
                            : arrivalCard.status === 'already_checked_in' || arrivalCard.status === 'disambiguate'
                              ? 'bg-amber-700 text-white'
                              : 'bg-rose-700 text-white'
                        }`}
                      >
                        {arrivalCard.status === 'checked_in'
                          ? 'Checked In'
                          : arrivalCard.status === 'already_checked_in'
                            ? 'Already Checked In'
                            : arrivalCard.status === 'disambiguate'
                              ? 'Select Event'
                              : arrivalCard.status === 'cancelled'
                                ? 'Registration Cancelled'
                                : 'Invalid Pass'}
                      </span>
                      {arrivalCard.attendee && (
                        <>
                          {arrivalCard.status !== 'cancelled' && (
                            <span
                              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider"
                              style={{ backgroundColor: ribbonBg, color: ribbonInk }}
                            >
                              Accredited Delegate
                            </span>
                          )}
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
                  {arrivalCard.attendee &&
                    arrivalCard.status !== 'cancelled' &&
                    canCheckIn && (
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
                      setPinDisambiguation([]);
                      handheldInputRef.current?.focus();
                    }}
                    aria-label="Dismiss arrival card"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[48px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              {/* Cross-Event 6-Digit PIN Disambiguation Picker */}
              {pinDisambiguation.length > 0 && (
                <div className="pt-3 border-t border-amber-300/80 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-950">
                    Choose Matching Event &amp; Delegate ({pinDisambiguation.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {pinDisambiguation.map((cand) => {
                      const isCancelled = cand.registration_status === 'cancelled';
                      return (
                        <div
                          key={cand.id}
                          className="rounded-xl bg-white border border-amber-300 p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-950">{cand.full_name}</p>
                            <p className="text-xs font-semibold text-[#0C6460] truncate">
                              {cand.event_title}
                            </p>
                            <p className="text-xs text-slate-600">
                              {cand.organization || 'Individual'} ·{' '}
                              <span className="font-mono" translate="no">
                                {cand.registration_code}
                              </span>
                            </p>
                          </div>
                          {isCancelled ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300">
                              Cancelled
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!canCheckIn || busyAttendeeId === cand.id}
                              onClick={() => void checkInAttendee(cand, 'manual')}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-bold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              {isCheckedInForCurrentSession(cand.id)
                                ? 'Inspect Status'
                                : 'Check In Here'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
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
                  disabled={!canCheckIn}
                  value={scannerInput}
                  onChange={(e) => setScannerInput(e.target.value)}
                  placeholder={
                    canCheckIn
                      ? 'Scan QR or enter 6-digit PIN + Enter…'
                      : 'Check-in permission required…'
                  }
                  className="flex-1 min-w-0 w-full min-h-[50px] px-3.5 py-2.5 text-sm sm:text-base font-mono bg-slate-950 text-white placeholder:text-slate-400 border border-slate-700 rounded-xl disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                />
                <button
                  type="submit"
                  disabled={!canCheckIn}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[50px] px-4 text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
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
                  disabled={!canCheckIn && !cameraActive}
                  onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 text-xs font-bold rounded-xl disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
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
                Showing {formatNumber(visibleStationAttendees.length)} of{' '}
                {formatNumber(filteredStationAttendees.length)} matching ({formatNumber(scopedAttendees.length)} total)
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
                {
                  key: 'awaiting' as const,
                  label: `Awaiting ${effectiveSessionLabel} (${formatNumber(stats.remaining)})`,
                },
                { key: 'all' as const, label: `All Delegates (${formatNumber(stats.total)})` },
                {
                  key: 'checked_in' as const,
                  label: `In ${effectiveSessionLabel} (${formatNumber(stats.checked)})`,
                },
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
              <div className="space-y-3">
                {filteredStationAttendees.length > ROSTER_PREVIEW_LIMIT && (
                  <div
                    role="status"
                    className="rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200"
                  >
                    <span>
                      {isRosterTruncated
                        ? `Showing ${ROSTER_PREVIEW_LIMIT} of ${formatNumber(filteredStationAttendees.length)} delegates — type Name, Phone, or 6-digit PIN to filter`
                        : `Showing all ${formatNumber(filteredStationAttendees.length)} delegates`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllRoster((prev) => !prev)}
                      className="min-h-[44px] px-3.5 py-1.5 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                    >
                      {isRosterTruncated
                        ? `Show all (${formatNumber(filteredStationAttendees.length)})`
                        : `Show first ${ROSTER_PREVIEW_LIMIT}`}
                    </button>
                  </div>
                )}

                <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
                  {visibleStationAttendees.map((att) => {
                    const busy = busyAttendeeId === att.id;
                    const isCancelled = att.registration_status === 'cancelled';
                    const attendedSessions = getAttendeeSessions(att.id);
                    const checkedThisSession = isCheckedInForCurrentSession(att.id);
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
                            {isCancelled && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300">
                                <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Cancelled
                              </span>
                            )}
                            {checkedThisSession ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                In {effectiveSessionLabel}
                              </span>
                            ) : attendedSessions.length > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-900 border border-sky-300">
                                {attendedSessions.length} Prior Session
                                {attendedSessions.length === 1 ? '' : 's'}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-slate-700">
                            {att.organization || 'Individual Delegate'}
                            {att.job_title ? ` · ${att.job_title}` : ''}
                            {!selectedEventId ? ` · ${att.event_title}` : ''}
                          </p>
                          {attendedSessions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {attendedSessions.map((sess) => (
                                <span
                                  key={sess.sessionKey}
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                                >
                                  {sess.sessionLabel}
                                </span>
                              ))}
                            </div>
                          )}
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
                          {isCancelled ? (
                            <span className="inline-flex items-center min-h-[44px] px-3 text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl">
                              Check-In Blocked
                            </span>
                          ) : !canCheckIn ? (
                            <span className="text-xs font-medium text-slate-500">Read-only</span>
                          ) : !checkedThisSession ? (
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
              </div>
            )}
          </section>
        </main>
      </div>

      {/* PRINT-ONLY PHYSICAL TAG FOR INSTANT KIOSK PRINTING (BadgePrintEngine) */}
      {printTarget && (
        <BadgePrintSheet
          sheetId="tsl-kiosk-badge-print-sheet"
          attendees={[
            {
              id: printTarget.attendee.id,
              full_name: printTarget.attendee.full_name,
              organization: printTarget.attendee.organization,
              job_title: printTarget.attendee.job_title,
              role: printTarget.attendee.attendee_role || 'delegate',
              ticket_qr_code: printTarget.attendee.ticket_qr_code,
              checkin_pin: printTarget.attendee.checkin_pin,
              email: printTarget.attendee.email,
            },
          ]}
          template={activeTemplateConfig}
          eventTitle={printTarget.attendee.event_title}
          eventDates={activeEvent?.start_date ? formatDate(activeEvent.start_date) : undefined}
          eventLocation={activeEvent?.location_name ?? undefined}
          orgName={brandName}
          orgLogoUrl={brandLogoUrl}
          sponsors={activeSponsors}
          printMode={kioskPrintMode}
          showCropMarks={kioskPrintMode === 'a4_sheet_cropmarks'}
          qrMap={{ [printTarget.attendee.ticket_qr_code]: printTarget.qrDataUrl }}
          printOnly
        />
      )}
      <VenueEntranceQrModal
        open={venueQrOpen}
        onClose={() => setVenueQrOpen(false)}
        events={events}
        selectedEventId={selectedEventId}
        orgName={brandName}
        orgLogoUrl={brandLogoUrl}
      />

      <DeskWalkInModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        events={events}
        selectedEventId={selectedEventId}
        sessionLabel={effectiveSessionLabel}
        onCheckedIn={(created, printNow) => void handleDeskWalkInCreated(created, printNow)}
      />
    </div>
  );
}

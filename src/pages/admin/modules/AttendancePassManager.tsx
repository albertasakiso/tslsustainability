import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  IdCard,
  KeyRound,
  Maximize2,
  MessageSquare,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { supabase, subscribeToTableChanges } from '../../../lib/supabase';
import {
  DeskWalkInModal,
  VenueEntranceQrModal,
} from '../../../components/admin/VenueEntranceQrModal';
import { useCms } from '../../../context/CmsContext';
import type { PaymentStatus, RegistrationStatus, TableRow } from '../../../lib/database.types';
import {
  BADGE_PRESET_STANDARDS,
  BadgePrintCard,
  BadgePrintSheet,
  computeA4GridLayout,
  DEFAULT_ROLE_COLORS,
  resolveBadgeDimensions,
  triggerBadgePrint,
  type BadgePrintMode,
  type BadgeRoleKey,
  type BadgeSponsorLogo,
  type BadgeTemplateConfig,
} from '../../../components/shared/BadgePrintEngine';
import {
  useAdmin,
  useAdminModuleActive,
  useAdminSearchParams,
} from '../../../components/admin/AdminContext';
import {
  AdminDataTable,
  type BulkAction,
  type TableColumn,
} from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  formatDate,
  formatNumber,
  logAudit,
} from '../../../components/admin/adminUtils';

type EventRow = Pick<
  TableRow<'events'>,
  'id' | 'title' | 'slug' | 'start_date' | 'end_date' | 'location_name' | 'status' | 'badge_template_id'
>;
type RegistrationRow = Pick<
  TableRow<'event_registrations'>,
  'id' | 'event_id' | 'registration_code' | 'payment_status' | 'status' | 'primary_contact_name' | 'primary_contact_phone'
>;
type AttendeeRow = TableRow<'registration_attendees'>;
type BadgeTemplateRow = TableRow<'badge_templates'>;
type AttendanceLogRow = TableRow<'attendance_logs'>;

type AttendanceTab = 'passes' | 'scanner' | 'tags' | 'register';

interface EnrichedAttendee extends AttendeeRow {
  event_title: string;
  registration_code: string;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  phone_digits: string;
}

interface EnrichedAttendanceLog extends AttendanceLogRow {
  attendee_name: string;
  attendee_org: string;
  attendee_pin: string;
  attendee_phone: string;
  ticket_qr_code: string;
  attendee_checked_in: boolean;
  attendee_row: EnrichedAttendee | null;
  event_title: string;
}

interface ExpressBanner {
  status: 'checked_in' | 'already_checked_in' | 'invalid' | 'cancelled' | 'disambiguate';
  title: string;
  detail: string;
  attendee?: EnrichedAttendee;
  timestamp?: string;
}

type SmsPassResponse = Record<string, unknown> & {
  ok?: boolean;
  not_configured?: boolean;
  attendee_id?: string;
  checkin_pin?: string;
  phone?: string;
  pass_text?: string;
  error?: string;
};

const SESSION_PRESETS = [
  'Main Plenary',
  'Day 1 Morning',
  'Day 1 Afternoon',
  'Day 2 Morning',
  'Custom',
] as const;

const TAB_KEYS: readonly AttendanceTab[] = ['passes', 'scanner', 'tags', 'register'] as const;

const PAYMENT_TONES: Record<PaymentStatus, AdminTone> = {
  paid: 'emerald',
  waived: 'teal',
  partially_paid: 'sky',
  pending: 'amber',
  refunded: 'rose',
  failed: 'rose',
};

const FALLBACK_BADGE_TEMPLATE: BadgeTemplateRow = {
  id: 'default-fallback-template',
  name: 'TSL Standard Lanyard Badge',
  description: 'Default institutional delegate lanyard badge',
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
  print_mode: 'a4_sheet_cropmarks',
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

function formatStatusLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function normalizeDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D+/g, '');
}

function playFeedbackChime(kind: 'success' | 'warning' | 'error', muted: boolean) {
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
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(440, now + 0.1);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.27);
    }
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Web Audio API unavailable or blocked by browser autoplay policy
  }
}

export function AttendancePassManager() {
  const { settings, partnersSponsors } = useCms();
  const { actor, hasPermission, notify } = useAdmin();
  const isModuleActive = useAdminModuleActive();
  const canCheckIn = hasPermission('events.checkin');
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const fid = useId();

  const rawTab = searchParams.get('tab');
  const activeTab: AttendanceTab =
    rawTab === 'scanner' || rawTab === 'tags' || rawTab === 'register' ? rawTab : 'passes';

  const tabRefs = useRef<Partial<Record<AttendanceTab, HTMLButtonElement | null>>>({});
  const expressInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanMapRef = useRef<Map<string, number>>(new Map());
  const inFlightScanRef = useRef<Set<string>>(new Set());
  const scannerElementId = 'tsl-attendance-pass-qr-reader';

  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLogRow[]>([]);
  const [badgeTemplates, setBadgeTemplates] = useState<BadgeTemplateRow[]>([]);

  const [selectedEventId, setSelectedEventId] = useState<string>(() => searchParams.get('event') || '');
  const hasInitializedEventRef = useRef<boolean>(Boolean(searchParams.get('event')));
  const [sessionPreset, setSessionPreset] = useState<(typeof SESSION_PRESETS)[number]>('Main Plenary');
  const [customSessionLabel, setCustomSessionLabel] = useState('');
  const [soundMuted, setSoundMuted] = useState(false);

  // Scanner & Express Desk
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [expressQuery, setExpressQuery] = useState('');
  const [expressBanner, setExpressBanner] = useState<ExpressBanner | null>(null);
  const [groupCandidates, setGroupCandidates] = useState<EnrichedAttendee[]>([]);

  // Row & Modal Action State
  const [sendingSmsId, setSendingSmsId] = useState<string | null>(null);
  const [viewPassAttendee, setViewPassAttendee] = useState<EnrichedAttendee | null>(null);
  const [viewPassQrUrl, setViewPassQrUrl] = useState<string>('');
  const [copiedPassKey, setCopiedPassKey] = useState<string | null>(null);
  const [undoTarget, setUndoTarget] = useState<EnrichedAttendee | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [markAllPrintedConfirmOpen, setMarkAllPrintedConfirmOpen] = useState(false);
  const [markingPrinted, setMarkingPrinted] = useState(false);

  // Physical Tag Printing & Studio
  const [activeTemplateId, setActiveTemplateId] = useState<string>('');
  const [previewAttendeeId, setPreviewAttendeeId] = useState<string>('');
  const [previewRole, setPreviewRole] = useState<BadgeRoleKey>('delegate');
  const [printOutputMode, setPrintOutputMode] = useState<BadgePrintMode>('a4_sheet_cropmarks');
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [previewQrUrl, setPreviewQrUrl] = useState<string>('');
  const [printAttendees, setPrintAttendees] = useState<EnrichedAttendee[]>([]);
  const [printQrMap, setPrintQrMap] = useState<Record<string, string>>({});
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const effectiveSessionLabel = useMemo(() => {
    if (sessionPreset === 'Custom') {
      return customSessionLabel.trim() || 'General Session';
    }
    return sessionPreset;
  }, [sessionPreset, customSessionLabel]);

  const setActiveTab = (tab: AttendanceTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      if (selectedEventId) next.set('event', selectedEventId);
      else next.delete('event');
      return next;
    });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % TAB_KEYS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_KEYS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetKey = TAB_KEYS[nextIdx];
      setActiveTab(targetKey);
      tabRefs.current[targetKey]?.focus();
    }
  };

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
      }
      try {
        const [evRes, regRes, attRes, logRes, badgeRes] = await Promise.all([
          supabase
            .from('events')
            .select('id, title, slug, start_date, end_date, location_name, status, badge_template_id')
            .order('start_date', { ascending: false }),
          supabase
            .from('event_registrations')
            .select('id, event_id, registration_code, payment_status, status, primary_contact_name, primary_contact_phone'),
          supabase.from('registration_attendees').select('*').order('created_at', { ascending: false }),
          supabase
            .from('attendance_logs')
            .select('*')
            .order('recorded_at', { ascending: false })
            .limit(500),
          supabase.from('badge_templates').select('*').order('is_default', { ascending: false }),
        ]);

        const firstError =
          evRes.error || regRes.error || attRes.error || logRes.error || badgeRes.error;
        if (firstError) {
          notify('error', firstError.message);
        }

        const evList = (evRes.data ?? []) as EventRow[];
        const badgeList = (badgeRes.data ?? []) as BadgeTemplateRow[];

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
        if (!badgeRes.error) setBadgeTemplates(badgeList);

        setActiveTemplateId((prev) => {
          if (prev && badgeList.some((b) => b.id === prev)) return prev;
          return badgeList[0]?.id ?? '';
        });
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Sync event's assigned badge template when switching events
  useEffect(() => {
    if (!selectedEventId) return;
    const ev = events.find((e) => e.id === selectedEventId);
    if (ev?.badge_template_id && badgeTemplates.some((b) => b.id === ev.badge_template_id)) {
      setActiveTemplateId(ev.badge_template_id);
    }
  }, [selectedEventId, events, badgeTemplates]);

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const regMap = useMemo(() => new Map(registrations.map((r) => [r.id, r])), [registrations]);

  const allEnrichedAttendees = useMemo<EnrichedAttendee[]>(() => {
    return attendees.map((att) => {
      const reg = regMap.get(att.registration_id);
      const ev = eventMap.get(att.event_id);
      const effectivePhone = att.phone || reg?.primary_contact_phone || '';
      return {
        ...att,
        phone: effectivePhone || null,
        event_title: ev?.title ?? 'TSL Sustainability Event',
        registration_code: reg?.registration_code ?? '—',
        payment_status: reg?.payment_status ?? 'pending',
        registration_status: reg?.status ?? 'pending',
        phone_digits: normalizeDigits(effectivePhone),
      };
    });
  }, [attendees, regMap, eventMap]);

  const enrichedAttendeeMap = useMemo(
    () => new Map(allEnrichedAttendees.map((a) => [a.id, a])),
    [allEnrichedAttendees]
  );

  const scopedAttendees = useMemo(() => {
    if (!selectedEventId) return allEnrichedAttendees;
    return allEnrichedAttendees.filter((a) => a.event_id === selectedEventId);
  }, [allEnrichedAttendees, selectedEventId]);

  const enrichedLogs = useMemo<EnrichedAttendanceLog[]>(() => {
    const filtered = selectedEventId
      ? attendanceLogs.filter((l) => l.event_id === selectedEventId)
      : attendanceLogs;
    return filtered.map((log) => {
      const att = enrichedAttendeeMap.get(log.attendee_id) ?? null;
      const ev = eventMap.get(log.event_id);
      return {
        ...log,
        attendee_name: att?.full_name ?? 'Delegate',
        attendee_org: att?.organization ?? '',
        attendee_pin: att?.checkin_pin ?? '—',
        attendee_phone: att?.phone ?? '',
        ticket_qr_code: att?.ticket_qr_code ?? '—',
        attendee_checked_in: Boolean(att?.checked_in),
        attendee_row: att,
        event_title: ev?.title ?? att?.event_title ?? 'TSL Sustainability Event',
      };
    });
  }, [attendanceLogs, selectedEventId, enrichedAttendeeMap, eventMap]);

  const distinctSessions = useMemo(() => {
    const set = new Set<string>();
    enrichedLogs.forEach((l) => {
      if (l.session_label) set.add(l.session_label);
    });
    return Array.from(set).sort();
  }, [enrichedLogs]);

  const stats = useMemo(() => {
    const total = scopedAttendees.length;
    const checked = scopedAttendees.filter((a) => a.checked_in).length;
    const printed = scopedAttendees.filter((a) => a.badge_printed).length;
    const remaining = Math.max(0, total - checked);
    const unprinted = Math.max(0, total - printed);
    const checkedPct = total > 0 ? Math.round((checked / total) * 100) : 0;
    return { total, checked, printed, remaining, unprinted, checkedPct };
  }, [scopedAttendees]);

  const activeBadgeTemplate = useMemo(() => {
    return (
      badgeTemplates.find((b) => b.id === activeTemplateId) ??
      badgeTemplates.find((b) => b.is_default) ??
      badgeTemplates[0] ??
      FALLBACK_BADGE_TEMPLATE
    );
  }, [badgeTemplates, activeTemplateId]);

  const activeBadgeConfig = useMemo<BadgeTemplateConfig>(
    () => ({
      ...activeBadgeTemplate,
      role_colors:
        activeBadgeTemplate.role_colors &&
        typeof activeBadgeTemplate.role_colors === 'object' &&
        !Array.isArray(activeBadgeTemplate.role_colors)
          ? (activeBadgeTemplate.role_colors as Record<string, string>)
          : undefined,
    }),
    [activeBadgeTemplate]
  );

  const badgeDims = useMemo(() => resolveBadgeDimensions(activeBadgeConfig), [activeBadgeConfig]);
  const a4Grid = useMemo(
    () => computeA4GridLayout(badgeDims.widthMm, badgeDims.heightMm),
    [badgeDims.widthMm, badgeDims.heightMm]
  );

  useEffect(() => {
    const mode = activeBadgeTemplate.print_mode as BadgePrintMode | undefined;
    if (mode === 'thermal_single' || mode === 'pvc_direct' || mode === 'a4_sheet_cropmarks') {
      setPrintOutputMode(mode);
    } else {
      setPrintOutputMode(badgeDims.preset.recommendedPrintMode);
    }
  }, [activeBadgeTemplate.id, activeBadgeTemplate.print_mode, badgeDims.preset.recommendedPrintMode]);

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

  const previewAttendee = useMemo<EnrichedAttendee | null>(() => {
    if (previewAttendeeId) {
      const found = scopedAttendees.find((a) => a.id === previewAttendeeId);
      if (found) return found;
    }
    return scopedAttendees[0] ?? null;
  }, [previewAttendeeId, scopedAttendees]);

  // Generate QR for Live Lanyard Preview
  useEffect(() => {
    const code = previewAttendee?.ticket_qr_code || 'TSL-TKT-2026-SAMPLE';
    void QRCode.toDataURL(code, { width: 160, margin: 1 })
      .then(setPreviewQrUrl)
      .catch(() => setPreviewQrUrl(''));
  }, [previewAttendee?.ticket_qr_code]);

  // Generate QR for View Pass modal
  useEffect(() => {
    if (!viewPassAttendee) {
      setViewPassQrUrl('');
      return;
    }
    void QRCode.toDataURL(viewPassAttendee.ticket_qr_code, { width: 220, margin: 1 })
      .then(setViewPassQrUrl)
      .catch(() => setViewPassQrUrl(''));
  }, [viewPassAttendee]);

  const stopCamera = useCallback(async () => {
    const current = scannerRef.current;
    scannerRef.current = null;
    if (current) {
      try {
        await current.stop();
      } catch {
        // Ignore already stopped scanner
      }
      try {
        current.clear();
      } catch {
        // Ignore cleanup failure
      }
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if ((!isModuleActive || activeTab !== 'scanner') && cameraActive) {
      void stopCamera();
    }
  }, [isModuleActive, activeTab, cameraActive, stopCamera]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  // Core Single Check-In Mutation (Sequential, Atomic, Immediate Attendance Log Sync)
  const performCheckIn = useCallback(
    async (
      att: EnrichedAttendee,
      method: 'qr_scan' | 'manual',
      opts?: { showBanner?: boolean }
    ) => {
      if (!canCheckIn) {
        notify('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      const showBanner = opts?.showBanner ?? true;
      setGroupCandidates([]);

      if (att.registration_status === 'cancelled') {
        playFeedbackChime('error', soundMuted);
        if (showBanner) {
          setExpressBanner({
            status: 'cancelled',
            title: `REGISTRATION CANCELLED — ${att.full_name}`,
            detail: `${att.organization || att.event_title} · Booking ${att.registration_code} is cancelled and cannot be checked in.`,
            attendee: att,
          });
        }
        notify(
          'error',
          `Cannot check in ${att.full_name}: registration ${att.registration_code} is cancelled.`
        );
        return;
      }

      if (att.checked_in) {
        playFeedbackChime('warning', soundMuted);
        if (showBanner) {
          setExpressBanner({
            status: 'already_checked_in',
            title: `ALREADY CHECKED IN — ${att.full_name}`,
            detail: `${att.organization || att.event_title} · PIN ${att.checkin_pin} · Originally checked in ${formatDate(att.checked_in_at, true)}`,
            attendee: att,
            timestamp: att.checked_in_at ?? undefined,
          });
        }
        notify('info', `${att.full_name} is already checked in.`);
        return;
      }

      const nowIso = new Date().toISOString();

      // Step 1: Update attendee check-in status and verify updated row
      const { data: updRows, error: attErr } = await supabase
        .from('registration_attendees')
        .update({ checked_in: true, checked_in_at: nowIso })
        .eq('id', att.id)
        .select('id');

      if (attErr || !updRows || updRows.length === 0) {
        playFeedbackChime('error', soundMuted);
        notify('error', attErr?.message || 'Check-in failed: unable to update delegate record.');
        return;
      }

      // Step 2: Insert attendance log and return full row; rollback attendee on failure
      const { data: insertedLog, error: logErr } = await supabase
        .from('attendance_logs')
        .insert({
          event_id: att.event_id,
          attendee_id: att.id,
          session_label: effectiveSessionLabel,
          action: 'check_in',
          method,
          scanned_by: actor.id,
          recorded_at: nowIso,
        })
        .select('*')
        .single();

      if (logErr) {
        await supabase
          .from('registration_attendees')
          .update({ checked_in: false, checked_in_at: null })
          .eq('id', att.id);
        playFeedbackChime('error', soundMuted);
        notify('error', logErr.message || 'Check-in failed while recording attendance log.');
        return;
      }

      const updated: EnrichedAttendee = { ...att, checked_in: true, checked_in_at: nowIso };
      setAttendees((prev) =>
        prev.map((row) =>
          row.id === att.id ? { ...row, checked_in: true, checked_in_at: nowIso } : row
        )
      );
      if (insertedLog) {
        setAttendanceLogs((prev) => [insertedLog as AttendanceLogRow, ...prev]);
      }

      await logAudit(actor, {
        action: 'attendance.check_in',
        entityType: 'registration_attendees',
        entityId: att.id,
        summary: `Checked in ${att.full_name} (PIN ${att.checkin_pin}) for ${effectiveSessionLabel} via ${method}`,
        metadata: {
          event_id: att.event_id,
          session_label: effectiveSessionLabel,
          method,
          checkin_pin: att.checkin_pin,
        },
      });

      playFeedbackChime('success', soundMuted);
      if (showBanner) {
        setExpressBanner({
          status: 'checked_in',
          title: `CHECKED IN — ${att.full_name}`,
          detail: `${att.organization || att.event_title} · PIN ${att.checkin_pin} · ${effectiveSessionLabel}`,
          attendee: updated,
          timestamp: nowIso,
        });
      }
      notify('success', `Checked in ${att.full_name} (${effectiveSessionLabel}).`);
      await loadData({ silent: true });
    },
    [actor, canCheckIn, effectiveSessionLabel, loadData, notify, soundMuted]
  );

  // Express Lookup (QR Code, 6-Digit PIN, Registration Code, Phone Number)
  const resolveAndProcessExpressCode = useCallback(
    async (rawInput: string, method: 'qr_scan' | 'manual') => {
      if (!canCheckIn) {
        notify('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      const cleaned = rawInput.trim();
      if (!cleaned) return;
      const upper = cleaned.toUpperCase();
      const digits = normalizeDigits(cleaned);

      setGroupCandidates([]);

      const pool = selectedEventId ? scopedAttendees : allEnrichedAttendees;

      // 1. Exact QR ticket code match (globally unique)
      const byQr =
        pool.find((a) => a.ticket_qr_code.toUpperCase() === upper) ??
        allEnrichedAttendees.find((a) => a.ticket_qr_code.toUpperCase() === upper);
      if (byQr) {
        await performCheckIn(byQr, method);
        return;
      }

      // 2. Exact 6-digit Feature-Phone PIN match (with cross-event collision disambiguation)
      if (/^\d{6}$/.test(digits)) {
        const scopedPinMatches = pool.filter((a) => a.checkin_pin === digits);
        if (scopedPinMatches.length === 1) {
          await performCheckIn(scopedPinMatches[0], method);
          return;
        }
        if (scopedPinMatches.length > 1) {
          setGroupCandidates(scopedPinMatches);
          playFeedbackChime('warning', soundMuted);
          setExpressBanner({
            status: 'disambiguate',
            title: `PIN ${digits} MATCHES ${scopedPinMatches.length} EVENTS`,
            detail:
              'Multiple events share this 6-digit PIN in All Events mode. Select the exact event and delegate below to check in.',
          });
          return;
        }
        if (selectedEventId) {
          const crossEventMatches = allEnrichedAttendees.filter((a) => a.checkin_pin === digits);
          if (crossEventMatches.length > 0) {
            setGroupCandidates(crossEventMatches);
            playFeedbackChime('warning', soundMuted);
            setExpressBanner({
              status: 'disambiguate',
              title: `PIN ${digits} BELONGS TO ANOTHER EVENT`,
              detail:
                'No delegate in the active event desk matched this PIN. Confirm the exact event and delegate below if you intend to check them in.',
            });
            return;
          }
        }
      }

      // 3. Registration code match
      const byReg = pool.filter((a) => a.registration_code.toUpperCase() === upper);
      if (byReg.length === 1) {
        await performCheckIn(byReg[0], method);
        return;
      }
      if (byReg.length > 1) {
        setGroupCandidates(byReg);
        setExpressBanner({
          status: 'disambiguate',
          title: `GROUP BOOKING ${upper} — ${byReg.length} DELEGATES`,
          detail: 'Select the arriving delegate below to check in or print their lanyard tag.',
        });
        return;
      }

      // 4. Phone number match (full or last 4 digits)
      if (digits.length >= 4) {
        const byPhone = pool.filter(
          (a) => a.phone_digits && (a.phone_digits === digits || a.phone_digits.endsWith(digits))
        );
        if (byPhone.length === 1) {
          await performCheckIn(byPhone[0], method);
          return;
        }
        if (byPhone.length > 1) {
          setGroupCandidates(byPhone);
          setExpressBanner({
            status: 'disambiguate',
            title: `${byPhone.length} MATCHING DELEGATES FOUND`,
            detail: `Multiple delegates match "${cleaned}". Select the arriving delegate below.`,
          });
          return;
        }
      }

      playFeedbackChime('error', soundMuted);
      setExpressBanner({
        status: 'invalid',
        title: `INVALID PASS — "${cleaned}"`,
        detail:
          'No delegate matched that QR code, 6-digit PIN, registration code, or phone number. Check the selected event or use the live quick-search list below.',
      });
    },
    [allEnrichedAttendees, canCheckIn, notify, performCheckIn, scopedAttendees, selectedEventId, soundMuted]
  );

  const handleQrDecoded = useCallback(
    async (decodedText: string) => {
      const normalized = decodedText.trim();
      if (!normalized) return;
      const key = normalized.toUpperCase();
      const now = Date.now();
      const prevTs = lastScanMapRef.current.get(key) ?? 0;
      if (now - prevTs < 3500 || inFlightScanRef.current.has(key)) {
        return;
      }
      lastScanMapRef.current.set(key, now);
      inFlightScanRef.current.add(key);
      try {
        await resolveAndProcessExpressCode(normalized, 'qr_scan');
      } finally {
        inFlightScanRef.current.delete(key);
      }
    },
    [resolveAndProcessExpressCode]
  );

  // Store latest QR decode handler in a ref so Html5Qrcode.start() never invokes stale closures
  const handleQrDecodedRef = useRef(handleQrDecoded);
  useEffect(() => {
    handleQrDecodedRef.current = handleQrDecoded;
  }, [handleQrDecoded]);

  const startCamera = async () => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to activate the QR scanner.');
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
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void handleQrDecodedRef.current(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `${err.message}. You can continue checking in delegates via the USB scanner or 6-digit Feature-Phone PIN input.`
          : 'Camera unavailable. Use the USB scanner or 6-digit Feature-Phone PIN desk.'
      );
    }
  };

  const handleExpressSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!expressQuery.trim()) return;
    await resolveAndProcessExpressCode(expressQuery, 'manual');
    setExpressQuery('');
    expressInputRef.current?.focus();
  };

  // Instant quick-pick list in Scanner tab for partial name/phone/PIN typing
  const expressQuickMatches = useMemo(() => {
    const q = expressQuery.trim().toLowerCase();
    const digits = normalizeDigits(expressQuery);
    if (!q && groupCandidates.length === 0) return [];
    if (groupCandidates.length > 0 && !q) return groupCandidates.slice(0, 8);
    return scopedAttendees
      .filter((a) => {
        if (a.full_name.toLowerCase().includes(q)) return true;
        if ((a.organization ?? '').toLowerCase().includes(q)) return true;
        if (a.registration_code.toLowerCase().includes(q)) return true;
        if (a.ticket_qr_code.toLowerCase().includes(q)) return true;
        if (digits.length >= 2 && a.checkin_pin.includes(digits)) return true;
        if (digits.length >= 3 && a.phone_digits.includes(digits)) return true;
        return false;
      })
      .slice(0, 6);
  }, [expressQuery, groupCandidates, scopedAttendees]);

  // Undo Check-In (<ConfirmDialog>) — Sequential, Atomic, Clears Stale Banner
  const handleConfirmUndoCheckIn = async () => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to revert check-ins.');
      return;
    }
    if (!undoTarget) return;
    setUndoing(true);
    try {
      const nowIso = new Date().toISOString();
      const prevCheckedInAt = undoTarget.checked_in_at;

      const { data: updRows, error: updErr } = await supabase
        .from('registration_attendees')
        .update({ checked_in: false, checked_in_at: null })
        .eq('id', undoTarget.id)
        .select('id');
      if (updErr || !updRows || updRows.length === 0) {
        throw new Error(updErr?.message || 'Unable to revert delegate check-in status.');
      }

      const { data: insertedLog, error: logErr } = await supabase
        .from('attendance_logs')
        .insert({
          event_id: undoTarget.event_id,
          attendee_id: undoTarget.id,
          session_label: effectiveSessionLabel,
          action: 'check_out',
          method: 'manual',
          scanned_by: actor.id,
          recorded_at: nowIso,
        })
        .select('*')
        .single();

      if (logErr) {
        // Rollback attendee checked_in state if log insert fails
        await supabase
          .from('registration_attendees')
          .update({ checked_in: true, checked_in_at: prevCheckedInAt })
          .eq('id', undoTarget.id);
        throw new Error(logErr.message || 'Unable to record check-out log.');
      }

      setAttendees((prev) =>
        prev.map((row) =>
          row.id === undoTarget.id ? { ...row, checked_in: false, checked_in_at: null } : row
        )
      );
      if (insertedLog) {
        setAttendanceLogs((prev) => [insertedLog as AttendanceLogRow, ...prev]);
      }

      // Clear stale express banner if it references the reverted delegate
      setExpressBanner((prev) => (prev?.attendee?.id === undoTarget.id ? null : prev));

      await logAudit(actor, {
        action: 'attendance.undo_check_in',
        entityType: 'registration_attendees',
        entityId: undoTarget.id,
        summary: `Reverted check-in for ${undoTarget.full_name} (PIN ${undoTarget.checkin_pin})`,
        metadata: { event_id: undoTarget.event_id, session_label: effectiveSessionLabel },
      });
      notify('success', `Reverted check-in for ${undoTarget.full_name}.`);
      setUndoTarget(null);
      await loadData({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to undo check-in.');
    } finally {
      setUndoing(false);
    }
  };

  // Send Feature-Phone SMS Pass + 6-Digit PIN
  const handleSendSmsPass = async (att: EnrichedAttendee) => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to dispatch SMS passes.');
      return;
    }
    if (!att.phone) {
      notify('error', `${att.full_name} has no phone number on record.`);
      return;
    }
    setSendingSmsId(att.id);
    try {
      const apiRes = await callAdminApi<SmsPassResponse>('/api/notifications', {
        action: 'send_feature_phone_pass_sms',
        attendee_id: att.id,
      });

      if (!apiRes.ok) {
        throw new Error(apiRes.error || 'Unable to send SMS pass.');
      }

      const res = apiRes.data ?? {};

      await logAudit(actor, {
        action: 'attendance.send_feature_phone_sms',
        entityType: 'registration_attendees',
        entityId: att.id,
        summary: `Triggered feature-phone SMS pass (PIN ${res.checkin_pin ?? att.checkin_pin}) for ${att.full_name}`,
        metadata: {
          phone: res.phone ?? att.phone,
          not_configured: Boolean(res.not_configured),
        },
      });

      if (res.not_configured) {
        notify(
          'info',
          `SMS gateway not configured. Pass PIN ${res.checkin_pin ?? att.checkin_pin} is ready inside View Pass to copy and send.`
        );
      } else {
        notify(
          'success',
          `Sent SMS Pass + PIN (${res.checkin_pin ?? att.checkin_pin}) to ${res.phone ?? att.phone}.`
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send SMS pass.');
    } finally {
      setSendingSmsId(null);
    }
  };

  // Bulk Check-In (Sequential, Atomic, Blocks Cancelled Delegates)
  const handleBulkCheckIn = async (rows: EnrichedAttendee[], clearSelection: () => void) => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to perform bulk check-ins.');
      return;
    }
    const cancelledCount = rows.filter((r) => r.registration_status === 'cancelled').length;
    const unchecked = rows.filter((r) => !r.checked_in && r.registration_status !== 'cancelled');
    if (unchecked.length === 0) {
      notify(
        cancelledCount > 0 ? 'error' : 'info',
        cancelledCount > 0
          ? `Blocked: ${cancelledCount} selected delegate(s) have cancelled registrations.`
          : 'All selected delegates are already checked in.'
      );
      clearSelection();
      return;
    }
    const nowIso = new Date().toISOString();
    const ids = unchecked.map((r) => r.id);

    const { data: updRows, error: updErr } = await supabase
      .from('registration_attendees')
      .update({ checked_in: true, checked_in_at: nowIso })
      .in('id', ids)
      .select('id');

    if (updErr || !updRows || updRows.length === 0) {
      notify('error', updErr?.message || 'Bulk check-in failed.');
      return;
    }

    const { data: insertedLogs, error: logErr } = await supabase
      .from('attendance_logs')
      .insert(
        unchecked.map((att) => ({
          event_id: att.event_id,
          attendee_id: att.id,
          session_label: effectiveSessionLabel,
          action: 'check_in' as const,
          method: 'manual' as const,
          scanned_by: actor.id,
          recorded_at: nowIso,
        }))
      )
      .select('*');

    if (logErr) {
      await supabase
        .from('registration_attendees')
        .update({ checked_in: false, checked_in_at: null })
        .in('id', ids);
      notify('error', logErr.message || 'Bulk check-in failed while recording attendance logs.');
      return;
    }

    const idSet = new Set(ids);
    setAttendees((prev) =>
      prev.map((row) => (idSet.has(row.id) ? { ...row, checked_in: true, checked_in_at: nowIso } : row))
    );
    if (insertedLogs && insertedLogs.length > 0) {
      setAttendanceLogs((prev) => [...(insertedLogs as AttendanceLogRow[]), ...prev]);
    }

    await logAudit(actor, {
      action: 'attendance.bulk_check_in',
      entityType: 'registration_attendees',
      summary: `Bulk checked in ${unchecked.length} delegates for ${effectiveSessionLabel}`,
      metadata: { count: unchecked.length, skipped_cancelled: cancelledCount, session_label: effectiveSessionLabel, ids },
    });
    playFeedbackChime('success', soundMuted);
    notify(
      'success',
      `Checked in ${unchecked.length} delegate${unchecked.length === 1 ? '' : 's'}${
        cancelledCount > 0 ? ` (${cancelledCount} cancelled skipped)` : ''
      }.`
    );
    clearSelection();
    await loadData({ silent: true });
  };

  // Bulk Mark Badges Printed
  const handleMarkBadgesPrinted = async (rows: EnrichedAttendee[], clearSelection?: () => void) => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to update badge print status.');
      return;
    }
    const unprinted = rows.filter((r) => !r.badge_printed);
    if (unprinted.length === 0) {
      notify('info', 'All targeted delegates are already marked as printed.');
      clearSelection?.();
      return;
    }
    setMarkingPrinted(true);
    try {
      const nowIso = new Date().toISOString();
      const ids = unprinted.map((r) => r.id);
      const { error } = await supabase
        .from('registration_attendees')
        .update({ badge_printed: true, badge_printed_at: nowIso })
        .in('id', ids);
      if (error) throw error;

      await logAudit(actor, {
        action: 'attendance.bulk_mark_printed',
        entityType: 'registration_attendees',
        summary: `Marked ${unprinted.length} physical lanyard badges as printed`,
        metadata: { count: unprinted.length, ids },
      });
      notify('success', `Marked ${unprinted.length} badge${unprinted.length === 1 ? '' : 's'} as printed.`);
      clearSelection?.();
      await loadData({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to mark badges printed.');
    } finally {
      setMarkingPrinted(false);
      setMarkAllPrintedConfirmOpen(false);
    }
  };

  // Prepare Physical Tag Sheet Preview & Print
  const openBatchPrintTags = async (rows: EnrichedAttendee[]) => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to print delegate tags.');
      return;
    }
    if (rows.length === 0) {
      notify('info', 'No delegates available to print.');
      return;
    }
    const entries = await Promise.all(
      rows.map(async (att) => {
        try {
          const url = await QRCode.toDataURL(att.ticket_qr_code, { width: 220, margin: 1 });
          return [att.ticket_qr_code, url] as const;
        } catch {
          return [att.ticket_qr_code, ''] as const;
        }
      })
    );
    setPrintQrMap(Object.fromEntries(entries));
    setPrintAttendees(rows);
    setPrintModalOpen(true);
  };

  const handlePrintNow = async () => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to print delegate tags.');
      return;
    }
    if (printAttendees.length === 0) return;
    triggerBadgePrint('tsl-attendance-badge-print-sheet', activeBadgeConfig, printOutputMode);
    const nowIso = new Date().toISOString();
    const ids = printAttendees.map((a) => a.id);
    const { error: printErr } = await supabase
      .from('registration_attendees')
      .update({
        badge_printed: true,
        badge_printed_at: nowIso,
        badge_print_requested: false,
      })
      .in('id', ids);
    if (printErr) {
      notify(
        'error',
        `Print dialog opened, but failed to mark ${ids.length} tag(s) as printed: ${printErr.message}`
      );
      return;
    }
    await logAudit(actor, {
      action: 'attendance.print_tags',
      entityType: 'registration_attendees',
      summary: `Printed ${printAttendees.length} physical lanyard tag(s) (${activeBadgeTemplate.name} · ${printOutputMode})`,
      metadata: {
        count: printAttendees.length,
        template_id: activeBadgeTemplate.id,
        print_mode: printOutputMode,
      },
    });
    await loadData({ silent: true });
  };

  const copySnippet = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPassKey(key);
      notify('success', `Copied ${label}.`);
      setTimeout(() => setCopiedPassKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      notify('error', 'Clipboard access unavailable.');
    }
  };

  // --- Tab 1 Columns: Event Passes & Feature-Phone Desk ---
  const passColumns: TableColumn<EnrichedAttendee>[] = [
    {
      key: 'full_name',
      label: 'Delegate & Phone',
      sortable: true,
      isRowHeader: true,
      exportValue: (a) =>
        `${a.full_name} | ${a.organization || ''} | ${a.phone || ''} | ${a.email || ''}`,
      render: (a) => (
        <div className="max-w-[215px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={a.full_name}>
            {a.full_name}
          </p>
          <p className="text-xs text-slate-600 truncate" title={a.organization || a.email || ''}>
            {a.organization || a.job_title || a.email || 'Individual Delegate'}
          </p>
          {a.phone && (
            <p className="text-[11px] font-mono text-slate-600 tabular-nums mt-0.5 truncate" translate="no">
              {a.phone}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'checkin_pin',
      label: 'PIN & Pass Code',
      sortable: true,
      className: 'px-3',
      exportValue: (a) => `PIN ${a.checkin_pin} | ${a.registration_code} | ${a.ticket_qr_code}`,
      render: (a) => (
        <div className="max-w-[155px] min-w-0">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFFDFC] border border-[#0C6460]/30 font-mono text-xs font-bold text-[#024526] tracking-wider tabular-nums"
            translate="no"
          >
            <KeyRound className="w-3 h-3 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
            {a.checkin_pin}
          </span>
          <p className="text-[11px] font-mono text-slate-600 truncate mt-1" title={a.ticket_qr_code} translate="no">
            {a.registration_code}
          </p>
        </div>
      ),
    },
    {
      key: 'event_title',
      label: 'Event',
      sortable: true,
      className: 'px-3',
      render: (a) => (
        <span className="text-xs font-medium text-slate-800 block max-w-[150px] truncate" title={a.event_title}>
          {a.event_title}
        </span>
      ),
    },
    {
      key: 'checked_in',
      label: 'Check-In & Tag',
      sortable: true,
      className: 'px-3',
      sortValue: (a) => (a.checked_in ? 1 : 0),
      exportValue: (a) =>
        `${a.checked_in ? 'Checked In' : 'Pending'} | ${a.badge_printed ? 'Printed' : 'Unprinted'} | ${formatStatusLabel(a.payment_status)}`,
      render: (a) => (
        <div className="flex flex-wrap items-center gap-1 max-w-[190px]">
          {a.registration_status === 'cancelled' ? (
            <AdminStatusPill label="Cancelled" tone="rose" />
          ) : (
            <AdminStatusPill
              label={a.checked_in ? 'Checked In' : 'Awaiting'}
              tone={a.checked_in ? 'emerald' : 'amber'}
              dot={a.checked_in}
            />
          )}
          <AdminStatusPill
            label={a.badge_printed ? 'Tag Printed' : 'Unprinted'}
            tone={a.badge_printed ? 'sky' : 'slate'}
          />
          <AdminStatusPill
            label={formatStatusLabel(a.payment_status)}
            tone={PAYMENT_TONES[a.payment_status]}
          />
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (a) => {
        const isCancelled = a.registration_status === 'cancelled';
        return (
          <div className="inline-flex items-center justify-end gap-1">
            {canCheckIn &&
              (isCancelled ? (
                <span className="inline-flex items-center min-h-[44px] px-2.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                  Cancelled
                </span>
              ) : a.checked_in ? (
                <button
                  type="button"
                  onClick={() => setUndoTarget(a)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Undo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void performCheckIn(a, 'manual', { showBanner: false })}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Check In
                </button>
              ))}
            {canCheckIn && !isCancelled && (
              <button
                type="button"
                disabled={sendingSmsId === a.id || !a.phone}
                onClick={() => void handleSendSmsPass(a)}
                aria-label={`Send SMS Pass and PIN to ${a.full_name}`}
                title={a.phone ? `Send SMS Pass + PIN to ${a.phone}` : 'No phone number available'}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 disabled:opacity-45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <MessageSquare className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewPassAttendee(a)}
              aria-label={`View event pass and PIN for ${a.full_name}`}
              title="View Pass, PIN & Print Tag"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <QrCode className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
  ];

  const passBulkActions: BulkAction<EnrichedAttendee>[] = [
    {
      label: 'Bulk Check-In',
      variant: 'primary',
      icon: <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => void handleBulkCheckIn(rows, clear),
    },
    {
      label: 'Mark Tags Printed',
      variant: 'default',
      icon: <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => void handleMarkBadgesPrinted(rows, clear),
    },
    {
      label: 'Batch Print Physical Tags',
      variant: 'default',
      icon: <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows) => void openBatchPrintTags(rows),
    },
  ];

  // --- Tab 4 Columns: Session Attendance Register ---
  const logColumns: TableColumn<EnrichedAttendanceLog>[] = [
    {
      key: 'attendee_name',
      label: 'Delegate & PIN',
      sortable: true,
      isRowHeader: true,
      exportValue: (l) => `${l.attendee_name} | PIN ${l.attendee_pin} | ${l.attendee_org}`,
      render: (l) => (
        <div className="max-w-[215px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={l.attendee_name}>
            {l.attendee_name}
          </p>
          <p className="text-xs text-slate-600 truncate">
            <span className="font-mono font-semibold text-[#024526]" translate="no">
              PIN {l.attendee_pin}
            </span>
            {l.attendee_org ? ` · ${l.attendee_org}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'session_label',
      label: 'Event & Session',
      sortable: true,
      className: 'px-3',
      exportValue: (l) => `${l.event_title} | ${l.session_label}`,
      render: (l) => (
        <div className="max-w-[190px] min-w-0">
          <p className="text-xs font-semibold text-slate-800 truncate" title={l.session_label}>
            {l.session_label}
          </p>
          <p className="text-[11px] text-slate-600 truncate" title={l.event_title}>
            {l.event_title}
          </p>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'Action & Method',
      sortable: true,
      className: 'px-3',
      exportValue: (l) => `${l.action} | ${l.method}`,
      render: (l) => (
        <div className="flex flex-wrap items-center gap-1">
          <AdminStatusPill
            label={l.action === 'check_in' ? 'Check-In' : 'Check-Out'}
            tone={l.action === 'check_in' ? 'emerald' : 'amber'}
          />
          <AdminStatusPill
            label={
              l.method === 'self_qr_walkin'
                ? 'Venue QR Walk-In'
                : l.method === 'self_qr'
                  ? 'Venue Entrance QR'
                  : l.method === 'qr_scan'
                    ? 'QR Scan'
                    : 'Manual / PIN'
            }
            tone={
              l.method === 'self_qr' || l.method === 'self_qr_walkin'
                ? 'sky'
                : l.method === 'qr_scan'
                  ? 'teal'
                  : 'slate'
            }
          />
        </div>
      ),
    },
    {
      key: 'recorded_at',
      label: 'Recorded',
      sortable: true,
      className: 'px-3',
      render: (l) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(l.recorded_at, true)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (l) =>
        canCheckIn && l.attendee_row && l.attendee_checked_in && l.action === 'check_in' ? (
          <button
            type="button"
            onClick={() => setUndoTarget(l.attendee_row)}
            className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Undo
          </button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  const [venueQrOpen, setVenueQrOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);

  useEffect(() => {
    const unsub = subscribeToTableChanges(
      'tsl-attendance-mgr-live',
      ['attendance_logs', 'registration_attendees'],
      () => {
        void loadData({ silent: true });
      }
    );
    return unsub;
  }, [loadData]);

  const queuedForBadgePrint = useMemo(
    () =>
      scopedAttendees
        .filter((a) => a.checked_in && !a.badge_printed && a.registration_status !== 'cancelled')
        .sort((a, b) => {
          if (a.badge_print_requested !== b.badge_print_requested) {
            return a.badge_print_requested ? -1 : 1;
          }
          return (
            new Date(b.badge_print_requested_at || b.checked_in_at || b.created_at).getTime() -
            new Date(a.badge_print_requested_at || a.checked_in_at || a.created_at).getTime()
          );
        }),
    [scopedAttendees]
  );

  const selectedEventObj = selectedEventId ? eventMap.get(selectedEventId) : null;
  const kioskHref = selectedEventId ? `/admin/kiosk/${selectedEventId}` : '/admin/kiosk';
  const unprintedAttendees = useMemo(
    () => scopedAttendees.filter((a) => !a.badge_printed),
    [scopedAttendees]
  );
  const checkedInAttendees = useMemo(
    () => scopedAttendees.filter((a) => a.checked_in),
    [scopedAttendees]
  );

  const viewPassSmsText = useMemo(() => {
    if (!viewPassAttendee) return '';
    const ev = eventMap.get(viewPassAttendee.event_id);
    const dateStr = ev?.start_date ? formatDate(ev.start_date) : 'Scheduled Event';
    const venueStr = ev?.location_name || 'TSL Sustainability Venue';
    return `TSL Event Pass: ${viewPassAttendee.event_title} (${dateStr}, ${venueStr}). Reg: ${viewPassAttendee.registration_code} | Check-In PIN: ${viewPassAttendee.checkin_pin}. Present this PIN or your name at the front desk.`;
  }, [viewPassAttendee, eventMap]);

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <AdminPageHeader
          eyebrow="Events & Front-Desk Operations"
          title="Event Passes & Attendance"
          description="Check in delegates by QR scan, 6-digit feature-phone PIN, or phone number, dispatch SMS passes, print physical lanyard tags, and export session attendance registers."
          badge={
            !canCheckIn ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined
          }
          breadcrumbs={[
            { label: 'Overview', to: '/admin' },
            { label: 'Events', to: '/admin/events' },
            { label: 'Event Passes & Attendance' },
          ]}
          actions={
            <>
              <button
                type="button"
                onClick={() => setVenueQrOpen(true)}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-[#024526] bg-amber-100 border border-amber-300 hover:bg-amber-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <QrCode className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Venue Entrance QR
              </button>
              {canCheckIn && (
                <button
                  type="button"
                  onClick={() => setWalkInOpen(true)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Feature-Phone / Walk-In
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <RefreshCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Refresh
              </button>
              {canCheckIn && (
                <Link
                  to={kioskHref}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#024526] hover:bg-[#0C6460] rounded-lg shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Maximize2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Launch Full-Screen Kiosk
                </Link>
              )}
            </>
          }
        />

        {/* LIVE INCOMING VENUE QR BADGE PRINT QUEUE */}
        {queuedForBadgePrint.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-amber-200/80 text-amber-950">
                  <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-amber-950">
                    {queuedForBadgePrint.length} Checked-In Participant
                    {queuedForBadgePrint.length === 1 ? '' : 's'} Awaiting Physical Name Badge Print
                  </p>
                  <p className="text-xs text-amber-900">
                    Updates live when participants scan the Venue Entrance QR on their phone or check in at the desk.
                  </p>
                </div>
              </div>
              {canCheckIn && (
                <button
                  type="button"
                  onClick={() => void openBatchPrintTags(queuedForBadgePrint)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors"
                >
                  <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Print All Queued Tags ({queuedForBadgePrint.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {queuedForBadgePrint.slice(0, 8).map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-xs"
                >
                  <span className="font-semibold text-slate-900">{att.full_name}</span>
                  <span className="text-slate-500 font-mono">PIN {att.checkin_pin}</span>
                  {canCheckIn && (
                    <button
                      type="button"
                      onClick={() => void openBatchPrintTags([att])}
                      className="text-[#0C6460] font-bold hover:underline"
                    >
                      Print
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Event & Session Context Bar */}
        <AdminSectionCard padding="sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor={`${fid}-event`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Active Event Desk
              </label>
              <select
                id={`${fid}-event`}
                value={selectedEventId}
                onChange={(e) => {
                  const val = e.target.value;
                  hasInitializedEventRef.current = true;
                  setSelectedEventId(val);
                  setSearchParams((prev) => {
                    const next = new URLSearchParams(prev);
                    if (val) next.set('event', val);
                    else next.delete('event');
                    return next;
                  });
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">All Events ({events.length})</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({formatDate(ev.start_date)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor={`${fid}-session`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Active Session Label
              </label>
              <select
                id={`${fid}-session`}
                value={sessionPreset}
                onChange={(e) =>
                  setSessionPreset(e.target.value as (typeof SESSION_PRESETS)[number])
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {SESSION_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset === 'Custom' ? 'Custom Session Label…' : preset}
                  </option>
                ))}
              </select>
            </div>

            {sessionPreset === 'Custom' ? (
              <div className="md:col-span-3">
                <label
                  htmlFor={`${fid}-custom-session`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Custom Session Name
                </label>
                <input
                  id={`${fid}-custom-session`}
                  type="text"
                  value={customSessionLabel}
                  onChange={(e) => setCustomSessionLabel(e.target.value)}
                  placeholder="e.g. Executive Roundtable"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            ) : (
              <div className="md:col-span-3 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setSoundMuted((m) => !m)}
                  aria-pressed={!soundMuted}
                  className="inline-flex items-center justify-center gap-2 w-full md:w-auto min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {soundMuted ? (
                    <VolumeX className="w-4 h-4 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {soundMuted ? 'Audio Chime Muted' : 'Audio Chime On'}
                </button>
              </div>
            )}
          </div>
        </AdminSectionCard>

        {/* Live Attendance KPIs */}
        <AdminKpiGrid columns={4}>
          <AdminKpiCard
            label="Registered Delegates"
            value={formatNumber(stats.total)}
            hint={selectedEventObj ? selectedEventObj.title : 'Across all cohorts'}
            icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="teal"
          />
          <AdminKpiCard
            label="Checked In"
            value={`${formatNumber(stats.checked)} (${stats.checkedPct}%)`}
            hint={`Active session: ${effectiveSessionLabel}`}
            icon={<UserCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="emerald"
          />
          <AdminKpiCard
            label="Badges Printed"
            value={formatNumber(stats.printed)}
            hint={`${formatNumber(stats.unprinted)} unprinted tag${stats.unprinted === 1 ? '' : 's'}`}
            icon={<IdCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="sky"
          />
          <AdminKpiCard
            label="Remaining Arrivals"
            value={formatNumber(stats.remaining)}
            hint="Awaiting check-in at desk"
            icon={<ClipboardList className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="amber"
          />
        </AdminKpiGrid>

        {/* Accessible Roving-Keyboard Tablist */}
        <div
          role="tablist"
          aria-label="Attendance and Event Pass Sections"
          className="tsl-tablist gap-2 border-b border-slate-200"
        >
          {[
            {
              id: 'passes' as const,
              label: `Event Passes & PIN Desk (${stats.total})`,
              icon: KeyRound,
            },
            {
              id: 'scanner' as const,
              label: 'QR Scanner & Express Check-In',
              icon: ScanLine,
            },
            {
              id: 'tags' as const,
              label: `Physical Name Tags (${stats.printed}/${stats.total})`,
              icon: Printer,
            },
            {
              id: 'register' as const,
              label: `Session Attendance Register (${enrichedLogs.length})`,
              icon: ClipboardList,
            },
          ].map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`${fid}-tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  selected
                    ? 'text-[#0C6460] bg-[#EFFDFC]/60'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: EVENT PASSES & FEATURE-PHONE DESK */}
        {activeTab === 'passes' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-passes`}>
            <AdminDataTable
              caption="Delegate Event Passes and 6-Digit Feature-Phone PIN Directory"
              data={scopedAttendees}
              columns={passColumns}
              getRowId={(a) => a.id}
              loading={loading}
              searchPlaceholder="Search name, 6-digit PIN, phone (+233… or last 4), org, reg code, or QR…"
              searchAccessor={(a) =>
                `${a.full_name} ${a.checkin_pin} ${a.phone ?? ''} ${a.phone_digits} ${a.email ?? ''} ${a.organization ?? ''} ${a.job_title ?? ''} ${a.registration_code} ${a.ticket_qr_code} ${a.event_title}`
              }
              filters={[
                {
                  key: 'checkin',
                  label: 'Check-In Status',
                  options: [
                    { value: 'checked_in', label: 'Checked In' },
                    { value: 'awaiting', label: 'Not Checked In' },
                  ],
                  predicate: (a, v) => (v === 'checked_in' ? a.checked_in : !a.checked_in),
                },
                {
                  key: 'printed',
                  label: 'Badge Printed',
                  options: [
                    { value: 'printed', label: 'Printed' },
                    { value: 'unprinted', label: 'Not Printed' },
                  ],
                  predicate: (a, v) => (v === 'printed' ? a.badge_printed : !a.badge_printed),
                },
                {
                  key: 'payment',
                  label: 'Payment Status',
                  options: [
                    { value: 'paid', label: 'Paid' },
                    { value: 'waived', label: 'Waived' },
                    { value: 'pending', label: 'Pending' },
                    { value: 'partially_paid', label: 'Partially Paid' },
                    { value: 'refunded', label: 'Refunded' },
                    { value: 'failed', label: 'Failed' },
                  ],
                  predicate: (a, v) => a.payment_status === v,
                },
              ]}
              enableSelection={canCheckIn}
              csvFilename="tsl-event-attendance-passes.csv"
              bulkActions={canCheckIn ? passBulkActions : undefined}
              emptyTitle="No delegate passes found"
              emptyDescription="No registered attendees match your selected event or filters."
            />
          </div>
        )}

        {/* TAB 2: QR SCANNER & EXPRESS CHECK-IN */}
        {activeTab === 'scanner' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-scanner`} className="space-y-5">
            {!canCheckIn && (
              <div
                role="status"
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700"
              >
                You have read-only access to the attendance desk. Live QR scanning and delegate check-in require the <code className="font-mono">events.checkin</code> permission.
              </div>
            )}
            {expressBanner && (
              <div
                role="status"
                aria-live="polite"
                className={`rounded-xl border-2 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 ${
                  expressBanner.status === 'checked_in'
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                    : expressBanner.status === 'already_checked_in' ||
                        expressBanner.status === 'disambiguate'
                      ? 'bg-amber-50 border-amber-500 text-amber-950'
                      : 'bg-rose-50 border-rose-600 text-rose-950'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {expressBanner.status === 'checked_in' ? (
                    <CheckCircle2
                      className="w-7 h-7 text-emerald-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : expressBanner.status === 'already_checked_in' ||
                    expressBanner.status === 'disambiguate' ? (
                    <KeyRound
                      className="w-7 h-7 text-amber-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      className="w-7 h-7 text-rose-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-base font-bold tracking-tight">{expressBanner.title}</p>
                    <p className="text-sm opacity-90 mt-0.5">{expressBanner.detail}</p>
                  </div>
                </div>
                {expressBanner.attendee &&
                  expressBanner.status !== 'cancelled' &&
                  canCheckIn && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void openBatchPrintTags([expressBanner.attendee!])}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#0C6460] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Print Physical Tag
                      </button>
                      {expressBanner.status === 'already_checked_in' && (
                        <button
                          type="button"
                          onClick={() => setUndoTarget(expressBanner.attendee!)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-400 rounded-lg hover:bg-amber-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Undo Check-In
                        </button>
                      )}
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Camera QR Scanner */}
              <AdminSectionCard
                className="lg:col-span-5"
                title="Live Camera QR Scanner"
                description="Scan delegate confirmation emails, mobile passes, or printed lanyard QR codes."
                actions={
                  canCheckIn ? (
                    <button
                      type="button"
                      onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
                      className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        cameraActive
                          ? 'text-rose-800 bg-rose-50 border border-rose-300 hover:bg-rose-100'
                          : 'text-white bg-[#0C6460] hover:bg-[#094F4C]'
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
                  ) : undefined
                }
              >
                <div className="space-y-3">
                  <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-800 min-h-[260px] flex items-center justify-center relative">
                    <div id={scannerElementId} className="w-full" />
                    {!cameraActive && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                        <QrCode
                          className="w-10 h-10 text-emerald-400 mb-2"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <p className="text-sm font-semibold text-white">Camera Ready on Standby</p>
                        <p className="text-xs text-slate-300 mt-1 max-w-xs">
                          Click &ldquo;Start Camera&rdquo; to activate live QR scanning, or use a USB barcode scanner in the express desk.
                        </p>
                      </div>
                    )}
                  </div>
                  {cameraError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
                    >
                      {cameraError}
                    </div>
                  )}
                </div>
              </AdminSectionCard>

              {/* USB Handheld & Feature-Phone PIN Express Desk */}
              <AdminSectionCard
                className="lg:col-span-7"
                title="USB Handheld Scanner & Feature-Phone PIN Express Desk"
                description="Focus this field for USB barcode scanners, or type a delegate's 6-digit PIN, phone number, or registration code and press Enter."
              >
                <form onSubmit={handleExpressSubmit} className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <label htmlFor={`${fid}-express`} className="sr-only">
                        Scan QR code or enter 6-digit PIN, phone number, or registration code
                      </label>
                      <input
                        ref={expressInputRef}
                        id={`${fid}-express`}
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        disabled={!canCheckIn}
                        value={expressQuery}
                        onChange={(e) => setExpressQuery(e.target.value)}
                        placeholder={
                          canCheckIn
                            ? 'Scan QR, enter 6-digit PIN (e.g. 482910), +233 phone, or reg code…'
                            : 'Check-in permission required…'
                        }
                        className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!canCheckIn}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Check In
                    </button>
                  </div>

                  {/* Instant Delegate Match Cards (including Cross-Event PIN Disambiguation) */}
                  {expressQuickMatches.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Matching Delegates ({expressQuickMatches.length})
                      </p>
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                        {expressQuickMatches.map((att) => {
                          const isCancelled = att.registration_status === 'cancelled';
                          return (
                            <div
                              key={att.id}
                              className="p-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold text-slate-900">{att.full_name}</p>
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded bg-[#EFFDFC] border border-[#0C6460]/25 font-mono text-xs font-bold text-[#024526] tabular-nums"
                                    translate="no"
                                  >
                                    PIN {att.checkin_pin}
                                  </span>
                                  {isCancelled ? (
                                    <AdminStatusPill label="Cancelled" tone="rose" />
                                  ) : (
                                    <AdminStatusPill
                                      label={att.checked_in ? 'Checked In' : 'Awaiting'}
                                      tone={att.checked_in ? 'emerald' : 'amber'}
                                    />
                                  )}
                                </div>
                                <p className="text-xs font-semibold text-[#0C6460] mt-0.5 truncate">
                                  {att.event_title}
                                </p>
                                <p className="text-xs text-slate-600 mt-0.5">
                                  {att.organization || 'Individual'} · {att.phone || 'No phone'} ·{' '}
                                  <span className="font-mono" translate="no">
                                    {att.registration_code}
                                  </span>
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isCancelled ? (
                                  <span className="inline-flex items-center min-h-[44px] px-3 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                                    Check-In Blocked
                                  </span>
                                ) : canCheckIn ? (
                                  <>
                                    {!att.checked_in && (
                                      <button
                                        type="button"
                                        onClick={() => void performCheckIn(att, 'manual')}
                                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                      >
                                        <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                        Check In
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void openBatchPrintTags([att])}
                                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                    >
                                      <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                      Print Tag
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                      <p className="font-semibold text-slate-800">
                        Feature-Phone &amp; Rapid Desk Workflows
                      </p>
                      <p>
                        Delegates without smartphones can quote their <strong>6-digit SMS PIN</strong>, the last 4 digits of their phone number, or their surname to be checked in within seconds.
                      </p>
                    </div>
                  )}
                </form>
              </AdminSectionCard>
            </div>
          </div>
        )}

        {/* TAB 3: PHYSICAL NAME TAGS & LANYARD PRINTING */}
        {activeTab === 'tags' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-tags`} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <AdminSectionCard
              className="lg:col-span-5"
              title="Lanyard Template & Batch Printing"
              description="Print physical lanyard cards with scannable QR codes and 6-digit feature-phone PINs."
            >
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor={`${fid}-tpl`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Active Badge Template
                  </label>
                  <select
                    id={`${fid}-tpl`}
                    value={activeBadgeTemplate.id}
                    onChange={(e) => setActiveTemplateId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {badgeTemplates.length > 0 ? (
                      badgeTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.orientation === 'landscape' ? 'Landscape' : 'Portrait'})
                          {tpl.is_default ? ' — Default' : ''}
                        </option>
                      ))
                    ) : (
                      <option value={FALLBACK_BADGE_TEMPLATE.id}>
                        {FALLBACK_BADGE_TEMPLATE.name}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-prev-att`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Preview Delegate Card
                  </label>
                  <select
                    id={`${fid}-prev-att`}
                    value={previewAttendee?.id ?? ''}
                    onChange={(e) => setPreviewAttendeeId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {scopedAttendees.length === 0 ? (
                      <option value="">Sample Delegate Preview</option>
                    ) : (
                      scopedAttendees.map((att) => (
                        <option key={att.id} value={att.id}>
                          {att.full_name} — PIN {att.checkin_pin}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`${fid}-print-mode`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Print Output Engine
                    </label>
                    <select
                      id={`${fid}-print-mode`}
                      value={printOutputMode}
                      onChange={(e) => setPrintOutputMode(e.target.value as BadgePrintMode)}
                      className="w-full min-h-[44px] px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <option value="thermal_single">Single Thermal Roll / Label</option>
                      <option value="pvc_direct">Direct-to-Card PVC (CR80)</option>
                      <option value="a4_sheet_cropmarks">
                        Multi-Up A4 Cut-Sheet ({a4Grid.perPage}/page)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor={`${fid}-role-band`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Role Band Preview
                    </label>
                    <select
                      id={`${fid}-role-band`}
                      value={previewRole}
                      onChange={(e) => setPreviewRole(e.target.value as BadgeRoleKey)}
                      className="w-full min-h-[44px] px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {(Object.keys(DEFAULT_ROLE_COLORS) as BadgeRoleKey[]).map((roleKey) => (
                        <option key={roleKey} value={roleKey}>
                          {DEFAULT_ROLE_COLORS[roleKey].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2.5">
                  {!canCheckIn ? (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      Printing physical tags and marking badges printed requires the <code className="font-mono">events.checkin</code> permission.
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={unprintedAttendees.length === 0}
                        onClick={() => void openBatchPrintTags(unprintedAttendees)}
                        className="w-full inline-flex items-center justify-between gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Print All Unprinted Tags
                        </span>
                        <span className="font-mono text-xs bg-white/15 px-2 py-0.5 rounded tabular-nums">
                          {formatNumber(unprintedAttendees.length)}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={checkedInAttendees.length === 0}
                        onClick={() => void openBatchPrintTags(checkedInAttendees)}
                        className="w-full inline-flex items-center justify-between gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Print All Checked-In Tags
                        </span>
                        <span className="font-mono text-xs bg-white px-2 py-0.5 rounded border border-[#0C6460]/20 tabular-nums">
                          {formatNumber(checkedInAttendees.length)}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={scopedAttendees.length === 0}
                        onClick={() => void openBatchPrintTags(scopedAttendees)}
                        className="w-full inline-flex items-center justify-between gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <IdCard className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Print All Event Tags
                        </span>
                        <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded tabular-nums">
                          {formatNumber(scopedAttendees.length)}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={unprintedAttendees.length === 0 || markingPrinted}
                        onClick={() => setMarkAllPrintedConfirmOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Batch Mark Unprinted Tags as Printed ({formatNumber(unprintedAttendees.length)})
                      </button>
                    </>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span>Need to adjust badge colors, dimensions, or logos?</span>
                  <Link
                    to="/admin/events?tab=checkin"
                    className="font-semibold text-[#0C6460] hover:underline whitespace-nowrap"
                  >
                    Edit Templates
                  </Link>
                </div>
              </div>
            </AdminSectionCard>

            <AdminSectionCard
              className="lg:col-span-7"
              title="International Physical Badge Preview"
              description={`${activeBadgeTemplate.name} · ${badgeDims.widthMm} × ${badgeDims.heightMm} mm (${badgeDims.preset.shortLabel})`}
            >
              <div className="rounded-xl bg-slate-100 border border-slate-200 p-6 flex flex-col items-center justify-center min-h-[380px] gap-4">
                <BadgePrintCard
                  template={activeBadgeConfig}
                  attendee={{
                    id: previewAttendee?.id,
                    full_name: previewAttendee?.full_name || 'Abena Osei-Mensah',
                    organization:
                      previewAttendee?.organization || 'Ghana Sustainability & Assurance Forum',
                    job_title: previewAttendee?.job_title || 'Head of ESG Reporting',
                    role: previewRole,
                    ticket_qr_code: previewAttendee?.ticket_qr_code || 'TSL-TKT-2026-SAMPLE',
                    checkin_pin: previewAttendee?.checkin_pin || '482910',
                  }}
                  eventTitle={
                    previewAttendee?.event_title ||
                    selectedEventObj?.title ||
                    'IFRS S1 & S2 Executive Workshop'
                  }
                  eventDates={
                    selectedEventObj?.start_date ? formatDate(selectedEventObj.start_date) : undefined
                  }
                  eventLocation={selectedEventObj?.location_name ?? undefined}
                  orgName={settings.org_name || 'TSL Academy'}
                  orgLogoUrl={settings.logo_url}
                  sponsors={activeSponsors}
                  qrDataUrl={previewQrUrl}
                  previewWidthPx={badgeDims.orientation === 'landscape' ? 360 : 280}
                />
                <p className="text-xs text-slate-600 text-center max-w-md">
                  {
                    BADGE_PRESET_STANDARDS[badgeDims.preset.id].description
                  }{' '}
                  Output: <strong className="text-slate-800">{printOutputMode === 'a4_sheet_cropmarks' ? `A4 ${a4Grid.pageOrientation} (${a4Grid.perPage}-up with crop marks)` : printOutputMode === 'pvc_direct' ? 'Direct-to-PVC CR80 Card' : 'Single Thermal Roll / Sticker'}</strong>.
                </p>
              </div>
            </AdminSectionCard>
          </div>
        )}

        {/* TAB 4: SESSION ATTENDANCE REGISTER */}
        {activeTab === 'register' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-register`}>
            {enrichedLogs.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<ClipboardList className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />}
                title="No attendance entries recorded yet"
                description="Check in delegates from the Event Passes desk, QR Scanner, or Full-Screen Kiosk to populate the session register."
              />
            ) : (
              <AdminDataTable
                caption="Session Attendance Register"
                data={enrichedLogs}
                columns={logColumns}
                getRowId={(l) => l.id}
                loading={loading}
                searchPlaceholder="Search delegate name, 6-digit PIN, organization, session, or event…"
                searchAccessor={(l) =>
                  `${l.attendee_name} ${l.attendee_pin} ${l.attendee_org} ${l.attendee_phone} ${l.session_label} ${l.event_title} ${l.ticket_qr_code}`
                }
                filters={[
                  {
                    key: 'session',
                    label: 'Session',
                    options: distinctSessions.map((s) => ({ value: s, label: s })),
                    predicate: (l, v) => l.session_label === v,
                  },
                  {
                    key: 'method',
                    label: 'Method',
                    options: [
                      { value: 'qr_scan', label: 'QR Scan' },
                      { value: 'manual', label: 'Manual / PIN Desk' },
                    ],
                    predicate: (l, v) => l.method === v,
                  },
                  {
                    key: 'action',
                    label: 'Action',
                    options: [
                      { value: 'check_in', label: 'Check-In' },
                      { value: 'check_out', label: 'Check-Out' },
                    ],
                    predicate: (l, v) => l.action === v,
                  },
                ]}
                dateAccessor={(l) => l.recorded_at}
                dateFilterLabel="Recorded"
                csvFilename="tsl-session-attendance-register.csv"
              />
            )}
          </div>
        )}
      </div>

      {/* PRINT-ONLY PHYSICAL LANYARD BADGE SHEET (BadgePrintEngine) */}
      {printAttendees.length > 0 && (
        <BadgePrintSheet
          sheetId="tsl-attendance-badge-print-sheet"
          attendees={printAttendees.map((att) => ({
            id: att.id,
            full_name: att.full_name,
            organization: att.organization,
            job_title: att.job_title,
            role: att.attendee_role || previewRole,
            ticket_qr_code: att.ticket_qr_code,
            checkin_pin: att.checkin_pin,
            email: att.email,
          }))}
          template={activeBadgeConfig}
          eventTitle={
            printAttendees[0]?.event_title ||
            selectedEventObj?.title ||
            'TSL Sustainability Academy'
          }
          eventDates={
            selectedEventObj?.start_date ? formatDate(selectedEventObj.start_date) : undefined
          }
          eventLocation={selectedEventObj?.location_name ?? undefined}
          orgName={settings.org_name || 'TSL Academy'}
          orgLogoUrl={settings.logo_url}
          sponsors={activeSponsors}
          printMode={printOutputMode}
          showCropMarks={showCropMarks}
          qrMap={printQrMap}
          printOnly
        />
      )}

      {/* VIEW PASS & FEATURE-PHONE PIN DIALOG */}
      <AdminDialog
        open={Boolean(viewPassAttendee)}
        onClose={() => setViewPassAttendee(null)}
        title={viewPassAttendee ? `Delegate Pass — ${viewPassAttendee.full_name}` : 'Delegate Pass'}
        description={
          viewPassAttendee
            ? `${viewPassAttendee.event_title} · Reg ${viewPassAttendee.registration_code}`
            : undefined
        }
        size="md"
        footer={
          viewPassAttendee ? (
            <>
              <button
                type="button"
                onClick={() => setViewPassAttendee(null)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
              {canCheckIn && viewPassAttendee.registration_status !== 'cancelled' && (
                <>
                  <button
                    type="button"
                    disabled={!viewPassAttendee.phone || sendingSmsId === viewPassAttendee.id}
                    onClick={() => void handleSendSmsPass(viewPassAttendee)}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 disabled:opacity-50 rounded-lg"
                  >
                    <MessageSquare className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {sendingSmsId === viewPassAttendee.id ? 'Sending…' : 'Send SMS Pass + PIN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewPassAttendee;
                      setViewPassAttendee(null);
                      void openBatchPrintTags([target]);
                    }}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                  >
                    <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Print Physical Tag
                  </button>
                </>
              )}
            </>
          ) : undefined
        }
      >
        {viewPassAttendee && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex flex-col items-center justify-center">
                {viewPassQrUrl ? (
                  <img
                    src={viewPassQrUrl}
                    alt={`QR code for ${viewPassAttendee.full_name}`}
                    width={156}
                    height={156}
                    className="w-[156px] h-[156px] bg-white p-2 rounded-xl border border-slate-200 shadow-xs"
                  />
                ) : (
                  <div className="w-[156px] h-[156px] bg-white rounded-xl border border-slate-200 flex items-center justify-center text-xs text-slate-500">
                    Generating QR…
                  </div>
                )}
                <p className="text-[11px] font-mono text-slate-600 mt-2" translate="no">
                  {viewPassAttendee.ticket_qr_code}
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#024526] text-white text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-200">
                    Feature-Phone Check-In PIN
                  </p>
                  <p
                    className="text-3xl font-mono font-bold tracking-[0.22em] mt-1 tabular-nums"
                    translate="no"
                  >
                    {viewPassAttendee.checkin_pin}
                  </p>
                </div>

                <div className="text-xs space-y-1 text-slate-700">
                  <p>
                    <strong className="text-slate-900">Organization:</strong>{' '}
                    {viewPassAttendee.organization || 'Individual'}
                  </p>
                  <p className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="font-mono tabular-nums" translate="no">
                      {viewPassAttendee.phone || 'Not provided'}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <AdminStatusPill
                      label={viewPassAttendee.checked_in ? 'Checked In' : 'Awaiting Arrival'}
                      tone={viewPassAttendee.checked_in ? 'emerald' : 'amber'}
                    />
                    <AdminStatusPill
                      label={formatStatusLabel(viewPassAttendee.payment_status)}
                      tone={PAYMENT_TONES[viewPassAttendee.payment_status]}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  Plain-Text Feature-Phone SMS Pass
                </p>
                <button
                  type="button"
                  onClick={() => void copySnippet('sms-pass', viewPassSmsText, 'SMS pass text')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  {copiedPassKey === 'sms-pass' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  Copy SMS Text
                </button>
              </div>
              <p className="text-xs font-mono text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                {viewPassSmsText}
              </p>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* BATCH PRINT PREVIEW DIALOG */}
      <AdminDialog
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        title={`Print Physical Name Badges (${printAttendees.length})`}
        description={`Template: ${activeBadgeTemplate.name} (${badgeDims.widthMm} × ${badgeDims.heightMm} mm · ${badgeDims.preset.shortLabel}).`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPrintModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void handlePrintNow()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {printOutputMode === 'a4_sheet_cropmarks'
                ? `Print A4 Sheet (${a4Grid.perPage}-Up)`
                : printOutputMode === 'pvc_direct'
                  ? 'Print PVC Cards'
                  : 'Print Thermal Tags'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`${fid}-modal-pmode`} className="font-semibold text-slate-700">
                Output Mode:
              </label>
              <select
                id={`${fid}-modal-pmode`}
                value={printOutputMode}
                onChange={(e) => setPrintOutputMode(e.target.value as BadgePrintMode)}
                className="min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900"
              >
                <option value="thermal_single">Single Thermal Roll / Label (Exact mm)</option>
                <option value="pvc_direct">Direct-to-Card PVC Printer (Exact mm)</option>
                <option value="a4_sheet_cropmarks">
                  Multi-Up A4 Cut-Sheet ({a4Grid.perPage}/page · {a4Grid.pageOrientation})
                </option>
              </select>
              {printOutputMode === 'a4_sheet_cropmarks' && (
                <label className="inline-flex items-center gap-1.5 min-h-[40px] px-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCropMarks}
                    onChange={(e) => setShowCropMarks(e.target.checked)}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Hairline Crop Marks
                </label>
              )}
            </div>
            <span className="font-mono text-slate-600 tabular-nums">
              {badgeDims.widthMm} × {badgeDims.heightMm} mm · {printAttendees.length} badge(s)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 justify-items-center py-2">
            {printAttendees.map((att) => (
              <BadgePrintCard
                key={att.id}
                template={activeBadgeConfig}
                attendee={{
                  id: att.id,
                  full_name: att.full_name,
                  organization: att.organization,
                  job_title: att.job_title,
                  role: att.attendee_role || previewRole,
                  ticket_qr_code: att.ticket_qr_code,
                  checkin_pin: att.checkin_pin,
                }}
                eventTitle={att.event_title}
                eventDates={
                  selectedEventObj?.start_date ? formatDate(selectedEventObj.start_date) : undefined
                }
                eventLocation={selectedEventObj?.location_name ?? undefined}
                orgName={settings.org_name || 'TSL Academy'}
                orgLogoUrl={settings.logo_url}
                sponsors={activeSponsors}
                qrDataUrl={printQrMap[att.ticket_qr_code] || ''}
                previewWidthPx={badgeDims.orientation === 'landscape' ? 320 : 260}
              />
            ))}
          </div>
        </div>
      </AdminDialog>

      {/* UNDO CHECK-IN CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(undoTarget)}
        onClose={() => setUndoTarget(null)}
        onConfirm={handleConfirmUndoCheckIn}
        busy={undoing}
        variant="warning"
        title="Undo Delegate Check-In"
        message={
          undoTarget
            ? `Record a check-out and revert check-in status for ${undoTarget.full_name} (PIN ${undoTarget.checkin_pin})? This change is logged in the session attendance register and audit trail.`
            : ''
        }
        confirmLabel="Undo Check-In"
      />

      {/* BATCH MARK ALL UNPRINTED AS PRINTED CONFIRMATION */}
      <ConfirmDialog
        open={markAllPrintedConfirmOpen}
        onClose={() => setMarkAllPrintedConfirmOpen(false)}
        onConfirm={() => void handleMarkBadgesPrinted(unprintedAttendees)}
        busy={markingPrinted}
        variant="warning"
        title="Mark Unprinted Tags as Printed"
        message={`Mark all ${formatNumber(unprintedAttendees.length)} unprinted delegate tags in the current event view as printed?`}
        confirmLabel="Mark as Printed"
      />
      <VenueEntranceQrModal
        open={venueQrOpen}
        onClose={() => setVenueQrOpen(false)}
        events={events}
        selectedEventId={selectedEventId}
        orgName={settings.org_name || 'TSL Sustainability & TSL Academy'}
        orgLogoUrl={settings.logo_url}
      />

      <DeskWalkInModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        events={events}
        selectedEventId={selectedEventId}
        sessionLabel={effectiveSessionLabel}
        onCheckedIn={(created, printNow) => {
          void loadData({ silent: true }).then(() => {
            if (printNow) {
              const row: EnrichedAttendee = {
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
              void openBatchPrintTags([row]);
            }
          });
        }}
      />
    </div>
  );
}

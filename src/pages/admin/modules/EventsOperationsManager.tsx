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
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Ban,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  FileText,
  IdCard,
  Link2,
  Mail,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Rss,
  Save,
  Search,
  Send,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useCms } from '../../../context/CmsContext';
import type {
  AttendanceMode,
  BookingType,
  DeliveryMode,
  EventStatus,
  InvoiceStatus,
  Json,
  PaymentStatus,
  RegistrationStatus,
  TableRow,
} from '../../../lib/database.types';
import { InvoiceModal, type InvoiceRecord } from '../../../components/shared/InvoiceModal';
import {
  BADGE_PRESET_STANDARDS,
  BadgePrintCard,
  BadgePrintSheet,
  computeA4GridLayout,
  DEFAULT_ROLE_COLORS,
  resolveBadgeDimensions,
  triggerBadgePrint,
  type BadgePresetStandard,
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
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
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
  asStringArray,
  callAdminApi,
  formatCurrency,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  logAudit,
  slugify,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';
import {
  buildSingleEventIcsPath,
  downloadEventIcs,
  getCalendarFeedUrls,
} from '../../../components/events/calendarSync';

type EventRow = TableRow<'events'>;
type RegistrationRow = TableRow<'event_registrations'>;
type AttendeeRow = TableRow<'registration_attendees'>;
type BadgeTemplateRow = TableRow<'badge_templates'>;
type CertTemplateSummary = Pick<TableRow<'certificate_templates'>, 'id' | 'name'>;
type ProgramSummary = Pick<TableRow<'academy_programs'>, 'id' | 'title'>;
type AttendanceLogRow = TableRow<'attendance_logs'>;

type EventsTab = 'catalog' | 'registrations' | 'checkin';

interface EventFormState {
  id?: string;
  title: string;
  slug: string;
  subtitle: string;
  program_id: string;
  category: string;
  delivery_mode: DeliveryMode;
  start_date: string;
  end_date: string;
  registration_deadline: string;
  timezone: string;
  location_name: string;
  location_address: string;
  virtual_meeting_url: string;
  capacity: string;
  regular_price: string;
  early_bird_price: string;
  early_bird_deadline: string;
  group_discount_min_qty: number;
  group_discount_percent: number;
  currency: string;
  badge_template_id: string;
  certificate_template_id: string;
  status: EventStatus;
  cover_image_url: string;
  contact_email: string;
  summary: string;
  description: string;
  inclusions: string[];
  is_featured: boolean;
  require_payment: boolean;
  online_payment_enabled: boolean;
  allowed_payment_providers: string[];
  payment_instructions: string;
}

const EMPTY_EVENT_FORM: EventFormState = {
  title: '',
  slug: '',
  subtitle: '',
  program_id: '',
  category: 'Executive Workshop',
  delivery_mode: 'hybrid',
  start_date: '',
  end_date: '',
  registration_deadline: '',
  timezone: 'Africa/Accra',
  location_name: '',
  location_address: '',
  virtual_meeting_url: '',
  capacity: '50',
  regular_price: '7500',
  early_bird_price: '',
  early_bird_deadline: '',
  group_discount_min_qty: 3,
  group_discount_percent: 10,
  currency: 'GHS',
  badge_template_id: '',
  certificate_template_id: '',
  status: 'draft',
  cover_image_url: '',
  contact_email: 'info@tslsustainability.com',
  summary: '',
  description: '',
  inclusions: [],
  is_featured: false,
  require_payment: true,
  online_payment_enabled: true,
  allowed_payment_providers: [],
  payment_instructions: '',
};

interface BadgeFormState {
  id?: string;
  name: string;
  description: string;
  preset_standard: BadgePresetStandard;
  print_mode: BadgePrintMode;
  event_type: string;
  orientation: 'portrait' | 'landscape';
  width_mm: number;
  height_mm: number;
  primary_color: string;
  accent_color: string;
  background_color: string;
  logo_url: string;
  show_qr: boolean;
  show_photo: boolean;
  show_organization: boolean;
  show_role_ribbon: boolean;
  show_role_band: boolean;
  show_checkin_pin: boolean;
  show_sponsors_strip: boolean;
  show_lanyard_slot: boolean;
  is_default: boolean;
}

const EMPTY_BADGE_FORM: BadgeFormState = {
  name: '',
  description: '',
  preset_standard: 'conference_90x125',
  print_mode: 'a4_sheet_cropmarks',
  event_type: 'all',
  orientation: 'portrait',
  width_mm: 90,
  height_mm: 125,
  primary_color: '#0C6460',
  accent_color: '#B45309',
  background_color: '#FFFFFF',
  logo_url: '',
  show_qr: true,
  show_photo: false,
  show_organization: true,
  show_role_ribbon: true,
  show_role_band: true,
  show_checkin_pin: true,
  show_sponsors_strip: false,
  show_lanyard_slot: true,
  is_default: false,
};

const INVOICE_STATUS_TONES: Record<InvoiceStatus, AdminTone> = {
  draft: 'slate',
  issued: 'amber',
  paid: 'emerald',
  partially_paid: 'sky',
  overdue: 'rose',
  void: 'rose',
};

const BADGE_ROLE_KEYS: readonly BadgeRoleKey[] = [
  'delegate',
  'speaker',
  'vip',
  'sponsor',
  'faculty',
  'staff',
  'media',
] as const;

const BADGE_EVENT_TYPE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'all', label: 'All Event Types' },
  { value: 'workshop', label: 'Executive Workshop' },
  { value: 'summit', label: 'ESG Summit / Plenary' },
  { value: 'conference', label: 'Conference' },
  { value: 'masterclass', label: 'Masterclass' },
  { value: 'clinic', label: 'Reporting Clinic' },
  { value: 'training', label: 'Academy Training Cohort' },
  { value: 'webinar', label: 'Virtual / Hybrid Webinar' },
];

const BADGE_PRINT_SHEET_ID = 'tsl-events-badge-print-sheet';

const EVENT_STATUS_TONES: Record<EventStatus, AdminTone> = {
  registration_open: 'emerald',
  published: 'teal',
  draft: 'amber',
  sold_out: 'sky',
  completed: 'slate',
  cancelled: 'rose',
};

const PAYMENT_STATUS_TONES: Record<PaymentStatus, AdminTone> = {
  paid: 'emerald',
  waived: 'teal',
  partially_paid: 'sky',
  pending: 'amber',
  refunded: 'rose',
  failed: 'rose',
};

const REGISTRATION_STATUS_TONES: Record<RegistrationStatus, AdminTone> = {
  confirmed: 'emerald',
  attended: 'teal',
  pending: 'amber',
  cancelled: 'rose',
};

type EventPaymentMode = 'online' | 'invoice_only' | 'free';

const PAYMENT_PROVIDER_OPTIONS: ReadonlyArray<{
  key: string;
  label: string;
  hint: string;
}> = [
  { key: 'paystack', label: 'Paystack', hint: 'Cards & Ghana Mobile Money' },
  { key: 'hubtel', label: 'Hubtel', hint: 'Ghana Mobile Money & Cards' },
  { key: 'flutterwave', label: 'Flutterwave', hint: 'Pan-African Payments' },
  { key: 'stripe', label: 'Stripe', hint: 'International Cards' },
  { key: 'bank_transfer', label: 'Bank Transfer', hint: 'Corporate Proforma Invoice' },
];

function getEventPaymentMode(
  ev: Pick<EventRow, 'require_payment' | 'online_payment_enabled'>
): EventPaymentMode {
  if (!ev.require_payment) return 'free';
  if (!ev.online_payment_enabled) return 'invoice_only';
  return 'online';
}

const PAYMENT_MODE_META: Record<EventPaymentMode, { label: string; tone: AdminTone }> = {
  online: { label: 'Online + Invoice', tone: 'teal' },
  invoice_only: { label: 'Invoice Only', tone: 'amber' },
  free: { label: 'Free / No Payment', tone: 'emerald' },
};

interface WalkInAttendeeDraft {
  full_name: string;
  email: string;
  phone: string;
  organization: string;
  job_title: string;
  dietary_requirements: string;
}

interface WalkInRegistrationResult {
  registration_id: string;
  registration_code: string;
  invoice_number: string;
  event_id: string;
  event_title: string;
  participant_count: number;
  unit_price: number;
  discount_amount: number;
  total_amount: number;
  currency: string;
  payment_status: string;
  status: string;
  attendees: { full_name: string; email: string; ticket_qr_code: string }[];
}

interface EnrichedAttendanceLog extends AttendanceLogRow {
  attendee_name: string;
  attendee_org: string;
  ticket_qr_code: string;
  attendee_checked_in: boolean;
  attendee_row: AttendeeRow | null;
  event_title: string;
}

const EMPTY_WALKIN_FORM = {
  event_id: '',
  booking_type: 'individual' as BookingType,
  attendance_mode: 'in_person' as AttendanceMode,
  primary_contact_name: '',
  primary_contact_email: '',
  primary_contact_phone: '',
  organization: '',
  job_title: '',
  notes: '',
  marketing_opt_in: true,
  sms_opt_in: true,
  initial_payment_status: 'pending' as 'pending' | 'paid' | 'waived',
  payment_reference: '',
  check_in_immediately: false,
};

const TAB_KEYS: readonly EventsTab[] = ['catalog', 'registrations', 'checkin'] as const;

function formatStatusLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function toBadgeTemplateConfig(tpl: BadgeTemplateRow): BadgeTemplateConfig {
  const rawRoleColors = tpl.role_colors;
  const roleColors =
    rawRoleColors && typeof rawRoleColors === 'object' && !Array.isArray(rawRoleColors)
      ? (rawRoleColors as BadgeTemplateConfig['role_colors'])
      : null;
  return {
    id: tpl.id,
    name: tpl.name,
    preset_standard: tpl.preset_standard ?? 'conference_90x125',
    print_mode: tpl.print_mode ?? 'a4_sheet_cropmarks',
    orientation: tpl.orientation,
    width_mm: tpl.width_mm,
    height_mm: tpl.height_mm,
    primary_color: tpl.primary_color,
    accent_color: tpl.accent_color,
    background_color: tpl.background_color,
    logo_url: tpl.logo_url,
    show_qr: tpl.show_qr,
    show_organization: tpl.show_organization,
    show_role_ribbon: tpl.show_role_ribbon,
    show_role_band: tpl.show_role_band ?? tpl.show_role_ribbon,
    show_checkin_pin: tpl.show_checkin_pin ?? true,
    show_sponsors_strip: tpl.show_sponsors_strip ?? false,
    show_lanyard_slot: tpl.show_lanyard_slot ?? true,
    role_colors: roleColors,
    event_type: tpl.event_type ?? null,
  };
}

function normalizeApiInvoice(
  raw: Record<string, unknown>,
  fallbackRegCode?: string | null
): InvoiceRecord {
  const rawItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  const line_items = rawItems.map((entry) => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const quantity = Number(item.quantity ?? 1) || 1;
    const unit_price = Number(item.unit_price ?? 0) || 0;
    const totalRaw = item.total ?? item.line_total;
    const total =
      totalRaw !== undefined && totalRaw !== null && Number.isFinite(Number(totalRaw))
        ? Number(totalRaw)
        : quantity * unit_price;
    return {
      description: String(item.description ?? 'Event Registration'),
      quantity,
      unit_price,
      total,
      note: typeof item.note === 'string' ? item.note : null,
    };
  });
  return {
    id: typeof raw.id === 'string' ? raw.id : undefined,
    invoice_number: String(raw.invoice_number ?? 'PENDING'),
    registration_id: typeof raw.registration_id === 'string' ? raw.registration_id : null,
    registration_code:
      typeof raw.registration_code === 'string'
        ? raw.registration_code
        : fallbackRegCode ?? null,
    event_id: typeof raw.event_id === 'string' ? raw.event_id : null,
    event_title: typeof raw.event_title === 'string' ? raw.event_title : null,
    event_dates: typeof raw.event_dates === 'string' ? raw.event_dates : null,
    event_location: typeof raw.event_location === 'string' ? raw.event_location : null,
    bill_to_name: String(raw.bill_to_name ?? 'Delegate'),
    bill_to_email: String(raw.bill_to_email ?? ''),
    bill_to_phone: typeof raw.bill_to_phone === 'string' ? raw.bill_to_phone : null,
    bill_to_organization:
      typeof raw.bill_to_organization === 'string' ? raw.bill_to_organization : null,
    bill_to_address: typeof raw.bill_to_address === 'string' ? raw.bill_to_address : null,
    bill_to_tin: typeof raw.bill_to_tin === 'string' ? raw.bill_to_tin : null,
    currency: String(raw.currency ?? 'GHS'),
    line_items,
    subtotal: Number(raw.subtotal ?? 0) || 0,
    discount_total: Number(raw.discount_total ?? 0) || 0,
    tax_rate: Number(raw.tax_rate ?? 0) || 0,
    tax_amount: Number(raw.tax_amount ?? 0) || 0,
    total_amount: Number(raw.total_amount ?? 0) || 0,
    amount_paid: Number(raw.amount_paid ?? 0) || 0,
    status: String(raw.status ?? 'issued'),
    payment_method: typeof raw.payment_method === 'string' ? raw.payment_method : null,
    payment_reference: typeof raw.payment_reference === 'string' ? raw.payment_reference : null,
    due_date: typeof raw.due_date === 'string' ? raw.due_date : null,
    issued_at: typeof raw.issued_at === 'string' ? raw.issued_at : null,
    paid_at: typeof raw.paid_at === 'string' ? raw.paid_at : null,
    notes: typeof raw.notes === 'string' ? raw.notes : null,
    bank_details:
      raw.bank_details && typeof raw.bank_details === 'object' && !Array.isArray(raw.bank_details)
        ? (raw.bank_details as InvoiceRecord['bank_details'])
        : null,
  };
}

export function EventsOperationsManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const isModuleActive = useAdminModuleActive();
  const { settings, partnersSponsors } = useCms();
  const canManageEvents = hasPermission('events.manage');
  const canManageRegistrations =
    hasPermission('events.manage') || hasPermission('finance.manage');
  const canCheckIn = hasPermission('events.checkin');
  const canManageBadges = canManageEvents && canCheckIn;
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: EventsTab =
    rawTab === 'registrations'
      ? 'registrations'
      : rawTab === 'checkin' || rawTab === 'badges'
        ? 'checkin'
        : 'catalog';

  const fid = useId();
  const tabRefs = useRef<Partial<Record<EventsTab, HTMLButtonElement | null>>>({});
  const badgeStudioRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);

  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLogRow[]>([]);
  const [badgeTemplates, setBadgeTemplates] = useState<BadgeTemplateRow[]>([]);
  const [certTemplates, setCertTemplates] = useState<CertTemplateSummary[]>([]);
  const [programs, setPrograms] = useState<ProgramSummary[]>([]);

  // Calendar copy state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const calendarFeed = useMemo(() => getCalendarFeedUrls(), []);

  // Event Editor Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventForm, setEventForm] = useState<EventFormState>(EMPTY_EVENT_FORM);
  const [inclusionDraft, setInclusionDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteEventTarget, setDeleteEventTarget] = useState<EventRow | null>(null);

  // Registration Detail, Payment Override & Invoices
  const [activeReg, setActiveReg] = useState<RegistrationRow | null>(null);
  const [overridePaymentStatus, setOverridePaymentStatus] = useState<PaymentStatus>('paid');
  const [overrideRegStatus, setOverrideRegStatus] = useState<RegistrationStatus>('confirmed');
  const [sendingConfirm, setSendingConfirm] = useState(false);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [emailingInvoice, setEmailingInvoice] = useState(false);
  const [invoiceEmailStatus, setInvoiceEmailStatus] = useState<string | null>(null);
  const [activeRegInvoice, setActiveRegInvoice] = useState<InvoiceRecord | null>(null);
  const [loadingRegInvoice, setLoadingRegInvoice] = useState(false);
  const [invoiceStatusDraft, setInvoiceStatusDraft] = useState<InvoiceStatus>('issued');
  const [reconcilingInvoice, setReconcilingInvoice] = useState(false);
  const [regConfirmState, setRegConfirmState] = useState<{
    rows: RegistrationRow[];
    action: 'cancel' | 'delete';
    clearSelection?: () => void;
  } | null>(null);
  const [mutatingRegs, setMutatingRegs] = useState(false);

  // Walk-In / Manual Delegate Registration Modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState(EMPTY_WALKIN_FORM);
  const [walkInAttendees, setWalkInAttendees] = useState<WalkInAttendeeDraft[]>([]);
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);
  const [walkInResult, setWalkInResult] = useState<WalkInRegistrationResult | null>(null);

  // Check-in & QR Scanner state
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const hasInitializedEventRef = useRef<boolean>(false);
  const [manualQuery, setManualQuery] = useState('');
  const [sessionLabel, setSessionLabel] = useState('Day 1 Main Session');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastScannedBanner, setLastScannedBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<Set<string>>(() => new Set());
  const [bulkCheckingIn, setBulkCheckingIn] = useState(false);
  const [undoCheckInTarget, setUndoCheckInTarget] = useState<AttendeeRow | null>(null);
  const [undoingCheckIn, setUndoingCheckIn] = useState(false);
  const [pinCandidates, setPinCandidates] = useState<AttendeeRow[]>([]);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanMapRef = useRef<Map<string, number>>(new Map());
  const inFlightScanRef = useRef<Set<string>>(new Set());
  const scannerElementId = 'tsl-admin-qr-reader';

  // Badge Designer & Print Studio
  const [activeBadgeTemplateId, setActiveBadgeTemplateId] = useState<string>('');
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const [badgeForm, setBadgeForm] = useState<BadgeFormState>(EMPTY_BADGE_FORM);
  const [deleteBadgeTarget, setDeleteBadgeTarget] = useState<BadgeTemplateRow | null>(null);
  const [previewQrUrl, setPreviewQrUrl] = useState<string>('');
  const [badgePreviewRole, setBadgePreviewRole] = useState<BadgeRoleKey>('delegate');
  const [printOutputMode, setPrintOutputMode] = useState<BadgePrintMode>('a4_sheet_cropmarks');
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [printAttendees, setPrintAttendees] = useState<AttendeeRow[]>([]);
  const [printQrMap, setPrintQrMap] = useState<Record<string, string>>({});
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
      }
      try {
        const [evRes, regRes, attRes, logRes, badgeRes, certRes, progRes] = await Promise.all([
          supabase.from('events').select('*').order('start_date', { ascending: false }),
          supabase.from('event_registrations').select('*').order('created_at', { ascending: false }),
          supabase.from('registration_attendees').select('*').order('created_at', { ascending: false }),
          supabase
            .from('attendance_logs')
            .select('*')
            .order('recorded_at', { ascending: false })
            .limit(500),
          supabase.from('badge_templates').select('*').order('is_default', { ascending: false }),
          supabase.from('certificate_templates').select('id, name').order('name', { ascending: true }),
          supabase.from('academy_programs').select('id, title').order('title', { ascending: true }),
        ]);

        const firstErr =
          evRes.error ||
          regRes.error ||
          attRes.error ||
          logRes.error ||
          badgeRes.error ||
          certRes.error ||
          progRes.error;
        if (firstErr) {
          notify('error', firstErr.message);
        }

        const evData = evRes.data ?? [];
        const badgeData = badgeRes.data ?? [];
        if (!evRes.error) {
          setEvents(evData);
          const shouldAutoSelect = !hasInitializedEventRef.current;
          hasInitializedEventRef.current = true;
          setSelectedEventId((prev) => {
            if (prev) {
              return evData.some((e) => e.id === prev) ? prev : '';
            }
            if (!shouldAutoSelect) {
              return '';
            }
            const openEvent =
              evData.find((e) => e.status === 'registration_open') ??
              evData.find((e) => e.status === 'published') ??
              evData[0];
            return openEvent?.id ?? '';
          });
        }
        if (!regRes.error) setRegistrations(regRes.data ?? []);
        if (!attRes.error) setAttendees(attRes.data ?? []);
        if (!logRes.error) setAttendanceLogs(logRes.data ?? []);
        if (!badgeRes.error) setBadgeTemplates(badgeData);
        if (!certRes.error) setCertTemplates(certRes.data ?? []);
        if (!progRes.error) setPrograms(progRes.data ?? []);

        setActiveBadgeTemplateId((prev) => {
          if (prev && badgeData.some((b) => b.id === prev)) return prev;
          if (badgeData.length === 0) return '';
          const def = badgeData.find((b) => b.is_default) ?? badgeData[0];
          return def.id;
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
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    void QRCode.toDataURL('TSL-TKT-SAMPLE-2026', { width: 180, margin: 1 })
      .then(setPreviewQrUrl)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (rawTab !== 'badges' || loading) return;
    const frame = window.requestAnimationFrame(() => {
      badgeStudioRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [rawTab, loading]);

  // Stop camera on tab leave or unmount
  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        inst.clear();
      } catch {
        // Ignore cleanup errors
      }
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isModuleActive || activeTab !== 'checkin') {
      void stopCamera();
    }
    return () => {
      void stopCamera();
    };
  }, [isModuleActive, activeTab, stopCamera]);

  const setTab = (tab: EventsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let targetIdx: number | null = null;
    if (e.key === 'ArrowRight') targetIdx = (currentIdx + 1) % TAB_KEYS.length;
    else if (e.key === 'ArrowLeft') targetIdx = (currentIdx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
    else if (e.key === 'Home') targetIdx = 0;
    else if (e.key === 'End') targetIdx = TAB_KEYS.length - 1;
    if (targetIdx !== null) {
      e.preventDefault();
      const nextKey = TAB_KEYS[targetIdx];
      setTab(nextKey);
      tabRefs.current[nextKey]?.focus();
    }
  };

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notify('success', `Copied ${label}.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      notify('info', value);
    }
  };

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const eventTitleMap = useMemo(() => new Map(events.map((e) => [e.id, e.title])), [events]);
  const regMap = useMemo(() => new Map(registrations.map((r) => [r.id, r])), [registrations]);

  // Live KPI metrics derived strictly from database rows
  const kpis = useMemo(() => {
    const openEvents = events.filter(
      (e) => e.status === 'registration_open' || e.status === 'published'
    ).length;
    const confirmedRegs = registrations.filter(
      (r) => r.status === 'confirmed' || r.status === 'attended'
    ).length;
    const paidRegs = registrations.filter((r) => r.payment_status === 'paid');
    const paidGhs = paidRegs
      .filter((r) => (r.currency || 'GHS').toUpperCase() === 'GHS')
      .reduce((acc, r) => acc + Number(r.total_amount ?? 0), 0);
    const paidUsd = paidRegs
      .filter((r) => (r.currency || '').toUpperCase() === 'USD')
      .reduce((acc, r) => acc + Number(r.total_amount ?? 0), 0);
    const checkedInTotal = attendees.filter((a) => a.checked_in).length;
    const printedTotal = attendees.filter((a) => a.badge_printed).length;

    return {
      openEvents,
      confirmedRegs,
      paidCount: paidRegs.length,
      paidGhs,
      paidUsd,
      checkedInTotal,
      printedTotal,
    };
  }, [events, registrations, attendees]);

  // --- Event Catalogue CRUD & Bulk Mutations ---
  const openCreateEvent = () => {
    if (!canManageEvents) {
      notify('error', 'You do not have permission to create events.');
      return;
    }
    const defBadge = badgeTemplates.find((b) => b.is_default)?.id ?? '';
    setEventForm({
      ...EMPTY_EVENT_FORM,
      badge_template_id: defBadge,
    });
    setInclusionDraft('');
    setEventModalOpen(true);
  };

  const openEditEvent = (ev: EventRow) => {
    if (!canManageEvents) {
      notify('error', 'You do not have permission to edit events.');
      return;
    }
    setEventForm({
      id: ev.id,
      title: ev.title,
      slug: ev.slug,
      subtitle: ev.subtitle ?? '',
      program_id: ev.program_id ?? '',
      category: ev.category ?? '',
      delivery_mode: ev.delivery_mode,
      start_date: toLocalDateTimeInput(ev.start_date),
      end_date: toLocalDateTimeInput(ev.end_date),
      registration_deadline: toLocalDateTimeInput(ev.registration_deadline),
      timezone: ev.timezone || 'Africa/Accra',
      location_name: ev.location_name ?? '',
      location_address: ev.location_address ?? '',
      virtual_meeting_url: ev.virtual_meeting_url ?? '',
      capacity: ev.capacity !== null ? String(ev.capacity) : '',
      regular_price: ev.regular_price !== null ? String(ev.regular_price) : '',
      early_bird_price: ev.early_bird_price !== null ? String(ev.early_bird_price) : '',
      early_bird_deadline: toLocalDateTimeInput(ev.early_bird_deadline),
      group_discount_min_qty: ev.group_discount_min_qty ?? 3,
      group_discount_percent: Number(ev.group_discount_percent ?? 10),
      currency: ev.currency || 'GHS',
      badge_template_id: ev.badge_template_id ?? '',
      certificate_template_id: ev.certificate_template_id ?? '',
      status: ev.status,
      cover_image_url: ev.cover_image_url ?? '',
      contact_email: ev.contact_email ?? '',
      summary: ev.summary ?? '',
      description: ev.description ?? '',
      inclusions: asStringArray(ev.inclusions),
      is_featured: ev.is_featured,
      require_payment: ev.require_payment ?? true,
      online_payment_enabled: ev.online_payment_enabled ?? true,
      allowed_payment_providers: Array.isArray(ev.allowed_payment_providers)
        ? ev.allowed_payment_providers
        : [],
      payment_instructions: ev.payment_instructions ?? '',
    });
    setInclusionDraft('');
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageEvents) {
      notify('error', 'You do not have permission to save events.');
      return;
    }
    const startIso = fromLocalDateTimeInput(eventForm.start_date);
    const endIso = fromLocalDateTimeInput(eventForm.end_date);
    if (!eventForm.title.trim() || !startIso || !endIso) {
      notify('error', 'Event title, start date, and end date are required.');
      return;
    }

    setSaving(true);
    try {
      const requirePayment = eventForm.require_payment;
      const onlinePaymentEnabled = requirePayment ? eventForm.online_payment_enabled : false;
      const allowedProviders =
        requirePayment && onlinePaymentEnabled && eventForm.allowed_payment_providers.length > 0
          ? eventForm.allowed_payment_providers
          : null;
      const paymentInstructions = eventForm.payment_instructions.trim() || null;

      const payload = {
        title: eventForm.title.trim(),
        slug: (eventForm.slug.trim() || slugify(eventForm.title)).toLowerCase(),
        subtitle: eventForm.subtitle.trim() || null,
        program_id: eventForm.program_id || null,
        category: eventForm.category.trim() || null,
        delivery_mode: eventForm.delivery_mode,
        start_date: startIso,
        end_date: endIso,
        registration_deadline: fromLocalDateTimeInput(eventForm.registration_deadline),
        timezone: eventForm.timezone.trim() || 'Africa/Accra',
        location_name: eventForm.location_name.trim() || null,
        location_address: eventForm.location_address.trim() || null,
        virtual_meeting_url: eventForm.virtual_meeting_url.trim() || null,
        capacity: eventForm.capacity.trim() ? Number(eventForm.capacity) : null,
        regular_price: eventForm.regular_price.trim() ? Number(eventForm.regular_price) : 0,
        early_bird_price: eventForm.early_bird_price.trim()
          ? Number(eventForm.early_bird_price)
          : null,
        early_bird_deadline: fromLocalDateTimeInput(eventForm.early_bird_deadline),
        group_discount_min_qty: Number(eventForm.group_discount_min_qty) || 3,
        group_discount_percent: Number(eventForm.group_discount_percent) || 0,
        currency: eventForm.currency.trim().toUpperCase() || 'GHS',
        badge_template_id: eventForm.badge_template_id || null,
        certificate_template_id: eventForm.certificate_template_id || null,
        status: eventForm.status,
        cover_image_url: eventForm.cover_image_url.trim() || null,
        contact_email: eventForm.contact_email.trim() || null,
        summary: eventForm.summary.trim() || null,
        description: eventForm.description.trim() || null,
        inclusions: eventForm.inclusions as unknown as Json,
        is_featured: eventForm.is_featured,
        require_payment: requirePayment,
        online_payment_enabled: onlinePaymentEnabled,
        allowed_payment_providers: allowedProviders,
        payment_instructions: paymentInstructions,
      };

      const paymentMode = getEventPaymentMode(payload);
      const paymentModeLabel = PAYMENT_MODE_META[paymentMode].label;
      const auditMetadata = {
        status: payload.status,
        payment_mode: paymentMode,
        require_payment: payload.require_payment,
        online_payment_enabled: payload.online_payment_enabled,
        allowed_payment_providers: payload.allowed_payment_providers,
        has_payment_instructions: Boolean(payload.payment_instructions),
      };

      if (eventForm.id) {
        const { error } = await supabase.from('events').update(payload).eq('id', eventForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'event.update',
          entityType: 'events',
          entityId: eventForm.id,
          summary: `Updated event "${payload.title}" (${payload.status}, ${paymentModeLabel})`,
          metadata: auditMetadata,
        });
        notify('success', `Saved "${payload.title}".`);
      } else {
        const { data, error } = await supabase
          .from('events')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'event.create',
          entityType: 'events',
          entityId: data.id,
          summary: `Created event "${payload.title}" (${paymentModeLabel})`,
          metadata: auditMetadata,
        });
        notify('success', `Created event "${payload.title}".`);
      }

      setEventModalOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save event.');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkEventStatus = async (
    selectedRows: EventRow[],
    status: EventStatus,
    label: string,
    clearSelection: () => void
  ) => {
    if (!canManageEvents) {
      notify('error', 'You do not have permission to update events.');
      return;
    }
    const ids = selectedRows.map((ev) => ev.id);
    if (ids.length === 0) return;
    const { error } = await supabase.from('events').update({ status }).in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `events.bulk_${status}`,
      entityType: 'events',
      summary: `${label} for ${ids.length} event(s)`,
      metadata: { count: ids.length, status, event_ids: ids },
    });
    notify('success', `Updated ${ids.length} event(s) to ${formatStatusLabel(status)}.`);
    clearSelection();
    await loadAll({ silent: true });
  };

  const handleDeleteEvent = async () => {
    if (!canManageEvents) {
      notify('error', 'You do not have permission to delete events.');
      return;
    }
    if (!deleteEventTarget) return;
    setSaving(true);
    try {
      const { data: deleted, error } = await supabase
        .from('events')
        .delete()
        .eq('id', deleteEventTarget.id)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'Event could not be deleted. Your role may lack delete permission or the record was already removed.'
        );
      }
      await logAudit(actor, {
        action: 'event.delete',
        entityType: 'events',
        entityId: deleteEventTarget.id,
        summary: `Deleted event "${deleteEventTarget.title}"`,
      });
      notify('success', `Deleted event "${deleteEventTarget.title}".`);
      setDeleteEventTarget(null);
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  // --- Payment Verification Override, Confirmations & Calendar Invites ---
  const handleSavePaymentOverride = async () => {
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to update registration payment status.');
      return;
    }
    if (!activeReg) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('event_registrations')
        .update({
          payment_status: overridePaymentStatus,
          status: overrideRegStatus,
        })
        .eq('id', activeReg.id);
      if (error) throw error;
      await logAudit(actor, {
        action: 'event_registration.payment_override',
        entityType: 'event_registrations',
        entityId: activeReg.id,
        summary: `Updated ${activeReg.registration_code} payment=${overridePaymentStatus}, status=${overrideRegStatus}`,
      });
      notify('success', `Updated registration ${activeReg.registration_code}.`);
      setActiveReg({
        ...activeReg,
        payment_status: overridePaymentStatus,
        status: overrideRegStatus,
      });
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update registration.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendConfirmation = async (reg: RegistrationRow) => {
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to dispatch registration confirmations.');
      return;
    }
    setSendingConfirm(true);
    const res = await callAdminApi('/api/notifications', {
      action: 'send_confirmation',
      registration_id: reg.id,
      channels: ['email', 'sms'],
    });
    setSendingConfirm(false);
    if (res.ok) {
      await logAudit(actor, {
        action: 'event_registration.resend_confirmation',
        entityType: 'event_registrations',
        entityId: reg.id,
        summary: `Dispatched Email & SMS confirmation for ${reg.registration_code}`,
      });
      notify('success', `Dispatched Email & SMS confirmation for ${reg.registration_code}.`);
    } else {
      notify('error', res.error || 'Could not dispatch confirmation notification.');
    }
  };

  const handleSendCalendarInvite = async (reg: RegistrationRow) => {
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to dispatch calendar invites.');
      return;
    }
    setSendingInvite(true);
    const res = await callAdminApi('/api/notifications', {
      action: 'send_calendar_invite',
      registration_id: reg.id,
    });
    setSendingInvite(false);
    if (res.ok) {
      await logAudit(actor, {
        action: 'event_registration.send_calendar_invite',
        entityType: 'event_registrations',
        entityId: reg.id,
        summary: `Sent confirmation email & .ics calendar invite for ${reg.registration_code}`,
      });
      notify(
        'success',
        `Sent confirmation email with .ics calendar invite to ${reg.primary_contact_email}.`
      );
    } else {
      notify('error', res.error || 'Could not dispatch calendar invite.');
    }
  };

  // --- QR Code Attendance Check-In & Bulk Check-In (Sequential, Atomic, Immediate Logs) ---
  const performCheckIn = useCallback(
    async (
      attendee: AttendeeRow,
      method: 'qr_scan' | 'manual',
      action: 'check_in' | 'check_out' = 'check_in'
    ) => {
      if (!canCheckIn) {
        notify('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      setPinCandidates([]);
      const parentReg = regMap.get(attendee.registration_id);
      if (action === 'check_in' && parentReg?.status === 'cancelled') {
        const msg = `Cannot check in ${attendee.full_name}: registration ${parentReg.registration_code} is cancelled.`;
        setLastScannedBanner({ tone: 'error', text: msg });
        notify('error', msg);
        return;
      }

      try {
        const nowIso = new Date().toISOString();
        const prevCheckedIn = attendee.checked_in;
        const prevCheckedInAt = attendee.checked_in_at;
        const nextCheckedIn = action === 'check_in';
        const nextCheckedInAt = nextCheckedIn ? nowIso : null;

        // Step 1: Update registration_attendees first and confirm affected row
        const { data: updRows, error: attErr } = await supabase
          .from('registration_attendees')
          .update({
            checked_in: nextCheckedIn,
            checked_in_at: nextCheckedInAt,
          })
          .eq('id', attendee.id)
          .select('id');
        if (attErr || !updRows || updRows.length === 0) {
          throw new Error(attErr?.message || 'Unable to update delegate check-in status.');
        }

        // Step 2: Insert attendance_logs; rollback attendee on failure
        const { data: insertedLog, error: logErr } = await supabase
          .from('attendance_logs')
          .insert({
            event_id: attendee.event_id,
            attendee_id: attendee.id,
            session_label: sessionLabel.trim() || 'Main Session',
            action,
            method,
            scanned_by: actor.id,
            recorded_at: nowIso,
          })
          .select('*')
          .single();

        if (logErr) {
          await supabase
            .from('registration_attendees')
            .update({ checked_in: prevCheckedIn, checked_in_at: prevCheckedInAt })
            .eq('id', attendee.id);
          throw logErr;
        }

        setAttendees((prev) =>
          prev.map((row) =>
            row.id === attendee.id
              ? { ...row, checked_in: nextCheckedIn, checked_in_at: nextCheckedInAt }
              : row
          )
        );
        if (insertedLog) {
          setAttendanceLogs((prev) => [insertedLog as AttendanceLogRow, ...prev]);
        }

        await logAudit(actor, {
          action: `attendance.${action}`,
          entityType: 'registration_attendees',
          entityId: attendee.id,
          summary: `${action === 'check_in' ? 'Checked in' : 'Checked out'} ${attendee.full_name} via ${method}`,
        });

        const msg = `${attendee.full_name} (${attendee.organization || 'Delegate'}) ${
          action === 'check_in' ? 'checked in' : 'checked out'
        } successfully.`;
        setLastScannedBanner({ tone: 'success', text: msg });
        notify('success', msg);
        await loadAll({ silent: true });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Check-in failed.';
        setLastScannedBanner({ tone: 'error', text: errMsg });
        notify('error', errMsg);
      }
    },
    [actor, canCheckIn, loadAll, notify, regMap, sessionLabel]
  );

  const handleBulkCheckInAttendees = async () => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to perform bulk check-ins.');
      return;
    }
    const chosen = selectedEventAttendees.filter((a) => selectedAttendeeIds.has(a.id));
    if (chosen.length === 0) {
      notify('info', 'Select at least one delegate from the roster to check in.');
      return;
    }
    const cancelledSkipped = chosen.filter(
      (a) => regMap.get(a.registration_id)?.status === 'cancelled'
    ).length;
    const targets = chosen.filter(
      (a) => !a.checked_in && regMap.get(a.registration_id)?.status !== 'cancelled'
    );
    if (targets.length === 0) {
      notify(
        cancelledSkipped > 0 ? 'error' : 'info',
        cancelledSkipped > 0
          ? `Blocked: ${cancelledSkipped} selected delegate(s) belong to cancelled registrations.`
          : 'All selected delegates are already checked in.'
      );
      setSelectedAttendeeIds(new Set());
      return;
    }

    setBulkCheckingIn(true);
    try {
      const nowIso = new Date().toISOString();
      const label = sessionLabel.trim() || 'Main Session';
      const ids = targets.map((att) => att.id);

      const { data: updRows, error: attErr } = await supabase
        .from('registration_attendees')
        .update({ checked_in: true, checked_in_at: nowIso })
        .in('id', ids)
        .select('id');
      if (attErr || !updRows || updRows.length === 0) {
        throw new Error(attErr?.message || 'Bulk check-in failed to update delegates.');
      }

      const logRows = targets.map((att) => ({
        event_id: att.event_id,
        attendee_id: att.id,
        session_label: label,
        action: 'check_in' as const,
        method: 'manual' as const,
        scanned_by: actor.id,
        recorded_at: nowIso,
      }));

      const { data: insertedLogs, error: logErr } = await supabase
        .from('attendance_logs')
        .insert(logRows)
        .select('*');
      if (logErr) {
        await supabase
          .from('registration_attendees')
          .update({ checked_in: false, checked_in_at: null })
          .in('id', ids);
        throw logErr;
      }

      const idSet = new Set(ids);
      setAttendees((prev) =>
        prev.map((row) =>
          idSet.has(row.id) ? { ...row, checked_in: true, checked_in_at: nowIso } : row
        )
      );
      if (insertedLogs && insertedLogs.length > 0) {
        setAttendanceLogs((prev) => [...(insertedLogs as AttendanceLogRow[]), ...prev]);
      }

      await logAudit(actor, {
        action: 'attendance.bulk_check_in',
        entityType: 'registration_attendees',
        entityId: selectedEventId || null,
        summary: `Bulk checked in ${ids.length} delegate(s) for session "${label}"`,
        metadata: {
          count: ids.length,
          skipped_cancelled: cancelledSkipped,
          session_label: label,
          attendee_ids: ids,
        },
      });

      const msg = `Checked in ${ids.length} delegate(s) for ${label}${
        cancelledSkipped > 0 ? ` (${cancelledSkipped} cancelled skipped)` : ''
      }.`;
      setLastScannedBanner({ tone: 'success', text: msg });
      notify('success', msg);
      setSelectedAttendeeIds(new Set());
      await loadAll({ silent: true });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Bulk check-in failed.';
      setLastScannedBanner({ tone: 'error', text: errMsg });
      notify('error', errMsg);
    } finally {
      setBulkCheckingIn(false);
    }
  };

  const handleQrDecoded = useCallback(
    async (decodedText: string, method: 'qr_scan' | 'manual' = 'qr_scan') => {
      if (!canCheckIn) {
        notify('error', 'You do not have permission to perform delegate check-ins.');
        return;
      }
      const trimmed = decodedText.trim();
      if (!trimmed) return;
      const code = trimmed.toUpperCase();
      const digits = trimmed.replace(/\D+/g, '');

      setPinCandidates([]);

      // 1. Exact QR ticket code match
      const byQr = attendees.find((a) => a.ticket_qr_code.toUpperCase() === code);
      if (byQr) {
        const parentReg = regMap.get(byQr.registration_id);
        if (parentReg?.status === 'cancelled') {
          const msg = `Registration Cancelled — ${byQr.full_name} (${parentReg.registration_code}) cannot be checked in.`;
          setLastScannedBanner({ tone: 'error', text: msg });
          notify('error', msg);
          return;
        }
        if (byQr.checked_in) {
          setLastScannedBanner({
            tone: 'success',
            text: `${byQr.full_name} is already checked in (${formatDate(byQr.checked_in_at, true)}).`,
          });
          return;
        }
        await performCheckIn(byQr, method, 'check_in');
        return;
      }

      // 2. 6-digit Feature-Phone PIN match with cross-event collision disambiguation
      if (/^\d{6}$/.test(digits)) {
        const pool = selectedEventId
          ? attendees.filter((a) => a.event_id === selectedEventId)
          : attendees;
        const pinMatches = pool.filter((a) => a.checkin_pin === digits);
        if (pinMatches.length === 1) {
          const match = pinMatches[0];
          const parentReg = regMap.get(match.registration_id);
          if (parentReg?.status === 'cancelled') {
            const msg = `Registration Cancelled — ${match.full_name} (${parentReg.registration_code}) cannot be checked in.`;
            setLastScannedBanner({ tone: 'error', text: msg });
            notify('error', msg);
            return;
          }
          if (match.checked_in) {
            setLastScannedBanner({
              tone: 'success',
              text: `${match.full_name} is already checked in (${formatDate(match.checked_in_at, true)}).`,
            });
            return;
          }
          await performCheckIn(match, method, 'check_in');
          return;
        }
        if (pinMatches.length > 1) {
          setPinCandidates(pinMatches);
          setLastScannedBanner({
            tone: 'error',
            text: `PIN ${digits} matches ${pinMatches.length} events. Select the exact event and delegate below to check in.`,
          });
          return;
        }
        if (selectedEventId) {
          const crossMatches = attendees.filter((a) => a.checkin_pin === digits);
          if (crossMatches.length > 0) {
            setPinCandidates(crossMatches);
            setLastScannedBanner({
              tone: 'error',
              text: `PIN ${digits} belongs to another event. Confirm the delegate below if you intend to check them in.`,
            });
            return;
          }
        }
      }

      setLastScannedBanner({
        tone: 'error',
        text: `No delegate ticket matched QR code or 6-digit PIN "${code}".`,
      });
    },
    [attendees, canCheckIn, notify, performCheckIn, regMap, selectedEventId]
  );

  // Store latest QR decode callback in a ref so Html5Qrcode.start() never uses stale closures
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
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser context (HTTPS required). Use manual QR lookup below.'
      );
      return;
    }

    try {
      await stopCamera();
      setCameraActive(true);
      await new Promise((resolve) => setTimeout(resolve, 60));
      const scanner = new Html5Qrcode(scannerElementId);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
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
          void handleQrDecodedRef.current(cleaned, 'qr_scan').finally(() => {
            inFlightScanRef.current.delete(key);
          });
        },
        () => {
          // Ignore per-frame non-match noise
        }
      );
    } catch (err) {
      setCameraActive(false);
      scannerRef.current = null;
      setCameraError(
        err instanceof Error
          ? `Camera unavailable: ${err.message}. Use manual QR ticket lookup below.`
          : 'Unable to access camera. Check permissions or use manual QR lookup.'
      );
    }
  };

  // --- Badge Template CRUD ---
  const openCreateBadgeTemplate = () => {
    if (!canManageBadges) {
      notify('error', 'You do not have permission to create badge templates.');
      return;
    }
    setBadgeForm(EMPTY_BADGE_FORM);
    setBadgeModalOpen(true);
  };

  const openEditBadgeTemplate = (tpl: BadgeTemplateRow) => {
    if (!canManageBadges) {
      notify('error', 'You do not have permission to edit badge templates.');
      return;
    }
    const presetKey = (
      tpl.preset_standard && tpl.preset_standard in BADGE_PRESET_STANDARDS
        ? tpl.preset_standard
        : 'conference_90x125'
    ) as BadgePresetStandard;
    const printMode = (
      tpl.print_mode === 'thermal_single' ||
      tpl.print_mode === 'pvc_direct' ||
      tpl.print_mode === 'a4_sheet_cropmarks'
        ? tpl.print_mode
        : BADGE_PRESET_STANDARDS[presetKey].recommendedPrintMode
    ) as BadgePrintMode;
    setBadgeForm({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description ?? '',
      preset_standard: presetKey,
      print_mode: printMode,
      event_type: tpl.event_type ?? 'all',
      orientation: tpl.orientation,
      width_mm: Number(tpl.width_mm ?? BADGE_PRESET_STANDARDS[presetKey].widthMm),
      height_mm: Number(tpl.height_mm ?? BADGE_PRESET_STANDARDS[presetKey].heightMm),
      primary_color: tpl.primary_color || '#0C6460',
      accent_color: tpl.accent_color || '#B45309',
      background_color: tpl.background_color || '#FFFFFF',
      logo_url: tpl.logo_url ?? '',
      show_qr: tpl.show_qr,
      show_photo: tpl.show_photo,
      show_organization: tpl.show_organization,
      show_role_ribbon: tpl.show_role_ribbon,
      show_role_band: tpl.show_role_band ?? tpl.show_role_ribbon,
      show_checkin_pin: tpl.show_checkin_pin ?? true,
      show_sponsors_strip: tpl.show_sponsors_strip ?? false,
      show_lanyard_slot: tpl.show_lanyard_slot ?? true,
      is_default: tpl.is_default,
    });
    setBadgeModalOpen(true);
  };

  const handleSaveBadgeTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageBadges) {
      notify('error', 'You do not have permission to save badge templates.');
      return;
    }
    if (!badgeForm.name.trim()) return;
    setSaving(true);
    const previousDefaultId =
      badgeTemplates.find((b) => b.is_default && b.id !== badgeForm.id)?.id ?? null;
    let clearedPreviousDefault = false;
    try {
      if (badgeForm.is_default && previousDefaultId) {
        const clearQuery = supabase
          .from('badge_templates')
          .update({ is_default: false })
          .eq('is_default', true);
        const { error: clearErr } = badgeForm.id
          ? await clearQuery.neq('id', badgeForm.id)
          : await clearQuery;
        if (clearErr) throw clearErr;
        clearedPreviousDefault = true;
      }

      const presetSpec = BADGE_PRESET_STANDARDS[badgeForm.preset_standard];
      const payload = {
        name: badgeForm.name.trim(),
        description: badgeForm.description.trim() || null,
        preset_standard: badgeForm.preset_standard,
        print_mode: badgeForm.print_mode,
        event_type: badgeForm.event_type || 'all',
        orientation:
          badgeForm.preset_standard === 'custom' ? badgeForm.orientation : presetSpec.orientation,
        width_mm:
          badgeForm.preset_standard === 'custom'
            ? Number(badgeForm.width_mm) || 90
            : presetSpec.widthMm,
        height_mm:
          badgeForm.preset_standard === 'custom'
            ? Number(badgeForm.height_mm) || 125
            : presetSpec.heightMm,
        primary_color: badgeForm.primary_color,
        accent_color: badgeForm.accent_color,
        background_color: badgeForm.background_color,
        logo_url: badgeForm.logo_url.trim() || null,
        show_qr: badgeForm.show_qr,
        show_photo: badgeForm.show_photo,
        show_organization: badgeForm.show_organization,
        show_role_ribbon: badgeForm.show_role_band,
        show_role_band: badgeForm.show_role_band,
        show_checkin_pin: badgeForm.show_checkin_pin,
        show_sponsors_strip: badgeForm.show_sponsors_strip,
        show_lanyard_slot: badgeForm.show_lanyard_slot,
        is_default: badgeForm.is_default,
      };

      if (badgeForm.id) {
        const { error } = await supabase
          .from('badge_templates')
          .update(payload)
          .eq('id', badgeForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'badge_template.update',
          entityType: 'badge_templates',
          entityId: badgeForm.id,
          summary: `Updated physical badge template "${payload.name}"`,
        });
      } else {
        const { data, error } = await supabase
          .from('badge_templates')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        setActiveBadgeTemplateId(data.id);
        await logAudit(actor, {
          action: 'badge_template.create',
          entityType: 'badge_templates',
          entityId: data.id,
          summary: `Created physical badge template "${payload.name}"`,
        });
      }

      notify('success', `Saved badge template "${payload.name}".`);
      setBadgeModalOpen(false);
      await loadAll({ silent: true });
    } catch (err) {
      if (clearedPreviousDefault && previousDefaultId) {
        await supabase
          .from('badge_templates')
          .update({ is_default: true })
          .eq('id', previousDefaultId);
      }
      notify('error', err instanceof Error ? err.message : 'Unable to save badge template.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefaultBadgeTemplate = async (tpl: BadgeTemplateRow) => {
    if (!canManageBadges) {
      notify('error', 'You do not have permission to update badge templates.');
      return;
    }
    if (tpl.is_default) return;
    setSaving(true);
    const previousDefaultId = badgeTemplates.find((b) => b.is_default && b.id !== tpl.id)?.id ?? null;
    let clearedPreviousDefault = false;
    try {
      if (previousDefaultId) {
        const { error: clearErr } = await supabase
          .from('badge_templates')
          .update({ is_default: false })
          .eq('is_default', true)
          .neq('id', tpl.id);
        if (clearErr) throw clearErr;
        clearedPreviousDefault = true;
      }
      const { error } = await supabase
        .from('badge_templates')
        .update({ is_default: true })
        .eq('id', tpl.id);
      if (error) throw error;
      await logAudit(actor, {
        action: 'badge_template.set_default',
        entityType: 'badge_templates',
        entityId: tpl.id,
        summary: `Set "${tpl.name}" as default physical badge template`,
      });
      notify('success', `"${tpl.name}" is now the default badge template.`);
      await loadAll({ silent: true });
    } catch (err) {
      if (clearedPreviousDefault && previousDefaultId) {
        await supabase
          .from('badge_templates')
          .update({ is_default: true })
          .eq('id', previousDefaultId);
      }
      notify('error', err instanceof Error ? err.message : 'Unable to update default template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBadgeTemplate = async () => {
    if (!canManageBadges) {
      notify('error', 'You do not have permission to delete badge templates.');
      return;
    }
    if (!deleteBadgeTarget) return;
    if (deleteBadgeTarget.is_default) {
      notify(
        'error',
        'Cannot delete the active default badge template. Assign another template as default first.'
      );
      return;
    }
    setSaving(true);
    try {
      const { data: deleted, error } = await supabase
        .from('badge_templates')
        .delete()
        .eq('id', deleteBadgeTarget.id)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'Badge template could not be deleted. Your role may lack permission or the template was already removed.'
        );
      }
      await logAudit(actor, {
        action: 'badge_template.delete',
        entityType: 'badge_templates',
        entityId: deleteBadgeTarget.id,
        summary: `Deleted badge template "${deleteBadgeTarget.name}"`,
      });
      notify('success', `Deleted badge template "${deleteBadgeTarget.name}".`);
      setDeleteBadgeTarget(null);
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  // --- Walk-In / Manual Delegate Registration (via create_event_registration RPC) ---
  const openWalkInEvents = useMemo(
    () => events.filter((ev) => ev.status === 'registration_open' || ev.status === 'published'),
    [events]
  );

  const openWalkInModal = () => {
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to register walk-in delegates.');
      return;
    }
    const preferredEvent = openWalkInEvents[0] ?? events[0];
    setWalkInForm({
      ...EMPTY_WALKIN_FORM,
      event_id: preferredEvent?.id ?? '',
      attendance_mode: preferredEvent?.delivery_mode === 'virtual' ? 'virtual' : 'in_person',
    });
    setWalkInAttendees([]);
    setWalkInResult(null);
    setWalkInOpen(true);
  };

  const selectedWalkInEvent = useMemo(
    () => events.find((e) => e.id === walkInForm.event_id) ?? null,
    [events, walkInForm.event_id]
  );

  const walkInFeeEstimate = useMemo(() => {
    if (!selectedWalkInEvent) {
      return {
        count: 1,
        unit: 0,
        discount: 0,
        total: 0,
        currency: 'GHS',
        earlyBird: false,
        complimentary: false,
      };
    }
    const count =
      walkInForm.booking_type === 'group' && walkInAttendees.length > 0
        ? walkInAttendees.length
        : 1;
    const currency = selectedWalkInEvent.currency || 'GHS';
    if (selectedWalkInEvent.require_payment === false) {
      return {
        count,
        unit: 0,
        discount: 0,
        total: 0,
        currency,
        earlyBird: false,
        complimentary: true,
      };
    }
    const nowMs = Date.now();
    const earlyBird =
      selectedWalkInEvent.early_bird_price !== null &&
      Boolean(selectedWalkInEvent.early_bird_deadline) &&
      nowMs <= new Date(selectedWalkInEvent.early_bird_deadline!).getTime();
    const unit = earlyBird
      ? Number(selectedWalkInEvent.early_bird_price ?? 0)
      : Number(selectedWalkInEvent.regular_price ?? 0);
    const subtotal = Math.round(unit * count * 100) / 100;
    const discount =
      count >= (selectedWalkInEvent.group_discount_min_qty ?? 3) &&
      Number(selectedWalkInEvent.group_discount_percent ?? 0) > 0
        ? Math.round(subtotal * (Number(selectedWalkInEvent.group_discount_percent) / 100) * 100) /
          100
        : 0;
    return {
      count,
      unit,
      discount,
      total: Math.max(subtotal - discount, 0),
      currency,
      earlyBird,
      complimentary: false,
    };
  }, [selectedWalkInEvent, walkInForm.booking_type, walkInAttendees.length]);

  const handleSubmitWalkIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to register walk-in delegates.');
      return;
    }
    if (
      !walkInForm.event_id ||
      !walkInForm.primary_contact_name.trim() ||
      !walkInForm.primary_contact_email.trim() ||
      !walkInForm.primary_contact_phone.trim()
    ) {
      notify('error', 'Event, primary contact name, email, and phone are required.');
      return;
    }

    setWalkInSubmitting(true);
    try {
      const normalizedRoster =
        walkInForm.booking_type === 'group' && walkInAttendees.length > 0
          ? walkInAttendees
              .filter((a) => a.full_name.trim())
              .map((a) => ({
                full_name: a.full_name.trim(),
                email: a.email.trim().toLowerCase() || walkInForm.primary_contact_email.trim().toLowerCase(),
                phone: a.phone.trim() || walkInForm.primary_contact_phone.trim(),
                organization: a.organization.trim() || walkInForm.organization.trim() || null,
                job_title: a.job_title.trim() || walkInForm.job_title.trim() || null,
                dietary_requirements: a.dietary_requirements.trim() || null,
              }))
          : [
              {
                full_name: walkInForm.primary_contact_name.trim(),
                email: walkInForm.primary_contact_email.trim().toLowerCase(),
                phone: walkInForm.primary_contact_phone.trim(),
                organization: walkInForm.organization.trim() || null,
                job_title: walkInForm.job_title.trim() || null,
              },
            ];

      const { data: rpcData, error: rpcError } = await supabase.rpc('create_event_registration', {
        p_event_id: walkInForm.event_id,
        p_booking_type: normalizedRoster.length > 1 ? 'group' : 'individual',
        p_primary_contact_name: walkInForm.primary_contact_name.trim(),
        p_primary_contact_email: walkInForm.primary_contact_email.trim().toLowerCase(),
        p_primary_contact_phone: walkInForm.primary_contact_phone.trim(),
        p_organization: walkInForm.organization.trim() || null,
        p_job_title: walkInForm.job_title.trim() || null,
        p_attendance_mode: walkInForm.attendance_mode,
        p_marketing_opt_in: walkInForm.marketing_opt_in,
        p_sms_opt_in: walkInForm.sms_opt_in,
        p_notes: walkInForm.notes.trim() || 'Registered via Admin Front Desk',
        p_attendees: normalizedRoster as unknown as Json,
      });

      if (rpcError || !rpcData) {
        throw new Error(rpcError?.message || 'Unable to create walk-in registration.');
      }

      const result = rpcData as unknown as WalkInRegistrationResult;
      const warnings: string[] = [];

      // Optional front-desk immediate settlement (Paid / Waived) with explicit error checking
      if (walkInForm.initial_payment_status !== 'pending') {
        const { error: settleErr } = await supabase
          .from('event_registrations')
          .update({
            payment_status: walkInForm.initial_payment_status,
            status: 'confirmed',
            payment_provider: 'front_desk',
            payment_reference: walkInForm.payment_reference.trim() || `DESK-${result.registration_code}`,
          })
          .eq('id', result.registration_id);
        if (settleErr) {
          warnings.push(`Desk settlement update failed: ${settleErr.message}`);
        } else {
          result.payment_status = walkInForm.initial_payment_status;
          result.status = 'confirmed';
        }
      }

      // Optional immediate walk-in check-in on arrival (sequential & atomic with explicit error checks)
      if (walkInForm.check_in_immediately && canCheckIn) {
        const { data: createdAtts, error: fetchAttErr } = await supabase
          .from('registration_attendees')
          .select('id, event_id')
          .eq('registration_id', result.registration_id);
        if (fetchAttErr) {
          warnings.push(`Immediate check-in lookup failed: ${fetchAttErr.message}`);
        } else if (createdAtts && createdAtts.length > 0) {
          const nowIso = new Date().toISOString();
          const attIds = createdAtts.map((a) => a.id);
          const { error: attUpdErr } = await supabase
            .from('registration_attendees')
            .update({ checked_in: true, checked_in_at: nowIso })
            .in('id', attIds);
          if (attUpdErr) {
            warnings.push(`Immediate check-in update failed: ${attUpdErr.message}`);
          } else {
            const { error: logInsErr } = await supabase.from('attendance_logs').insert(
              createdAtts.map((a) => ({
                event_id: a.event_id,
                attendee_id: a.id,
                session_label: sessionLabel.trim() || 'Front Desk Walk-In',
                action: 'check_in' as const,
                method: 'manual' as const,
                scanned_by: actor.id,
                recorded_at: nowIso,
              }))
            );
            if (logInsErr) {
              await supabase
                .from('registration_attendees')
                .update({ checked_in: false, checked_in_at: null })
                .in('id', attIds);
              warnings.push(`Immediate check-in log failed: ${logInsErr.message}`);
            }
          }
        }
      }

      await logAudit(actor, {
        action: 'event_registration.walk_in_create',
        entityType: 'event_registrations',
        entityId: result.registration_id,
        summary: `Registered walk-in/manual booking ${result.registration_code} for ${walkInForm.primary_contact_name.trim()} (${result.participant_count} seat(s), ${result.payment_status})`,
        metadata: {
          registration_code: result.registration_code,
          invoice_number: result.invoice_number,
          participant_count: result.participant_count,
          payment_status: result.payment_status,
          checked_in_immediately: walkInForm.check_in_immediately && canCheckIn,
          warnings,
        },
      });

      setWalkInResult(result);
      if (warnings.length > 0) {
        notify(
          'error',
          `Created ${result.registration_code}, but encountered issue(s): ${warnings.join(' | ')}`
        );
      } else {
        notify(
          'success',
          `Created registration ${result.registration_code} (${result.invoice_number}).`
        );
      }
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Walk-in registration failed.');
    } finally {
      setWalkInSubmitting(false);
    }
  };

  // --- Cancel / Delete Registrations (Single & Bulk with ConfirmDialog + logAudit) ---
  const handleConfirmRegMutation = async () => {
    if (!regConfirmState || regConfirmState.rows.length === 0) return;
    if (regConfirmState.action === 'cancel' && !canManageRegistrations) {
      notify('error', 'You do not have permission to cancel registrations.');
      return;
    }
    if (regConfirmState.action === 'delete' && !canManageEvents) {
      notify('error', 'You do not have permission to delete registrations.');
      return;
    }
    setMutatingRegs(true);
    try {
      const ids = regConfirmState.rows.map((r) => r.id);
      const isBulk = ids.length > 1;
      const codes = regConfirmState.rows.map((r) => r.registration_code);

      if (regConfirmState.action === 'cancel') {
        const { error } = await supabase
          .from('event_registrations')
          .update({ status: 'cancelled' })
          .in('id', ids);
        if (error) throw error;
        await logAudit(actor, {
          action: isBulk ? 'event_registrations.bulk_cancel' : 'event_registration.cancel',
          entityType: 'event_registrations',
          entityId: isBulk ? null : ids[0],
          summary: isBulk
            ? `Cancelled ${ids.length} registration(s)`
            : `Cancelled registration ${codes[0]}`,
          metadata: { count: ids.length, registration_codes: codes },
        });
        notify(
          'success',
          isBulk ? `Cancelled ${ids.length} registration(s).` : `Cancelled registration ${codes[0]}.`
        );
        if (activeReg && ids.includes(activeReg.id)) {
          setActiveReg({ ...activeReg, status: 'cancelled' });
          setOverrideRegStatus('cancelled');
        }
      } else {
        const { data: deleted, error } = await supabase
          .from('event_registrations')
          .delete()
          .in('id', ids)
          .select('id, registration_code');
        if (error) throw error;
        if (!deleted || deleted.length === 0) {
          throw new Error(
            'No registrations were deleted. Your role may lack delete permission or the record was already removed.'
          );
        }
        const deletedIds = deleted.map((d) => d.id);
        const deletedCodes = deleted.map((d) => d.registration_code);
        const deletedBulk = deletedIds.length > 1;
        await logAudit(actor, {
          action: deletedBulk ? 'event_registrations.bulk_delete' : 'event_registration.delete',
          entityType: 'event_registrations',
          entityId: deletedBulk ? null : deletedIds[0],
          summary: deletedBulk
            ? `Permanently deleted ${deletedIds.length} registration(s)`
            : `Permanently deleted registration ${deletedCodes[0]}`,
          metadata: { count: deletedIds.length, registration_codes: deletedCodes },
        });
        notify(
          'success',
          deletedBulk
            ? `Deleted ${deletedIds.length} registration(s).`
            : `Deleted registration ${deletedCodes[0]}.`
        );
        if (activeReg && deletedIds.includes(activeReg.id)) {
          setActiveReg(null);
        }
      }

      regConfirmState.clearSelection?.();
      setRegConfirmState(null);
      await loadAll({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update registration(s).');
    } finally {
      setMutatingRegs(false);
    }
  };

  // --- Undo Check-In Confirmation ---
  const handleConfirmUndoCheckIn = async () => {
    if (!undoCheckInTarget) return;
    setUndoingCheckIn(true);
    await performCheckIn(undoCheckInTarget, 'manual', 'check_out');
    setUndoingCheckIn(false);
    setUndoCheckInTarget(null);
  };

  // --- Official Invoices & Reconciliation ---
  const fetchRegistrationInvoice = useCallback(
    async (
      registrationId: string,
      fallbackRegCode?: string | null
    ): Promise<{ invoice: InvoiceRecord | null; error?: string }> => {
      const res = await callAdminApi<{ invoice?: Record<string, unknown> }>('/api/invoices', {
        action: 'get',
        registration_id: registrationId,
      });
      if (!res.ok || !res.data?.invoice) {
        return {
          invoice: null,
          error: res.error || 'Unable to load invoice for this registration.',
        };
      }
      return { invoice: normalizeApiInvoice(res.data.invoice, fallbackRegCode) };
    },
    []
  );

  useEffect(() => {
    if (!activeReg) {
      setActiveRegInvoice(null);
      setLoadingRegInvoice(false);
      return;
    }
    let cancelled = false;
    setLoadingRegInvoice(true);
    void fetchRegistrationInvoice(activeReg.id, activeReg.registration_code).then(
      ({ invoice }) => {
        if (cancelled) return;
        setActiveRegInvoice(invoice);
        if (invoice) {
          const st = invoice.status as InvoiceStatus;
          if (
            st === 'draft' ||
            st === 'issued' ||
            st === 'paid' ||
            st === 'partially_paid' ||
            st === 'overdue' ||
            st === 'void'
          ) {
            setInvoiceStatusDraft(st);
          }
        }
        setLoadingRegInvoice(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activeReg, fetchRegistrationInvoice]);

  const openInvoiceForRegistration = async (reg: {
    id: string;
    registration_code?: string | null;
  }) => {
    setInvoiceModalOpen(true);
    setInvoiceLoading(true);
    setInvoiceError(null);
    setInvoiceEmailStatus(null);
    setActiveInvoice(null);
    const { invoice, error } = await fetchRegistrationInvoice(reg.id, reg.registration_code);
    setInvoiceLoading(false);
    if (error || !invoice) {
      setInvoiceError(error || 'Invoice could not be generated.');
      return;
    }
    setActiveInvoice(invoice);
    if (activeReg && activeReg.id === reg.id) {
      setActiveRegInvoice(invoice);
    }
  };

  const handleEmailInvoice = async (invoiceId?: string, registrationId?: string) => {
    if (!canManageRegistrations) {
      notify('error', 'You do not have permission to email official invoices.');
      return;
    }
    setEmailingInvoice(true);
    setInvoiceEmailStatus(null);
    const res = await callAdminApi<{ invoice_number?: string; recipient?: string }>(
      '/api/notifications',
      {
        action: 'send_invoice_email',
        ...(invoiceId ? { invoice_id: invoiceId } : {}),
        ...(registrationId ? { registration_id: registrationId } : {}),
      }
    );
    setEmailingInvoice(false);
    if (!res.ok) {
      const msg = res.error || 'Unable to dispatch official invoice email.';
      setInvoiceEmailStatus(msg);
      notify('error', msg);
      return;
    }
    const label = res.data?.invoice_number || activeInvoice?.invoice_number || 'invoice';
    const recipient = res.data?.recipient || activeInvoice?.bill_to_email || 'billing contact';
    const successText = `Official invoice ${label} emailed to ${recipient}.`;
    setInvoiceEmailStatus(successText);
    notify('success', successText);
    await logAudit(actor, {
      action: 'invoice.email_sent',
      entityType: 'invoices',
      entityId: invoiceId ?? registrationId ?? null,
      summary: successText,
    });
  };

  const handleReconcileInvoiceStatus = async () => {
    if (!canManageRegistrations || !activeRegInvoice?.id) return;
    setReconcilingInvoice(true);
    const res = await callAdminApi<{ invoice?: Record<string, unknown> }>('/api/invoices', {
      action: 'update_status',
      invoice_id: activeRegInvoice.id,
      status: invoiceStatusDraft,
    });
    setReconcilingInvoice(false);
    if (!res.ok || !res.data?.invoice) {
      notify('error', res.error || 'Unable to reconcile invoice status.');
      return;
    }
    const updated = normalizeApiInvoice(res.data.invoice, activeReg?.registration_code);
    setActiveRegInvoice(updated);
    if (activeInvoice?.id === updated.id) {
      setActiveInvoice(updated);
    }
    if (activeReg) {
      const mappedPayment: PaymentStatus =
        invoiceStatusDraft === 'paid'
          ? 'paid'
          : invoiceStatusDraft === 'partially_paid'
            ? 'partially_paid'
            : invoiceStatusDraft === 'void'
              ? 'failed'
              : 'pending';
      setOverridePaymentStatus(mappedPayment);
      setActiveReg((prev) =>
        prev
          ? {
              ...prev,
              payment_status: mappedPayment,
              status: invoiceStatusDraft === 'paid' ? 'confirmed' : prev.status,
            }
          : null
      );
    }
    notify(
      'success',
      `Invoice ${updated.invoice_number} reconciled to ${formatStatusLabel(invoiceStatusDraft)}.`
    );
    await loadAll({ silent: true });
  };

  // --- Batch Print Physical Badges ---
  const activeBadgeTemplate =
    badgeTemplates.find((b) => b.id === activeBadgeTemplateId) ?? badgeTemplates[0] ?? null;

  const activeBadgeConfig = useMemo<BadgeTemplateConfig | null>(
    () => (activeBadgeTemplate ? toBadgeTemplateConfig(activeBadgeTemplate) : null),
    [activeBadgeTemplate]
  );

  const activeBadgeDims = useMemo(
    () => (activeBadgeConfig ? resolveBadgeDimensions(activeBadgeConfig) : null),
    [activeBadgeConfig]
  );

  const activeBadgeA4Grid = useMemo(
    () =>
      activeBadgeDims
        ? computeA4GridLayout(activeBadgeDims.widthMm, activeBadgeDims.heightMm)
        : null,
    [activeBadgeDims]
  );

  const activeSponsors = useMemo<BadgeSponsorLogo[]>(() => {
    const targetEventId =
      printAttendees[0]?.event_id || selectedEventId || activeReg?.event_id || null;
    const filtered = partnersSponsors
      .filter(
        (p) =>
          p.is_published &&
          Boolean(p.logo_url) &&
          ((Boolean(targetEventId) && p.event_id === targetEventId) ||
            (p.show_on_event_badges === true &&
              (!p.event_id || !targetEventId || p.event_id === targetEventId)))
      )
      .sort((a, b) => {
        const aEventMatch = Boolean(targetEventId && a.event_id === targetEventId) ? 0 : 1;
        const bEventMatch = Boolean(targetEventId && b.event_id === targetEventId) ? 0 : 1;
        if (aEventMatch !== bEventMatch) return aEventMatch - bEventMatch;
        const aBadgeFlag = a.show_on_event_badges === true ? 0 : 1;
        const bBadgeFlag = b.show_on_event_badges === true ? 0 : 1;
        if (aBadgeFlag !== bBadgeFlag) return aBadgeFlag - bBadgeFlag;
        return (a.display_order ?? 0) - (b.display_order ?? 0);
      });
    return filtered.slice(0, 6).map((p) => ({ name: p.name, logo_url: p.logo_url }));
  }, [partnersSponsors, printAttendees, selectedEventId, activeReg]);

  const openBadgePrintSheet = async (targetAttendees: AttendeeRow[]) => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to print delegate badges.');
      return;
    }
    if (targetAttendees.length === 0) {
      notify('info', 'Select at least one delegate to print physical badges.');
      return;
    }

    const qrEntries: Record<string, string> = {};
    for (const att of targetAttendees) {
      try {
        qrEntries[att.ticket_qr_code] = await QRCode.toDataURL(att.ticket_qr_code, {
          width: 220,
          margin: 1,
          color: { dark: '#022c22', light: '#ffffff' },
        });
      } catch {
        qrEntries[att.ticket_qr_code] = '';
      }
    }

    const tplMode = activeBadgeTemplate?.print_mode;
    if (
      tplMode === 'thermal_single' ||
      tplMode === 'pvc_direct' ||
      tplMode === 'a4_sheet_cropmarks'
    ) {
      setPrintOutputMode(tplMode);
    } else if (activeBadgeDims) {
      setPrintOutputMode(activeBadgeDims.preset.recommendedPrintMode);
    }

    setPrintQrMap(qrEntries);
    setPrintAttendees(targetAttendees);
    setPrintModalOpen(true);
  };

  const handlePrintNow = async () => {
    if (!canCheckIn) {
      notify('error', 'You do not have permission to print delegate badges.');
      return;
    }
    if (!activeBadgeConfig) {
      notify('error', 'Select or create a badge template before printing.');
      return;
    }
    const ids = printAttendees.map((a) => a.id);
    triggerBadgePrint(BADGE_PRINT_SHEET_ID, activeBadgeConfig, printOutputMode);
    if (ids.length > 0) {
      const { error: printErr } = await supabase
        .from('registration_attendees')
        .update({ badge_printed: true, badge_printed_at: new Date().toISOString() })
        .in('id', ids);
      if (printErr) {
        notify(
          'error',
          `Print dialog opened, but failed to mark ${ids.length} badge(s) as printed: ${printErr.message}`
        );
        return;
      }
      await logAudit(actor, {
        action: 'badges.batch_print',
        entityType: 'registration_attendees',
        summary: `Batch printed ${ids.length} physical delegate name badge(s) (${printOutputMode})`,
        metadata: {
          count: ids.length,
          attendee_ids: ids,
          print_mode: printOutputMode,
          preset_standard: activeBadgeConfig.preset_standard ?? 'conference_90x125',
        },
      });
      await loadAll({ silent: true });
    }
  };

  const selectedEventAttendees = useMemo(() => {
    const list = selectedEventId
      ? attendees.filter((a) => a.event_id === selectedEventId)
      : attendees;
    const q = manualQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) =>
      `${a.full_name} ${a.email ?? ''} ${a.organization ?? ''} ${a.ticket_qr_code} ${a.checkin_pin}`
        .toLowerCase()
        .includes(q)
    );
  }, [attendees, selectedEventId, manualQuery]);

  const selectedRosterCount = useMemo(
    () => selectedEventAttendees.filter((a) => selectedAttendeeIds.has(a.id)).length,
    [selectedEventAttendees, selectedAttendeeIds]
  );

  const eventStats = useMemo(() => {
    const list = selectedEventId
      ? attendees.filter((a) => a.event_id === selectedEventId)
      : attendees;
    const checked = list.filter((a) => a.checked_in).length;
    const printed = list.filter((a) => a.badge_printed).length;
    return { total: list.length, checked, printed };
  }, [attendees, selectedEventId]);

  const toggleAttendeeSelection = (id: string) => {
    setSelectedAttendeeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectUncheckedAttendees = () => {
    const uncheckedIds = selectedEventAttendees
      .filter((a) => !a.checked_in && regMap.get(a.registration_id)?.status !== 'cancelled')
      .map((a) => a.id);
    setSelectedAttendeeIds(new Set(uncheckedIds));
  };

  // --- Events Table Columns & Bulk Actions ---
  const eventColumns: TableColumn<EventRow>[] = [
    {
      key: 'title',
      label: 'Event / Cohort',
      sortable: true,
      isRowHeader: true,
      render: (ev) => (
        <div className="max-w-[230px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={ev.title}>
            {ev.title}
          </p>
          <p className="text-xs text-slate-600 truncate tabular-nums">
            {formatDate(ev.start_date)} · {ev.location_name || formatStatusLabel(ev.delivery_mode)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      className: 'px-3',
      render: (ev) => (
        <AdminStatusPill
          label={formatStatusLabel(ev.status)}
          tone={EVENT_STATUS_TONES[ev.status]}
          dot={ev.status === 'registration_open'}
        />
      ),
    },
    {
      key: 'registered_count',
      label: 'Seats',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'px-3',
      render: (ev) =>
        `${formatNumber(ev.registered_count)} / ${ev.capacity ? formatNumber(ev.capacity) : 'Open'}`,
    },
    {
      key: 'regular_price',
      label: 'Pricing & Group Tier',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'px-3',
      exportValue: (ev) => {
        const payModeLabel = PAYMENT_MODE_META[getEventPaymentMode(ev)].label;
        if (!ev.require_payment) {
          return `Complimentary | ${payModeLabel}`;
        }
        const reg = formatCurrency(ev.regular_price ?? 0, ev.currency);
        const eb =
          ev.early_bird_price !== null
            ? ` | Early Bird: ${formatCurrency(ev.early_bird_price, ev.currency)}`
            : '';
        const grp =
          ev.group_discount_percent > 0
            ? ` | Group: ${ev.group_discount_min_qty}+ seats (${ev.group_discount_percent}% off)`
            : '';
        return `${reg}${eb}${grp} | ${payModeLabel}`;
      },
      render: (ev) => {
        const payMeta = PAYMENT_MODE_META[getEventPaymentMode(ev)];
        return (
          <div className="tabular-nums whitespace-nowrap">
            {ev.require_payment ? (
              <>
                <p className="font-semibold text-slate-900">
                  {formatCurrency(ev.regular_price ?? 0, ev.currency)}
                </p>
                {ev.early_bird_price !== null && (
                  <p className="text-xs text-[#0C6460]">
                    EB: {formatCurrency(ev.early_bird_price, ev.currency)}
                  </p>
                )}
                {ev.group_discount_percent > 0 && (
                  <p className="text-[11px] text-slate-600">
                    {ev.group_discount_min_qty}+ seats · {ev.group_discount_percent}% off
                  </p>
                )}
              </>
            ) : (
              <p className="font-semibold text-emerald-800">Complimentary</p>
            )}
            <div className="mt-1 flex justify-end">
              <AdminStatusPill label={payMeta.label} tone={payMeta.tone} />
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (ev) => {
        const icsPath = buildSingleEventIcsPath(ev);
        const fullIcsUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}${icsPath}`
            : `https://tslsustainability.com${icsPath}`;
        const copyId = `ics-${ev.id}`;
        return (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => void downloadEventIcs(ev)}
              aria-label={`Download .ics calendar file for ${ev.title}`}
              title="Download .ics"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <CalendarPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void copyText(copyId, fullIcsUrl, `${ev.slug} .ics link`)}
              aria-label={`Copy .ics calendar link for ${ev.title}`}
              title="Copy event .ics link"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {copiedKey === copyId ? (
                <Check className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Link2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            {canManageEvents && (
              <>
                <button
                  type="button"
                  onClick={() => openEditEvent(ev)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteEventTarget(ev)}
                  aria-label={`Delete event ${ev.title}`}
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  const eventBulkActions: BulkAction<EventRow>[] = [
    {
      label: 'Open Registration',
      variant: 'primary',
      icon: <CalendarCheck2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) =>
        handleBulkEventStatus(rows, 'registration_open', 'Opened registration', clear),
    },
    {
      label: 'Mark Draft',
      variant: 'default',
      icon: <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkEventStatus(rows, 'draft', 'Marked as draft', clear),
    },
    {
      label: 'Mark Completed',
      variant: 'default',
      icon: <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) =>
        handleBulkEventStatus(rows, 'completed', 'Marked as completed', clear),
    },
  ];

  // --- Registrations Table Columns & Bulk Actions ---
  const regColumns: TableColumn<RegistrationRow>[] = [
    {
      key: 'registration_code',
      label: 'Code & Primary Contact',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[205px] min-w-0">
          <p className="font-mono text-xs font-bold text-[#0C6460]" translate="no">
            {r.registration_code}
          </p>
          <p className="font-semibold text-slate-900 truncate" title={r.primary_contact_name}>
            {r.primary_contact_name}
          </p>
          <p className="text-xs text-slate-600 truncate" title={r.primary_contact_email}>
            {r.organization ? `${r.organization} · ` : ''}
            {r.primary_contact_email}
          </p>
        </div>
      ),
    },
    {
      key: 'event_id',
      label: 'Event',
      sortable: true,
      className: 'px-3',
      sortValue: (r) => eventTitleMap.get(r.event_id) ?? '',
      render: (r) => {
        const title = eventTitleMap.get(r.event_id) ?? 'Event';
        return (
          <span className="text-xs font-medium text-slate-800 block max-w-[165px] truncate" title={title}>
            {title}
          </span>
        );
      },
    },
    {
      key: 'total_amount',
      label: 'Amount & Seats',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'px-3',
      exportValue: (r) =>
        `${formatCurrency(r.total_amount ?? 0, r.currency)} | ${r.participant_count} (${r.booking_type})`,
      render: (r) => (
        <div className="tabular-nums whitespace-nowrap">
          <p className="font-semibold text-slate-900">
            {formatCurrency(r.total_amount ?? 0, r.currency)}
          </p>
          <p className="text-xs text-slate-600">
            {formatNumber(r.participant_count)} seat{r.participant_count === 1 ? '' : 's'} ·{' '}
            {formatStatusLabel(r.booking_type)}
          </p>
        </div>
      ),
    },
    {
      key: 'payment_status',
      label: 'Payment & Status',
      sortable: true,
      className: 'px-3',
      exportValue: (r) => `${r.payment_status} / ${r.status}`,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <AdminStatusPill
            label={formatStatusLabel(r.payment_status)}
            tone={PAYMENT_STATUS_TONES[r.payment_status]}
          />
          <AdminStatusPill
            label={formatStatusLabel(r.status)}
            tone={REGISTRATION_STATUS_TONES[r.status]}
          />
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Booked',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(r.created_at, true)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveReg(r);
              setOverridePaymentStatus(r.payment_status);
              setOverrideRegStatus(r.status);
            }}
            className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {canManageRegistrations ? 'Manage' : 'View'}
          </button>
          <button
            type="button"
            onClick={() => void openInvoiceForRegistration(r)}
            aria-label={`View or print official invoice for ${r.registration_code}`}
            title="View / Print Official Invoice"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#024526] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Receipt className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {canCheckIn && (
            <button
              type="button"
              onClick={() => {
                const list = attendees.filter((a) => a.registration_id === r.id);
                void openBadgePrintSheet(list);
              }}
              aria-label={`Print physical name badges for ${r.registration_code}`}
              title="Print delegate badges"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          {canManageEvents && (
            <button
              type="button"
              onClick={() => setRegConfirmState({ rows: [r], action: 'delete' })}
              aria-label={`Delete registration ${r.registration_code}`}
              title="Delete registration"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const registrationBulkActions: BulkAction<RegistrationRow>[] = [
    ...(canManageRegistrations
      ? ([
          {
            label: 'Mark Confirmed',
            variant: 'default',
            icon: <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: async (selectedRegs, clear) => {
              const ids = selectedRegs.map((r) => r.id);
              const { error } = await supabase
                .from('event_registrations')
                .update({ status: 'confirmed' })
                .in('id', ids);
              if (error) {
                notify('error', error.message);
                return;
              }
              await logAudit(actor, {
                action: 'event_registrations.bulk_confirm',
                entityType: 'event_registrations',
                summary: `Marked ${ids.length} registration(s) as confirmed`,
                metadata: { count: ids.length, registration_ids: ids },
              });
              notify('success', `Marked ${ids.length} registration(s) as confirmed.`);
              clear();
              await loadAll({ silent: true });
            },
          },
          {
            label: 'Mark Paid',
            variant: 'primary',
            icon: <Wallet className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: async (selectedRegs, clear) => {
              const ids = selectedRegs.map((r) => r.id);
              const { error } = await supabase
                .from('event_registrations')
                .update({ payment_status: 'paid', status: 'confirmed' })
                .in('id', ids);
              if (error) {
                notify('error', error.message);
                return;
              }
              await logAudit(actor, {
                action: 'event_registrations.bulk_mark_paid',
                entityType: 'event_registrations',
                summary: `Marked ${ids.length} registration(s) paid & confirmed`,
                metadata: { count: ids.length, registration_ids: ids },
              });
              notify('success', `Marked ${ids.length} registration(s) paid and confirmed.`);
              clear();
              await loadAll({ silent: true });
            },
          },
          {
            label: 'Send Email + .ics Invite',
            variant: 'primary',
            icon: <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: async (selectedRegs, clear) => {
              let sent = 0;
              let failed = 0;
              for (const reg of selectedRegs) {
                const res = await callAdminApi('/api/notifications', {
                  action: 'send_calendar_invite',
                  registration_id: reg.id,
                });
                if (res.ok) sent += 1;
                else failed += 1;
              }
              await logAudit(actor, {
                action: 'event_registrations.bulk_send_calendar_invite',
                entityType: 'event_registrations',
                summary: `Bulk sent confirmation email + .ics invite (${sent} sent, ${failed} failed)`,
                metadata: { sent, failed, registration_ids: selectedRegs.map((r) => r.id) },
              });
              if (failed === 0) {
                notify(
                  'success',
                  `Sent confirmation email and .ics invite to ${sent} registration(s).`
                );
                clear();
              } else {
                notify(
                  sent > 0 ? 'info' : 'error',
                  `Calendar invite dispatch completed: ${sent} sent, ${failed} failed.`
                );
              }
            },
          },
        ] as BulkAction<RegistrationRow>[])
      : []),
    ...(canCheckIn
      ? ([
          {
            label: 'Print Selected Badges',
            variant: 'default',
            icon: <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: async (selectedRegs) => {
              const regIds = new Set(selectedRegs.map((r) => r.id));
              const matched = attendees.filter((a) => regIds.has(a.registration_id));
              await openBadgePrintSheet(matched);
            },
          },
        ] as BulkAction<RegistrationRow>[])
      : []),
    ...(canManageRegistrations
      ? ([
          {
            label: 'Cancel Selected',
            variant: 'amber',
            icon: <Ban className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (selectedRegs, clear) => {
              setRegConfirmState({ rows: selectedRegs, action: 'cancel', clearSelection: clear });
            },
          },
        ] as BulkAction<RegistrationRow>[])
      : []),
    ...(canManageEvents
      ? ([
          {
            label: 'Delete Selected',
            variant: 'danger',
            icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (selectedRegs, clear) => {
              setRegConfirmState({ rows: selectedRegs, action: 'delete', clearSelection: clear });
            },
          },
        ] as BulkAction<RegistrationRow>[])
      : []),
  ];

  const attendeeMap = useMemo(() => new Map(attendees.map((a) => [a.id, a])), [attendees]);

  const enrichedAttendanceLogs: EnrichedAttendanceLog[] = useMemo(
    () =>
      attendanceLogs.map((log) => {
        const att = attendeeMap.get(log.attendee_id) ?? null;
        return {
          ...log,
          attendee_name: att?.full_name ?? `Delegate ${log.attendee_id.slice(0, 8)}`,
          attendee_org: att?.organization ?? 'Individual',
          ticket_qr_code: att?.ticket_qr_code ?? '—',
          attendee_checked_in: Boolean(att?.checked_in),
          attendee_row: att,
          event_title: eventTitleMap.get(log.event_id) ?? 'Event',
        };
      }),
    [attendanceLogs, attendeeMap, eventTitleMap]
  );

  const attendanceLogColumns: TableColumn<EnrichedAttendanceLog>[] = [
    {
      key: 'attendee_name',
      label: 'Delegate',
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="max-w-[210px] min-w-0">
          <p className="font-semibold text-slate-900 truncate">{row.attendee_name}</p>
          <p className="text-xs text-slate-600 truncate">
            {row.attendee_org} ·{' '}
            <span className="font-mono text-slate-700" translate="no">
              {row.ticket_qr_code}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'event_title',
      label: 'Event & Session',
      sortable: true,
      className: 'px-3',
      exportValue: (row) => `${row.event_title} — ${row.session_label}`,
      render: (row) => (
        <div className="max-w-[200px] min-w-0">
          <p className="text-xs font-semibold text-slate-800 truncate" title={row.event_title}>
            {row.event_title}
          </p>
          <p className="text-xs text-slate-600 truncate">{row.session_label}</p>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      sortable: true,
      className: 'px-3',
      render: (row) => (
        <AdminStatusPill
          label={row.action === 'check_in' ? 'Check In' : 'Check Out'}
          tone={row.action === 'check_in' ? 'emerald' : 'slate'}
          dot={row.action === 'check_in'}
        />
      ),
    },
    {
      key: 'method',
      label: 'Method',
      sortable: true,
      className: 'px-3',
      render: (row) => (
        <AdminStatusPill
          label={row.method === 'qr_scan' ? 'QR Scan' : 'Manual'}
          tone={row.method === 'qr_scan' ? 'teal' : 'sky'}
        />
      ),
    },
    {
      key: 'recorded_at',
      label: 'Recorded At',
      sortable: true,
      className: 'px-3',
      render: (row) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(row.recorded_at, true)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (row) =>
        canCheckIn && row.action === 'check_in' && row.attendee_row && row.attendee_checked_in ? (
          <button
            type="button"
            onClick={() => setUndoCheckInTarget(row.attendee_row)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Undo Check-In
          </button>
        ) : (
          <span className="text-xs text-slate-600">—</span>
        ),
    },
  ];

  const activeRegEvent = activeReg ? eventMap.get(activeReg.event_id) ?? null : null;
  const activeRegAttendees = useMemo(
    () => (activeReg ? attendees.filter((a) => a.registration_id === activeReg.id) : []),
    [activeReg, attendees]
  );

  const printEventObj = useMemo(() => {
    const evId = printAttendees[0]?.event_id || selectedEventId;
    return evId ? eventMap.get(evId) ?? null : null;
  }, [printAttendees, selectedEventId, eventMap]);

  const previewEventObj = useMemo(
    () => (selectedEventId ? eventMap.get(selectedEventId) ?? null : null),
    [selectedEventId, eventMap]
  );

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <AdminPageHeader
          breadcrumbs={[
            { label: 'Admin', to: '/admin' },
            { label: 'Events & Ticketing' },
          ]}
          eyebrow="Academy & Events Operations"
          title="Events, Ticketing & Attendance Operations"
          description="Manage training cohorts, registration pricing tiers, delegate payments, live iCalendar feeds, QR attendance check-in, and physical lanyard badges."
          badge={
            !canManageEvents && !canManageRegistrations && !canCheckIn ? (
              <AdminStatusPill label="Read-Only Access" tone="slate" />
            ) : undefined
          }
          actions={
            activeTab === 'catalog' ? (
              canManageEvents ? (
                <button
                  type="button"
                  onClick={openCreateEvent}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Create Event
                </button>
              ) : undefined
            ) : activeTab === 'registrations' ? (
              canManageRegistrations ? (
                <button
                  type="button"
                  onClick={openWalkInModal}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Register Walk-In / Manual Delegate
                </button>
              ) : undefined
            ) : canManageBadges ? (
              <button
                type="button"
                onClick={openCreateBadgeTemplate}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New Badge Template
              </button>
            ) : undefined
          }
        />

        <AdminKpiGrid columns={4} ariaLabel="Events operations summary metrics">
          <AdminKpiCard
            label="Active & Open Cohorts"
            value={formatNumber(kpis.openEvents)}
            hint={`${formatNumber(events.length)} total scheduled events`}
            icon={<Calendar className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="teal"
            loading={loading}
          />
          <AdminKpiCard
            label="Delegate Registrations"
            value={formatNumber(registrations.length)}
            hint={`${formatNumber(kpis.confirmedRegs)} confirmed bookings`}
            icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="forest"
            loading={loading}
          />
          <AdminKpiCard
            label="Settled Fee Revenue"
            value={formatCurrency(kpis.paidGhs, 'GHS')}
            hint={
              kpis.paidUsd > 0
                ? `${formatNumber(kpis.paidCount)} paid · + ${formatCurrency(kpis.paidUsd, 'USD')}`
                : `${formatNumber(kpis.paidCount)} paid registration(s)`
            }
            icon={<Wallet className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="emerald"
            loading={loading}
          />
          <AdminKpiCard
            label="Checked-In Delegates"
            value={`${formatNumber(kpis.checkedInTotal)} / ${formatNumber(attendees.length)}`}
            hint={`${formatNumber(kpis.printedTotal)} physical badges printed`}
            icon={<QrCode className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="sky"
            loading={loading}
          />
        </AdminKpiGrid>

        {/* Accessible Single-Row Scrollable Tablist (WCAG 1.4.1 non-color underline via .tsl-tab) */}
        <div
          role="tablist"
          aria-label="Event Operations Modules"
          className="tsl-tablist gap-1 border-b border-slate-200"
        >
          {[
            { key: 'catalog' as const, label: `Events Catalogue (${events.length})`, icon: Calendar },
            {
              key: 'registrations' as const,
              label: `Registrations & Payments (${registrations.length})`,
              icon: Users,
            },
            {
              key: 'checkin' as const,
              label: 'QR Attendance & Physical Badge Studio',
              icon: QrCode,
            },
          ].map((t, idx) => {
            const Icon = t.icon;
            const isSelected = activeTab === t.key;
            return (
              <button
                key={t.key}
                ref={(el) => {
                  tabRefs.current[t.key] = el;
                }}
                id={`${fid}-tab-${t.key}`}
                type="button"
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                aria-selected={isSelected}
                onClick={() => setTab(t.key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  isSelected
                    ? 'text-[#0C6460] bg-[#EFFDFC]/70'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: EVENTS CATALOGUE */}
        {activeTab === 'catalog' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-catalog`} className="space-y-4">
            {/* Live RFC 5545 Calendar Sync Control Bar */}
            <AdminSectionCard
              title="Live Calendar Subscription Feed (RFC 5545)"
              description="Distribute the live subscribable feed for Google Calendar, Microsoft Outlook, and Apple Calendar."
              icon={<Rss className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              padding="sm"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText('feed-http', calendarFeed.httpUrl, '/calendar.ics feed URL')
                    }
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {copiedKey === 'feed-http' ? (
                      <Check className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    Copy /calendar.ics Feed
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText('feed-webcal', calendarFeed.webcalUrl, 'webcal:// subscription URL')
                    }
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {copiedKey === 'feed-webcal' ? (
                      <Check className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Link2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    Copy webcal:// Link
                  </button>
                  <a
                    href="/api/calendar"
                    download="tsl-sustainability-events.ics"
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Download Feed (.ics)
                  </a>
                </div>
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <p className="font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 break-all" translate="no">
                  {calendarFeed.httpUrl}
                </p>
                <span className="tabular-nums">
                  Auto-includes all published, open, sold-out, and completed cohorts in{' '}
                  <strong className="text-slate-800">Africa/Accra</strong> timezone.
                </span>
              </div>
            </AdminSectionCard>

            <AdminDataTable
              caption="TSL Events Catalogue"
              data={events}
              columns={eventColumns}
              getRowId={(e) => e.id}
              loading={loading}
              searchPlaceholder="Search event title, venue, category…"
              searchAccessor={(e) =>
                `${e.title} ${e.subtitle ?? ''} ${e.location_name ?? ''} ${e.category ?? ''} ${e.slug}`
              }
              filters={[
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'registration_open', label: 'Registration Open' },
                    { value: 'published', label: 'Published' },
                    { value: 'draft', label: 'Draft' },
                    { value: 'sold_out', label: 'Sold Out' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'cancelled', label: 'Cancelled' },
                  ],
                  predicate: (e, v) => e.status === v,
                },
                {
                  key: 'mode',
                  label: 'Delivery',
                  options: [
                    { value: 'in_person', label: 'In-Person' },
                    { value: 'virtual', label: 'Virtual' },
                    { value: 'hybrid', label: 'Hybrid' },
                  ],
                  predicate: (e, v) => e.delivery_mode === v,
                },
                {
                  key: 'payment_mode',
                  label: 'Payment Mode',
                  options: [
                    { value: 'online', label: 'Online + Invoice' },
                    { value: 'invoice_only', label: 'Invoice Only' },
                    { value: 'free', label: 'Free / No Payment' },
                  ],
                  predicate: (e, v) => getEventPaymentMode(e) === v,
                },
              ]}
              dateAccessor={(e) => e.start_date}
              dateFilterLabel="Start Date"
              enableSelection={canManageEvents}
              csvFilename="tsl-events-catalogue.csv"
              bulkActions={canManageEvents ? eventBulkActions : undefined}
            />
          </div>
        )}

        {/* TAB 2: REGISTRATIONS & PAYMENTS */}
        {activeTab === 'registrations' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-registrations`}>
            <AdminDataTable
              caption="Event Registrations & Payments"
              data={registrations}
              columns={regColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search code, delegate name, email, organization, invoice…"
              searchAccessor={(r) =>
                `${r.registration_code} ${r.invoice_number ?? ''} ${r.primary_contact_name} ${r.primary_contact_email} ${r.organization ?? ''} ${r.payment_reference ?? ''}`
              }
              filters={[
                {
                  key: 'event',
                  label: 'Event',
                  options: events.map((e) => ({ value: e.id, label: e.title })),
                  predicate: (r, v) => r.event_id === v,
                },
                {
                  key: 'payment',
                  label: 'Payment',
                  options: [
                    { value: 'paid', label: 'Paid' },
                    { value: 'pending', label: 'Pending' },
                    { value: 'partially_paid', label: 'Partially Paid' },
                    { value: 'waived', label: 'Waived' },
                    { value: 'refunded', label: 'Refunded' },
                    { value: 'failed', label: 'Failed' },
                  ],
                  predicate: (r, v) => r.payment_status === v,
                },
                {
                  key: 'status',
                  label: 'Registration',
                  options: [
                    { value: 'confirmed', label: 'Confirmed' },
                    { value: 'pending', label: 'Pending' },
                    { value: 'attended', label: 'Attended' },
                    { value: 'cancelled', label: 'Cancelled' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
              ]}
              dateAccessor={(r) => r.created_at}
              dateFilterLabel="Booked"
              enableSelection={registrationBulkActions.length > 0}
              csvFilename="tsl-event-registrations.csv"
              bulkActions={registrationBulkActions.length > 0 ? registrationBulkActions : undefined}
              toolbarExtra={
                canManageRegistrations ? (
                  <button
                    type="button"
                    onClick={openWalkInModal}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Walk-In Delegate
                  </button>
                ) : undefined
              }
            />
          </div>
        )}

        {/* TAB 3: QR CHECK-IN & PHYSICAL BADGE STUDIO */}
        {activeTab === 'checkin' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-checkin`} className="space-y-6">
            {/* Active Event Context Bar */}
            <AdminSectionCard padding="sm">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-4 flex-1 min-w-[260px]">
                  <div className="min-w-[240px] flex-1">
                    <label
                      htmlFor={`${fid}-cevent`}
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Active Event Desk
                    </label>
                    <select
                      id={`${fid}-cevent`}
                      value={selectedEventId}
                      onChange={(e) => {
                        hasInitializedEventRef.current = true;
                        setSelectedEventId(e.target.value);
                        setSelectedAttendeeIds(new Set());
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <option value="">All Events</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({formatDate(ev.start_date)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-[200px]">
                    <label
                      htmlFor={`${fid}-csess`}
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Session Label
                    </label>
                    <input
                      id={`${fid}-csess`}
                      type="text"
                      autoComplete="off"
                      value={sessionLabel}
                      onChange={(e) => setSessionLabel(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-slate-600 block">Registered</span>
                    <span className="text-base font-bold text-slate-900">
                      {formatNumber(eventStats.total)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
                    <span className="text-emerald-800 block">Checked In</span>
                    <span className="text-base font-bold text-emerald-950">
                      {formatNumber(eventStats.checked)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 rounded-lg bg-sky-50 border border-sky-200">
                    <span className="text-sky-800 block">Badges Printed</span>
                    <span className="text-base font-bold text-sky-950">
                      {formatNumber(eventStats.printed)}
                    </span>
                  </div>
                </div>
              </div>
            </AdminSectionCard>

            {lastScannedBanner && (
              <div
                role="status"
                aria-live="polite"
                className={`p-4 rounded-xl border text-sm font-medium space-y-3 ${
                  lastScannedBanner.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span>{lastScannedBanner.text}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLastScannedBanner(null);
                      setPinCandidates([]);
                    }}
                    aria-label="Dismiss scan status alert"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-lg hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>

                {pinCandidates.length > 0 && (
                  <div className="pt-2 border-t border-red-200/80 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {pinCandidates.map((cand) => {
                      const candReg = regMap.get(cand.registration_id);
                      const isCancelled = candReg?.status === 'cancelled';
                      return (
                        <div
                          key={cand.id}
                          className="rounded-lg bg-white border border-red-200 p-3 flex flex-wrap items-center justify-between gap-2 text-slate-900"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900">{cand.full_name}</p>
                            <p className="text-[11px] font-semibold text-[#0C6460] truncate">
                              {eventTitleMap.get(cand.event_id) ?? 'Event'}
                            </p>
                            <p className="text-[11px] text-slate-600 font-mono" translate="no">
                              PIN {cand.checkin_pin} · {cand.ticket_qr_code}
                            </p>
                          </div>
                          {isCancelled ? (
                            <AdminStatusPill label="Cancelled" tone="rose" />
                          ) : (
                            <button
                              type="button"
                              disabled={!canCheckIn}
                              onClick={() => void performCheckIn(cand, 'manual', 'check_in')}
                              className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] disabled:opacity-50 rounded-lg"
                            >
                              Check In
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Split-Screen Check-In Kiosk */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Pane: Camera Scanner + Manual Lookup + Activity Log */}
              <AdminSectionCard
                className="lg:col-span-5"
                title="Live Camera QR Scanner"
                description="Scan lanyard or digital ticket QR codes."
                icon={<QrCode className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                actions={
                  canCheckIn ? (
                    <button
                      type="button"
                      onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        cameraActive
                          ? 'bg-red-700 hover:bg-red-800 text-white'
                          : 'bg-[#0C6460] hover:bg-[#094F4C] text-white'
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
                          Start Scanner
                        </>
                      )}
                    </button>
                  ) : undefined
                }
              >
                <div className="space-y-4">
                  {cameraError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
                    >
                      {cameraError}
                    </div>
                  )}

                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-950 min-h-[230px] flex items-center justify-center overflow-hidden">
                    {cameraActive ? (
                      <div id={scannerElementId} className="w-full" />
                    ) : (
                      <div className="text-center p-6 text-slate-200 space-y-2">
                        <QrCode
                          className="w-10 h-10 mx-auto text-emerald-300"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <p className="text-xs leading-relaxed">
                          Select &ldquo;Start Scanner&rdquo; to activate the device camera, or enter
                          a delegate ticket code below.
                        </p>
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualQuery.trim()) void handleQrDecoded(manualQuery.trim(), 'manual');
                    }}
                    className="flex flex-wrap sm:flex-nowrap gap-2"
                  >
                    <label htmlFor={`${fid}-manualqr`} className="visually-hidden">
                      Ticket QR code, 6-digit PIN, or attendee lookup
                    </label>
                    <div className="relative flex-1 min-w-[180px]">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <input
                        id={`${fid}-manualqr`}
                        type="text"
                        spellCheck={false}
                        autoComplete="off"
                        value={manualQuery}
                        onChange={(e) => setManualQuery(e.target.value)}
                        placeholder="Scan or type TSL-TKT-…, 6-digit PIN, or delegate name…"
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    {canCheckIn && (
                      <button
                        type="submit"
                        className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        Scan Code
                      </button>
                    )}
                  </form>

                  {/* Recent Check-In Logs */}
                  <div className="pt-3 border-t border-slate-200">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                      Recent Attendance Logs
                    </h3>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {attendanceLogs.slice(0, 10).map((log) => {
                        const att = attendees.find((a) => a.id === log.attendee_id);
                        return (
                          <div
                            key={log.id}
                            className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <span className="font-medium text-slate-800 truncate">
                              {att?.full_name || log.attendee_id.slice(0, 8)} ·{' '}
                              <span className="text-slate-600">{log.session_label}</span>
                            </span>
                            <span className="text-slate-600 tabular-nums shrink-0">
                              {formatDate(log.recorded_at, true)}
                            </span>
                          </div>
                        );
                      })}
                      {attendanceLogs.length === 0 && (
                        <p className="text-xs text-slate-600 py-2">
                          No check-in scans recorded yet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </AdminSectionCard>

              {/* Right Pane: Delegate Roster with Bulk Check-In & Batch Badges */}
              <AdminSectionCard
                className="lg:col-span-7"
                title={`Delegate Roster (${formatNumber(selectedEventAttendees.length)})`}
                description="Select delegates for bulk check-in or batch physical badge printing."
                icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                actions={
                  canCheckIn ? (
                    <button
                      type="button"
                      disabled={selectedEventAttendees.length === 0}
                      onClick={() => {
                        const chosen =
                          selectedRosterCount > 0
                            ? selectedEventAttendees.filter((a) => selectedAttendeeIds.has(a.id))
                            : selectedEventAttendees;
                        void openBadgePrintSheet(chosen);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {selectedRosterCount > 0
                        ? `Print Selected Badges (${selectedRosterCount})`
                        : `Batch Print All (${selectedEventAttendees.length})`}
                    </button>
                  ) : undefined
                }
              >
                <div className="space-y-3">
                  {/* Roster Selection & Bulk Check-In Toolbar */}
                  {canCheckIn && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={selectUncheckedAttendees}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <CheckSquare className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          Select Unchecked
                        </button>
                        {selectedRosterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedAttendeeIds(new Set())}
                            className="min-h-[44px] px-3 py-1.5 font-medium text-slate-600 hover:text-slate-900 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            Clear ({selectedRosterCount})
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={bulkCheckingIn || selectedRosterCount === 0}
                        onClick={() => void handleBulkCheckInAttendees()}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#022c22] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <UserCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        {bulkCheckingIn
                          ? 'Checking In…'
                          : `Bulk Check-In Selected (${selectedRosterCount})`}
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto border border-slate-200 rounded-xl">
                    {selectedEventAttendees.length === 0 ? (
                      <AdminEmptyState
                        icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                        title="No delegates match the active filter"
                        description="Select another event desk or clear the search query."
                      />
                    ) : (
                      selectedEventAttendees.map((att) => {
                        const checked = selectedAttendeeIds.has(att.id);
                        const isCancelled = regMap.get(att.registration_id)?.status === 'cancelled';
                        return (
                          <div
                            key={att.id}
                            className={`p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                              checked ? 'bg-[#EFFDFC]/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              {canCheckIn && (
                                <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 -ml-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={isCancelled}
                                    onChange={() => toggleAttendeeSelection(att.id)}
                                    aria-label={`Select delegate ${att.full_name}`}
                                    className="w-4 h-4 rounded border-slate-400 accent-[#0C6460]"
                                  />
                                </label>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-slate-900 truncate">
                                    {att.full_name}
                                  </p>
                                  {isCancelled && (
                                    <AdminStatusPill label="Cancelled" tone="rose" />
                                  )}
                                  {att.checked_in && (
                                    <AdminStatusPill label="Checked In" tone="emerald" dot />
                                  )}
                                  {att.badge_printed && (
                                    <AdminStatusPill label="Badge Printed" tone="sky" />
                                  )}
                                </div>
                                <p className="text-xs text-slate-600 truncate mt-0.5">
                                  {att.organization || 'Individual'} ·{' '}
                                  <span className="font-mono text-slate-800" translate="no">
                                    {att.ticket_qr_code}
                                  </span>
                                </p>
                              </div>
                            </div>

                            {canCheckIn && (
                              <div className="flex items-center gap-2 shrink-0">
                                {isCancelled ? (
                                  <span className="inline-flex items-center min-h-[44px] px-3 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                                    Cancelled
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void openBadgePrintSheet([att])}
                                      aria-label={`Print badge for ${att.full_name}`}
                                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                    >
                                      <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (att.checked_in) {
                                          setUndoCheckInTarget(att);
                                        } else {
                                          void performCheckIn(att, 'manual', 'check_in');
                                        }
                                      }}
                                      className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                                        att.checked_in
                                          ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                                          : 'bg-[#0C6460] text-white hover:bg-[#094F4C]'
                                      }`}
                                    >
                                      {att.checked_in ? 'Undo Check-In' : 'Check In'}
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </AdminSectionCard>
            </div>

            {/* Attendance Check-In Logs History Table */}
            <AdminSectionCard
              title={`Attendance Check-In Logs History (${formatNumber(enrichedAttendanceLogs.length)})`}
              description="Complete auditable ledger of QR scanner and manual front-desk check-ins across sessions."
              icon={<ClipboardList className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <AdminDataTable
                caption="Attendance Check-In Logs History"
                data={enrichedAttendanceLogs}
                columns={attendanceLogColumns}
                getRowId={(row) => row.id}
                loading={loading}
                enableSelection={false}
                defaultPageSize={10}
                searchPlaceholder="Search delegate, organization, ticket code, event, session…"
                searchAccessor={(row) =>
                  `${row.attendee_name} ${row.attendee_org} ${row.ticket_qr_code} ${row.event_title} ${row.session_label}`
                }
                filters={[
                  {
                    key: 'method',
                    label: 'Method',
                    options: [
                      { value: 'qr_scan', label: 'QR Scan' },
                      { value: 'manual', label: 'Manual' },
                    ],
                    predicate: (row, v) => row.method === v,
                  },
                  {
                    key: 'action',
                    label: 'Action',
                    options: [
                      { value: 'check_in', label: 'Check In' },
                      { value: 'check_out', label: 'Check Out' },
                    ],
                    predicate: (row, v) => row.action === v,
                  },
                  {
                    key: 'event',
                    label: 'Event',
                    options: events.map((e) => ({ value: e.id, label: e.title })),
                    predicate: (row, v) => row.event_id === v,
                  },
                ]}
                dateAccessor={(row) => row.recorded_at}
                dateFilterLabel="Recorded"
                csvFilename="tsl-attendance-logs.csv"
                emptyTitle="No attendance scans logged yet"
                emptyDescription="Check in delegates via the QR scanner or roster to populate the attendance history."
              />
            </AdminSectionCard>

            {/* Configurable Physical Name Badge / Lanyard Tag Studio */}
            <div id="badge-studio" ref={badgeStudioRef} className="scroll-mt-6">
              <AdminSectionCard
                title="Physical Name Badge & Lanyard Tag Studio"
                description="Configure print-ready lanyard badge dimensions, palette, role ribbons, and check-in QR placement."
                icon={<IdCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                actions={
                  canManageBadges ? (
                    <button
                      type="button"
                      onClick={openCreateBadgeTemplate}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      New Badge Template
                    </button>
                  ) : undefined
                }
              >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-2.5">
                  {badgeTemplates.length === 0 ? (
                    <AdminEmptyState
                      icon={<IdCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="No badge templates configured"
                      description="Create a portrait or landscape lanyard badge layout to enable batch printing."
                    />
                  ) : (
                    badgeTemplates.map((tpl) => {
                      const selected = activeBadgeTemplate?.id === tpl.id;
                      return (
                        <div
                          key={tpl.id}
                          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                            selected
                              ? 'border-[#0C6460] bg-[#EFFDFC]/60'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveBadgeTemplateId(tpl.id)}
                            className="text-left flex-1 min-w-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {tpl.name}
                              </span>
                              {tpl.is_default && (
                                <AdminStatusPill label="Default" tone="forest" />
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                              {(() => {
                                const cfg = toBadgeTemplateConfig(tpl);
                                const dims = resolveBadgeDimensions(cfg);
                                const modeLabel =
                                  cfg.print_mode === 'thermal_single'
                                    ? 'Thermal Single'
                                    : cfg.print_mode === 'pvc_direct'
                                      ? 'PVC Direct'
                                      : 'A4 Crop Marks';
                                return `${dims.preset.shortLabel} (${dims.widthMm}×${dims.heightMm}mm) · ${modeLabel} · QR: ${tpl.show_qr ? 'On' : 'Off'}`;
                              })()}
                            </p>
                          </button>
                          {canManageBadges && (
                            <div className="flex items-center gap-1.5">
                              {!tpl.is_default && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleSetDefaultBadgeTemplate(tpl)}
                                  aria-label={`Set ${tpl.name} as default badge template`}
                                  title="Set as default"
                                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                >
                                  <Star className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditBadgeTemplate(tpl)}
                                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteBadgeTarget(tpl)}
                                aria-label={
                                  tpl.is_default
                                    ? `Delete badge template ${tpl.name} (protected default)`
                                    : `Delete badge template ${tpl.name}`
                                }
                                title={
                                  tpl.is_default
                                    ? 'Default template cannot be deleted until another default is set'
                                    : `Delete ${tpl.name}`
                                }
                                className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                                  tpl.is_default
                                    ? 'text-slate-600 bg-slate-100 border-slate-200 hover:bg-slate-200 focus-visible:ring-[#0C6460]'
                                    : 'text-red-700 bg-white border-red-200 hover:bg-red-50 focus-visible:ring-red-700'
                                }`}
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Scaled Live Lanyard Preview */}
                <div className="lg:col-span-5 flex flex-col items-center justify-center p-5 rounded-xl bg-slate-100 border border-slate-200 space-y-3">
                  <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 tabular-nums">
                    <span className="font-semibold uppercase tracking-wide">
                      Scaled Badge Preview
                    </span>
                    {activeBadgeDims && (
                      <span className="font-medium text-[#024526]">
                        {activeBadgeDims.preset.shortLabel} · {activeBadgeDims.widthMm} ×{' '}
                        {activeBadgeDims.heightMm} mm
                      </span>
                    )}
                  </div>
                  <div
                    role="group"
                    aria-label="Preview role color band"
                    className="w-full flex flex-wrap items-center gap-1.5"
                  >
                    {BADGE_ROLE_KEYS.map((roleKey) => {
                      const active = badgePreviewRole === roleKey;
                      const styleMeta = DEFAULT_ROLE_COLORS[roleKey];
                      return (
                        <button
                          key={roleKey}
                          type="button"
                          onClick={() => setBadgePreviewRole(roleKey)}
                          className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                            active
                              ? 'bg-[#0C6460] text-white border-[#0C6460]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {styleMeta.label}
                        </button>
                      );
                    })}
                  </div>
                  {activeBadgeConfig ? (
                    <BadgePrintCard
                      attendee={{
                        full_name: 'Dr. Kwame Mensah',
                        organization: 'Ghana ESG Preparers Council',
                        job_title: 'Head of Sustainability Reporting',
                        role: badgePreviewRole,
                        ticket_qr_code: 'TSL-TKT-SAMPLE-2026',
                        checkin_pin: '482910',
                      }}
                      template={activeBadgeConfig}
                      eventTitle={
                        previewEventObj?.title || 'IFRS S1 & S2 Executive Workshop'
                      }
                      eventDates={
                        previewEventObj?.start_date
                          ? formatDate(previewEventObj.start_date)
                          : 'Accra Executive Cohort'
                      }
                      eventLocation={previewEventObj?.location_name || 'Accra, Ghana'}
                      orgName={settings.org_name || 'TSL Sustainability'}
                      orgLogoUrl={settings.logo_url}
                      sponsors={activeSponsors}
                      qrDataUrl={previewQrUrl}
                      previewWidthPx={activeBadgeDims?.orientation === 'landscape' ? 320 : 264}
                    />
                  ) : (
                    <p className="text-xs text-slate-600">Create a badge template to preview.</p>
                  )}
                  {activeBadgeDims && activeBadgeA4Grid && (
                    <p className="text-[11px] text-slate-600 text-center tabular-nums">
                      A4 Multi-Up Layout: <strong>{activeBadgeA4Grid.perPage} badges/sheet</strong> (
                      {activeBadgeA4Grid.cols}×{activeBadgeA4Grid.rows} {activeBadgeA4Grid.pageOrientation}
                      ) · Recommended:{' '}
                      <strong>{formatStatusLabel(activeBadgeDims.preset.recommendedPrintMode)}</strong>
                    </p>
                  )}
                </div>
              </div>
              </AdminSectionCard>
            </div>
          </div>
        )}
      </div>

      {/* PRINT-ONLY PHYSICAL BADGE SHEET (BadgePrintEngine: Single Thermal/PVC or Multi-Up A4 Crop Marks) */}
      {printAttendees.length > 0 && activeBadgeConfig && (
        <BadgePrintSheet
          sheetId={BADGE_PRINT_SHEET_ID}
          attendees={printAttendees.map((att) => ({
            id: att.id,
            full_name: att.full_name,
            organization: att.organization,
            job_title: att.job_title,
            role: 'delegate',
            ticket_qr_code: att.ticket_qr_code,
            checkin_pin: att.checkin_pin,
            email: att.email,
          }))}
          template={activeBadgeConfig}
          eventTitle={printEventObj?.title || 'TSL Sustainability Academy'}
          eventDates={
            printEventObj?.start_date ? formatDate(printEventObj.start_date) : undefined
          }
          eventLocation={printEventObj?.location_name}
          orgName={settings.org_name || 'TSL Sustainability'}
          orgLogoUrl={settings.logo_url}
          sponsors={activeSponsors}
          printMode={printOutputMode}
          showCropMarks={showCropMarks}
          qrMap={printQrMap}
          printOnly
        />
      )}

      {/* EVENT CREATE/EDIT MODAL */}
      <AdminDialog
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={eventForm.id ? `Edit Event: ${eventForm.title}` : 'Create Event / Cohort'}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEventModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="event-form"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Event'}
            </button>
          </>
        }
      >
        <form id="event-form" onSubmit={(e) => void handleSaveEvent(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor={`${fid}-etitle`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Event Title
              </label>
              <input
                id={`${fid}-etitle`}
                type="text"
                required
                autoComplete="off"
                value={eventForm.title}
                onChange={(e) =>
                  setEventForm((p) => ({
                    ...p,
                    title: e.target.value,
                    slug: p.id ? p.slug : slugify(e.target.value),
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-eslug`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Slug
              </label>
              <input
                id={`${fid}-eslug`}
                type="text"
                required
                spellCheck={false}
                autoComplete="off"
                value={eventForm.slug}
                onChange={(e) => setEventForm((p) => ({ ...p, slug: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-estatus`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id={`${fid}-estatus`}
                value={eventForm.status}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, status: e.target.value as EventStatus }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="registration_open">Registration Open</option>
                <option value="sold_out">Sold Out</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-emode`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Delivery Mode
              </label>
              <select
                id={`${fid}-emode`}
                value={eventForm.delivery_mode}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, delivery_mode: e.target.value as DeliveryMode }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="in_person">In-Person</option>
                <option value="virtual">Virtual</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-eprog`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Linked Academy Program
              </label>
              <select
                id={`${fid}-eprog`}
                value={eventForm.program_id}
                onChange={(e) => setEventForm((p) => ({ ...p, program_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">Standalone Event</option>
                {programs.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-estart`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Start Date &amp; Time
              </label>
              <input
                id={`${fid}-estart`}
                type="datetime-local"
                required
                value={eventForm.start_date}
                onChange={(e) => setEventForm((p) => ({ ...p, start_date: e.target.value }))}
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-eend`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                End Date &amp; Time
              </label>
              <input
                id={`${fid}-eend`}
                type="datetime-local"
                required
                value={eventForm.end_date}
                onChange={(e) => setEventForm((p) => ({ ...p, end_date: e.target.value }))}
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-edead`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Registration Deadline
              </label>
              <input
                id={`${fid}-edead`}
                type="datetime-local"
                value={eventForm.registration_deadline}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, registration_deadline: e.target.value }))
                }
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-eloc`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Venue Name
              </label>
              <input
                id={`${fid}-eloc`}
                type="text"
                autoComplete="off"
                value={eventForm.location_name}
                onChange={(e) => setEventForm((p) => ({ ...p, location_name: e.target.value }))}
                placeholder="Labadi Beach Hotel, Accra…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-evirt`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Virtual Meeting URL
              </label>
              <input
                id={`${fid}-evirt`}
                type="url"
                spellCheck={false}
                autoComplete="off"
                value={eventForm.virtual_meeting_url}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, virtual_meeting_url: e.target.value }))
                }
                placeholder="https://zoom.us/…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-ecap`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Seat Capacity
              </label>
              <input
                id={`${fid}-ecap`}
                type="number"
                min={1}
                value={eventForm.capacity}
                onChange={(e) => setEventForm((p) => ({ ...p, capacity: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <fieldset className="p-4 bg-[#EFFDFC]/55 border border-[#0C6460]/25 rounded-xl space-y-3.5">
            <legend className="text-xs font-bold uppercase tracking-wide text-[#024526] px-1">
              Registration &amp; Payment Configuration
            </legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-700">
                Control whether delegates pay online, settle by corporate invoice, or register free of charge.
              </p>
              <AdminStatusPill
                label={PAYMENT_MODE_META[getEventPaymentMode(eventForm)].label}
                tone={PAYMENT_MODE_META[getEventPaymentMode(eventForm)].tone}
              />
            </div>

            <div className="space-y-2.5">
              <label className="flex items-start gap-3 p-3 bg-white border border-slate-200 rounded-lg min-h-[44px] cursor-pointer hover:border-[#0C6460]/40 transition-colors">
                <input
                  type="checkbox"
                  checked={eventForm.require_payment}
                  onChange={(e) =>
                    setEventForm((p) => ({
                      ...p,
                      require_payment: e.target.checked,
                    }))
                  }
                  className="mt-0.5 w-4 h-4 accent-[#0C6460] shrink-0"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">
                    Accept / Require Payment on Registration Form
                  </span>
                  <span className="block text-xs text-slate-600 mt-0.5">
                    When disabled, delegates complete a complimentary pre-registration with no checkout step and receive an immediate confirmed QR pass.
                  </span>
                </span>
              </label>

              {eventForm.require_payment ? (
                <label className="flex items-start gap-3 p-3 bg-white border border-slate-200 rounded-lg min-h-[44px] cursor-pointer hover:border-[#0C6460]/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={eventForm.online_payment_enabled}
                    onChange={(e) =>
                      setEventForm((p) => ({
                        ...p,
                        online_payment_enabled: e.target.checked,
                      }))
                    }
                    className="mt-0.5 w-4 h-4 accent-[#0C6460] shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">
                      Enable Online Payment Gateways (Paystack / Card / Mobile Money)
                    </span>
                    <span className="block text-xs text-slate-600 mt-0.5">
                      When disabled, delegates only see Bank Transfer and Corporate Proforma Invoice settlement options.
                    </span>
                  </span>
                </label>
              ) : (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950"
                >
                  Complimentary registration active. Delegates skip payment checkout, fees are waived to 0, and bookings are confirmed automatically.
                </div>
              )}
            </div>

            {eventForm.require_payment && eventForm.online_payment_enabled && (
              <div className="pt-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      Allowed Payment Providers Override (Optional)
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Leave all unchecked to inherit the active global gateways configured in System Configuration.
                    </p>
                  </div>
                  {eventForm.allowed_payment_providers.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEventForm((p) => ({ ...p, allowed_payment_providers: [] }))
                      }
                      className="inline-flex items-center min-h-[44px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      Use Global Defaults
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {PAYMENT_PROVIDER_OPTIONS.map((prov) => {
                    const checked = eventForm.allowed_payment_providers.includes(prov.key);
                    return (
                      <label
                        key={prov.key}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border min-h-[44px] cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white border-[#0C6460] ring-1 ring-[#0C6460]/30'
                            : 'bg-white/80 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEventForm((p) => ({
                              ...p,
                              allowed_payment_providers: e.target.checked
                                ? [...p.allowed_payment_providers, prov.key]
                                : p.allowed_payment_providers.filter((k) => k !== prov.key),
                            }))
                          }
                          className="mt-0.5 w-4 h-4 accent-[#0C6460] shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-900">
                            {prov.label}
                          </span>
                          <span className="block text-[11px] text-slate-600">{prov.hint}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {eventForm.require_payment && !eventForm.online_payment_enabled && (
              <div
                role="status"
                className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
              >
                Invoice-only settlement active. Online gateways are hidden; registrants receive a corporate proforma invoice and bank transfer instructions.
              </div>
            )}

            <div>
              <label
                htmlFor={`${fid}-epayinst`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {eventForm.require_payment
                  ? 'Custom Payment / Invoicing Instructions (Optional)'
                  : 'Custom Registration / Attendance Instructions (Optional)'}
              </label>
              <textarea
                id={`${fid}-epayinst`}
                rows={2}
                value={eventForm.payment_instructions}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, payment_instructions: e.target.value }))
                }
                placeholder={
                  eventForm.require_payment
                    ? 'Shown on the event detail page and registration checkout (e.g. PO submission guidance, bank reference format, or settlement deadline)…'
                    : 'Optional attendance, check-in, or sponsor acknowledgement note shown on the event page…'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </fieldset>

          <fieldset className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700 px-1">
              Pricing, Early-Bird &amp; Group Discount Rules
            </legend>
            {!eventForm.require_payment && (
              <p className="text-xs text-slate-600 mt-1 mb-2">
                Fee values below are stored for reference only while payment is disabled on the registration form.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-2">
              <div>
                <label
                  htmlFor={`${fid}-ecur`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Currency
                </label>
                <select
                  id={`${fid}-ecur`}
                  value={eventForm.currency}
                  onChange={(e) => setEventForm((p) => ({ ...p, currency: e.target.value }))}
                  className="w-full min-h-[44px] px-2 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="GHS">GHS</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-ereg`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Regular Fee
                </label>
                <input
                  id={`${fid}-ereg`}
                  type="number"
                  min={0}
                  step="0.01"
                  value={eventForm.regular_price}
                  onChange={(e) => setEventForm((p) => ({ ...p, regular_price: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-eeb`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Early-Bird Fee
                </label>
                <input
                  id={`${fid}-eeb`}
                  type="number"
                  min={0}
                  step="0.01"
                  value={eventForm.early_bird_price}
                  onChange={(e) =>
                    setEventForm((p) => ({ ...p, early_bird_price: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-eebd`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Early-Bird Ends
                </label>
                <input
                  id={`${fid}-eebd`}
                  type="datetime-local"
                  value={eventForm.early_bird_deadline}
                  onChange={(e) =>
                    setEventForm((p) => ({ ...p, early_bird_deadline: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-egqty`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Group Min Qty
                </label>
                <input
                  id={`${fid}-egqty`}
                  type="number"
                  min={2}
                  value={eventForm.group_discount_min_qty}
                  onChange={(e) =>
                    setEventForm((p) => ({ ...p, group_discount_min_qty: Number(e.target.value) }))
                  }
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-egpct`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Group Discount %
                </label>
                <input
                  id={`${fid}-egpct`}
                  type="number"
                  min={0}
                  max={100}
                  value={eventForm.group_discount_percent}
                  onChange={(e) =>
                    setEventForm((p) => ({ ...p, group_discount_percent: Number(e.target.value) }))
                  }
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-ebtpl`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Physical Badge Template
              </label>
              <select
                id={`${fid}-ebtpl`}
                value={eventForm.badge_template_id}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, badge_template_id: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="">Use Default Template</option>
                {badgeTemplates.map((bt) => (
                  <option key={bt.id} value={bt.id}>
                    {bt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor={`${fid}-ectpl`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Certificate Template
              </label>
              <select
                id={`${fid}-ectpl`}
                value={eventForm.certificate_template_id}
                onChange={(e) =>
                  setEventForm((p) => ({ ...p, certificate_template_id: e.target.value }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="">Use Default Certificate</option>
                {certTemplates.map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {ct.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <AdminImageUploader
            label="Event Cover / Flyer Image"
            value={eventForm.cover_image_url}
            onChange={(url) => setEventForm((p) => ({ ...p, cover_image_url: url }))}
            folder="events"
            aspectHint="poster"
            hint="Displayed uncropped on event listings and registration pages. Uploaded files are converted to WebP."
            disabled={saving}
          />

          <div>
            <label
              htmlFor={`${fid}-esum`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Summary
            </label>
            <textarea
              id={`${fid}-esum`}
              rows={2}
              value={eventForm.summary}
              onChange={(e) => setEventForm((p) => ({ ...p, summary: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label
              htmlFor={`${fid}-einc`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Delegate Inclusions (e.g. Training Pack, Certificate, Lunch)
            </label>
            <div className="flex gap-2">
              <input
                id={`${fid}-einc`}
                type="text"
                autoComplete="off"
                value={inclusionDraft}
                onChange={(e) => setInclusionDraft(e.target.value)}
                placeholder="Add inclusion…"
                className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!inclusionDraft.trim()) return;
                  setEventForm((p) => ({
                    ...p,
                    inclusions: [...p.inclusions, inclusionDraft.trim()],
                  }));
                  setInclusionDraft('');
                }}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Add
              </button>
            </div>
            {eventForm.inclusions.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {eventForm.inclusions.map((inc, idx) => (
                  <span
                    key={`${inc}-${idx}`}
                    className="inline-flex items-center gap-1 min-h-[44px] pl-3.5 pr-1 text-xs bg-slate-100 border border-slate-200 rounded-full text-slate-800"
                  >
                    <span>{inc}</span>
                    <button
                      type="button"
                      aria-label={`Remove inclusion ${inc}`}
                      onClick={() =>
                        setEventForm((p) => ({
                          ...p,
                          inclusions: p.inclusions.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={eventForm.is_featured}
              onChange={(e) => setEventForm((p) => ({ ...p, is_featured: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460]"
            />
            Feature this event on the homepage
          </label>
        </form>
      </AdminDialog>

      {/* RICH REGISTRATION DETAIL & CALENDAR INVITE DIALOG */}
      <AdminDialog
        open={Boolean(activeReg)}
        onClose={() => setActiveReg(null)}
        title={`Registration ${activeReg?.registration_code ?? ''}`}
        description={activeRegEvent ? `${activeRegEvent.title} · ${formatDate(activeRegEvent.start_date)}` : undefined}
        size="lg"
      >
        {activeReg && (
          <div className="space-y-5 text-sm">
            {/* Primary Contact & Invoice Summary Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Primary Contact
                </p>
                <p className="font-semibold text-slate-900">{activeReg.primary_contact_name}</p>
                {activeReg.organization && (
                  <p className="text-xs text-slate-700">
                    {activeReg.organization}
                    {activeReg.job_title ? ` · ${activeReg.job_title}` : ''}
                  </p>
                )}
                <div className="flex flex-col gap-0.5 pt-1 text-xs">
                  <a
                    href={`mailto:${activeReg.primary_contact_email}`}
                    className="inline-flex items-center gap-1.5 text-[#0C6460] hover:underline truncate"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{activeReg.primary_contact_email}</span>
                  </a>
                  {activeReg.primary_contact_phone && (
                    <a
                      href={`tel:${activeReg.primary_contact_phone}`}
                      className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#0C6460]"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="tabular-nums">{activeReg.primary_contact_phone}</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Invoice Summary
                </p>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatCurrency(activeReg.total_amount ?? 0, activeReg.currency)}
                </p>
                <p className="text-xs font-mono text-slate-700" translate="no">
                  Invoice: {activeReg.invoice_number || 'Pending'}
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {formatNumber(activeReg.participant_count)} delegate(s) ·{' '}
                  {formatStatusLabel(activeReg.booking_type)} ·{' '}
                  {formatStatusLabel(activeReg.attendance_mode)}
                </p>
                {Number(activeReg.discount_amount) > 0 && (
                  <p className="text-xs text-emerald-800 tabular-nums">
                    Discount applied: -{formatCurrency(activeReg.discount_amount, activeReg.currency)}
                  </p>
                )}
              </div>

              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Payment Reference
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <AdminStatusPill
                    label={formatStatusLabel(activeReg.payment_status)}
                    tone={PAYMENT_STATUS_TONES[activeReg.payment_status]}
                  />
                  <AdminStatusPill
                    label={formatStatusLabel(activeReg.status)}
                    tone={REGISTRATION_STATUS_TONES[activeReg.status]}
                  />
                </div>
                <p className="text-xs text-slate-700 pt-1">
                  Provider:{' '}
                  <strong className="capitalize">
                    {activeReg.payment_provider?.replace(/_/g, ' ') || 'Manual / Pending'}
                  </strong>
                </p>
                <p
                  className="text-xs font-mono text-slate-600 truncate"
                  title={activeReg.payment_reference || undefined}
                  translate="no"
                >
                  Ref: {activeReg.payment_reference || '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Booked {formatDate(activeReg.created_at, true)}
                </p>
              </div>
            </div>

            {activeReg.notes && (
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-slate-800">
                <span className="font-semibold text-amber-900">Registration Notes: </span>
                {activeReg.notes}
              </div>
            )}

            {/* Official Invoice & Financial Reconciliation */}
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#024526]">
                      Official A4 Invoice &amp; Reconciliation
                    </p>
                    {loadingRegInvoice ? (
                      <span className="text-[11px] text-slate-500">Loading invoice…</span>
                    ) : activeRegInvoice ? (
                      <AdminStatusPill
                        label={formatStatusLabel(activeRegInvoice.status)}
                        tone={
                          INVOICE_STATUS_TONES[activeRegInvoice.status as InvoiceStatus] ?? 'slate'
                        }
                      />
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-700 tabular-nums">
                    {activeRegInvoice ? (
                      <>
                        Invoice{' '}
                        <span className="font-mono font-semibold text-slate-900" translate="no">
                          {activeRegInvoice.invoice_number}
                        </span>{' '}
                        · Total:{' '}
                        <strong>
                          {formatCurrency(activeRegInvoice.total_amount, activeRegInvoice.currency)}
                        </strong>
                        {Number(activeRegInvoice.amount_paid ?? 0) > 0 && (
                          <>
                            {' '}
                            · Paid:{' '}
                            <strong>
                              {formatCurrency(
                                Number(activeRegInvoice.amount_paid ?? 0),
                                activeRegInvoice.currency
                              )}
                            </strong>
                          </>
                        )}
                      </>
                    ) : (
                      'View or generate the official TSL corporate proforma / paid receipt invoice.'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openInvoiceForRegistration(activeReg)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01361E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Receipt className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    View / Print Invoice
                  </button>
                  {canManageRegistrations && (
                    <button
                      type="button"
                      disabled={emailingInvoice}
                      onClick={() =>
                        void handleEmailInvoice(activeRegInvoice?.id, activeReg.id)
                      }
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#024526] bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {emailingInvoice ? 'Emailing…' : 'Email Invoice'}
                    </button>
                  )}
                </div>
              </div>

              {canManageRegistrations && activeRegInvoice?.id && (
                <div className="pt-3 border-t border-emerald-200/80 flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[180px]">
                    <label
                      htmlFor={`${fid}-inv-status`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Reconcile Invoice Ledger Status
                    </label>
                    <select
                      id={`${fid}-inv-status`}
                      value={invoiceStatusDraft}
                      onChange={(e) => setInvoiceStatusDraft(e.target.value as InvoiceStatus)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <option value="draft">Draft</option>
                      <option value="issued">Issued (Unpaid Proforma)</option>
                      <option value="partially_paid">Partially Paid</option>
                      <option value="paid">Paid in Full (Syncs Registration)</option>
                      <option value="overdue">Overdue</option>
                      <option value="void">Void / Cancelled</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={reconcilingInvoice}
                    onClick={() => void handleReconcileInvoiceStatus()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {reconcilingInvoice ? 'Reconciling…' : 'Update Invoice Status'}
                  </button>
                </div>
              )}
            </div>

            {/* One-Click Email & Calendar Invite Actions */}
            <div className="p-4 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#024526]">
                  Confirmation &amp; RFC 5545 Calendar Dispatch
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Send the booking confirmation with an embedded .ics invite directly via Brevo SMTP.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManageRegistrations && (
                  <button
                    type="button"
                    disabled={sendingInvite}
                    onClick={() => void handleSendCalendarInvite(activeReg)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <CalendarPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {sendingInvite ? 'Sending Invite…' : 'Send Email + Calendar Invite (.ics)'}
                  </button>
                )}
                <a
                  href={`/api/calendar?registration=${encodeURIComponent(activeReg.registration_code)}`}
                  download={`${activeReg.registration_code.toLowerCase()}.ics`}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Download .ics
                </a>
              </div>
            </div>

            {/* Payment & Registration Status Override */}
            {canManageRegistrations && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 border border-slate-200 rounded-xl">
                <div>
                  <label
                    htmlFor={`${fid}-opay`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Payment Verification Override
                  </label>
                  <select
                    id={`${fid}-opay`}
                    value={overridePaymentStatus}
                    onChange={(e) => setOverridePaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <option value="pending">Pending</option>
                    <option value="paid">Paid (Verified)</option>
                    <option value="partially_paid">Partially Paid</option>
                    <option value="waived">Waived / Complimentary</option>
                    <option value="refunded">Refunded</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-ost`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Registration Status
                  </label>
                  <select
                    id={`${fid}-ost`}
                    value={overrideRegStatus}
                    onChange={(e) => setOverrideRegStatus(e.target.value as RegistrationStatus)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="attended">Attended</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={sendingConfirm}
                    onClick={() => void handleSendConfirmation(activeReg)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {sendingConfirm ? 'Sending…' : 'Resend Email & SMS Confirmation'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSavePaymentOverride()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {saving ? 'Updating…' : 'Apply Payment Override'}
                  </button>
                </div>
              </div>
            )}

            {/* Attendee Roster */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Attendee Roster ({formatNumber(activeRegAttendees.length)})
                </h2>
                {canCheckIn && activeRegAttendees.length > 0 && activeReg.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => void openBadgePrintSheet(activeRegAttendees)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70"
                  >
                    <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Print Registration Badges
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {activeRegAttendees.length === 0 ? (
                  <p className="px-4 py-5 text-xs text-slate-600 text-center">
                    No individual delegate records attached to this booking.
                  </p>
                ) : (
                  activeRegAttendees.map((att) => (
                    <div
                      key={att.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{att.full_name}</p>
                        <p className="text-xs text-slate-600">
                          {att.job_title ? `${att.job_title} · ` : ''}
                          {att.organization || 'Individual'}
                          {att.email ? ` · ${att.email}` : ''}
                        </p>
                        <p className="text-xs font-mono text-slate-500 mt-0.5" translate="no">
                          Ticket: {att.ticket_qr_code}
                          {att.dietary_requirements ? ` · Dietary: ${att.dietary_requirements}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <AdminStatusPill
                          label={att.checked_in ? 'Checked In' : 'Not Checked In'}
                          tone={att.checked_in ? 'emerald' : 'slate'}
                        />
                        {canCheckIn && activeReg.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (att.checked_in) {
                                setUndoCheckInTarget(att);
                              } else {
                                void performCheckIn(att, 'manual', 'check_in');
                              }
                            }}
                            className="min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            {att.checked_in ? 'Undo' : 'Check In'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Destructive Registration Actions (Cancel / Delete via ConfirmDialog) */}
            {(canManageRegistrations || canManageEvents) && (
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Administrative lifecycle actions are recorded in the audit log.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {canManageRegistrations && activeReg.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setRegConfirmState({ rows: [activeReg], action: 'cancel' })}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#92400E] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Ban className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Cancel Registration
                    </button>
                  )}
                  {canManageEvents && (
                    <button
                      type="button"
                      onClick={() => setRegConfirmState({ rows: [activeReg], action: 'delete' })}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Delete Registration
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </AdminDialog>

      {/* WALK-IN / MANUAL DELEGATE REGISTRATION DIALOG */}
      <AdminDialog
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        title="Register Walk-In / Manual Delegate"
        description="Enroll phone, corporate nomination, or Accra front-desk delegates directly via the live registration engine."
        size="lg"
        footer={
          walkInResult ? (
            <>
              <button
                type="button"
                onClick={openWalkInModal}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Register Another
              </button>
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
              >
                Done
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="walk-in-registration-form"
                disabled={walkInSubmitting || openWalkInEvents.length === 0}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {walkInSubmitting ? 'Creating Registration…' : 'Create Registration & QR Pass'}
              </button>
            </>
          )
        }
      >
        {walkInResult ? (
          <div className="space-y-5" role="status" aria-live="polite">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-emerald-950">
                  Walk-In Registration Confirmed ({walkInResult.registration_code})
                </p>
                <p className="text-xs text-emerald-900 mt-0.5 tabular-nums">
                  Invoice: <span className="font-mono font-semibold" translate="no">{walkInResult.invoice_number}</span> ·{' '}
                  {formatCurrency(walkInResult.total_amount, walkInResult.currency)} ·{' '}
                  {formatStatusLabel(walkInResult.payment_status)}
                </p>
              </div>
              <AdminStatusPill label={formatStatusLabel(walkInResult.status)} tone="emerald" dot />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Generated Delegate QR Passes ({formatNumber(walkInResult.attendees.length)})
              </p>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {walkInResult.attendees.map((att) => (
                  <div key={att.ticket_qr_code} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{att.full_name}</p>
                      <p className="text-xs text-slate-600">{att.email}</p>
                    </div>
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/25" translate="no">
                      {att.ticket_qr_code}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  void openInvoiceForRegistration({
                    id: walkInResult.registration_id,
                    registration_code: walkInResult.registration_code,
                  })
                }
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#024526] hover:bg-[#01361E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Receipt className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                View / Print Official Invoice
              </button>
              {canCheckIn && (
                <button
                  type="button"
                  onClick={() => {
                    const matched = attendees.filter(
                      (a) => a.registration_id === walkInResult.registration_id
                    );
                    if (matched.length > 0) {
                      setWalkInOpen(false);
                      void openBadgePrintSheet(matched);
                    } else {
                      notify('info', 'Reloading delegate records for badge printing…');
                    }
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                >
                  <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Print Physical Name Badge(s)
                </button>
              )}
              <button
                type="button"
                disabled={sendingInvite}
                onClick={async () => {
                  setSendingInvite(true);
                  const res = await callAdminApi('/api/notifications', {
                    action: 'send_calendar_invite',
                    registration_id: walkInResult.registration_id,
                  });
                  setSendingInvite(false);
                  if (res.ok) {
                    await logAudit(actor, {
                      action: 'event_registration.send_calendar_invite',
                      entityType: 'event_registrations',
                      entityId: walkInResult.registration_id,
                      summary: `Sent confirmation email & .ics invite for walk-in ${walkInResult.registration_code}`,
                    });
                    notify('success', `Sent confirmation email and .ics invite for ${walkInResult.registration_code}.`);
                  } else {
                    notify('error', res.error || 'Unable to send calendar invite.');
                  }
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
              >
                <CalendarPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {sendingInvite ? 'Sending Invite…' : 'Send Email + Calendar Invite (.ics)'}
              </button>
            </div>
          </div>
        ) : (
          <form
            id="walk-in-registration-form"
            onSubmit={(e) => void handleSubmitWalkIn(e)}
            className="space-y-4"
          >
            {openWalkInEvents.length === 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950"
              >
                No events currently have status &ldquo;Registration Open&rdquo; or &ldquo;Published&rdquo;.
                Open registration on an event in the Events Catalogue first.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor={`${fid}-wiev`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Event / Cohort
                </label>
                <select
                  id={`${fid}-wiev`}
                  required
                  value={walkInForm.event_id}
                  onChange={(e) => setWalkInForm((p) => ({ ...p, event_id: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">Select open event…</option>
                  {openWalkInEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({formatDate(ev.start_date)} ·{' '}
                      {ev.capacity
                        ? `${Math.max(ev.capacity - ev.registered_count, 0)} seats left`
                        : 'Open capacity'}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wibtype`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Booking Type
                </label>
                <select
                  id={`${fid}-wibtype`}
                  value={walkInForm.booking_type}
                  onChange={(e) => {
                    const nextType = e.target.value as BookingType;
                    setWalkInForm((p) => ({ ...p, booking_type: nextType }));
                    if (nextType === 'group' && walkInAttendees.length === 0) {
                      setWalkInAttendees([
                        {
                          full_name: walkInForm.primary_contact_name,
                          email: walkInForm.primary_contact_email,
                          phone: walkInForm.primary_contact_phone,
                          organization: walkInForm.organization,
                          job_title: walkInForm.job_title,
                          dietary_requirements: '',
                        },
                        {
                          full_name: '',
                          email: '',
                          phone: '',
                          organization: walkInForm.organization,
                          job_title: '',
                          dietary_requirements: '',
                        },
                      ]);
                    }
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="individual">Individual (1 Delegate)</option>
                  <option value="group">Group / Corporate Roster</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-winame`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Primary Contact Full Name
                </label>
                <input
                  id={`${fid}-winame`}
                  type="text"
                  required
                  autoComplete="off"
                  value={walkInForm.primary_contact_name}
                  onChange={(e) =>
                    setWalkInForm((p) => ({ ...p, primary_contact_name: e.target.value }))
                  }
                  placeholder="Ama Mensah…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wiemail`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Primary Email Address
                </label>
                <input
                  id={`${fid}-wiemail`}
                  type="email"
                  required
                  spellCheck={false}
                  autoComplete="off"
                  value={walkInForm.primary_contact_email}
                  onChange={(e) =>
                    setWalkInForm((p) => ({ ...p, primary_contact_email: e.target.value }))
                  }
                  placeholder="delegate@institution.com…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wiphone`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Phone Number
                </label>
                <input
                  id={`${fid}-wiphone`}
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="off"
                  value={walkInForm.primary_contact_phone}
                  onChange={(e) =>
                    setWalkInForm((p) => ({ ...p, primary_contact_phone: e.target.value }))
                  }
                  placeholder="+233 24 000 0000…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wimode`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Attendance Mode
                </label>
                <select
                  id={`${fid}-wimode`}
                  value={walkInForm.attendance_mode}
                  onChange={(e) =>
                    setWalkInForm((p) => ({
                      ...p,
                      attendance_mode: e.target.value as AttendanceMode,
                    }))
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="in_person">In-Person</option>
                  <option value="virtual">Virtual</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wiorg`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Organization
                </label>
                <input
                  id={`${fid}-wiorg`}
                  type="text"
                  autoComplete="off"
                  value={walkInForm.organization}
                  onChange={(e) => setWalkInForm((p) => ({ ...p, organization: e.target.value }))}
                  placeholder="Institution or company…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-wirole`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Job Title
                </label>
                <input
                  id={`${fid}-wirole`}
                  type="text"
                  autoComplete="off"
                  value={walkInForm.job_title}
                  onChange={(e) => setWalkInForm((p) => ({ ...p, job_title: e.target.value }))}
                  placeholder="Chief Financial Officer…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Optional Multi-Delegate Group Roster */}
            {walkInForm.booking_type === 'group' && (
              <fieldset className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Corporate / Group Delegate Roster ({walkInAttendees.length})
                  </legend>
                  <button
                    type="button"
                    onClick={() =>
                      setWalkInAttendees((prev) => [
                        ...prev,
                        {
                          full_name: '',
                          email: '',
                          phone: '',
                          organization: walkInForm.organization,
                          job_title: '',
                          dietary_requirements: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-[#0C6460] bg-white border border-[#0C6460]/30 rounded-lg hover:bg-[#EFFDFC]"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Add Delegate
                  </button>
                </div>
                {walkInAttendees.map((att, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-white border border-slate-200"
                  >
                    <input
                      type="text"
                      aria-label={`Delegate ${idx + 1} full name`}
                      placeholder="Full name…"
                      value={att.full_name}
                      onChange={(e) =>
                        setWalkInAttendees((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, full_name: e.target.value } : item
                          )
                        )
                      }
                      className="sm:col-span-4 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="email"
                      spellCheck={false}
                      aria-label={`Delegate ${idx + 1} email`}
                      placeholder="Email…"
                      value={att.email}
                      onChange={(e) =>
                        setWalkInAttendees((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, email: e.target.value } : item
                          )
                        )
                      }
                      className="sm:col-span-4 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      aria-label={`Delegate ${idx + 1} job title`}
                      placeholder="Role / Title…"
                      value={att.job_title}
                      onChange={(e) =>
                        setWalkInAttendees((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, job_title: e.target.value } : item
                          )
                        )
                      }
                      className="sm:col-span-3 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={walkInAttendees.length <= 1}
                      aria-label={`Remove delegate ${idx + 1}`}
                      onClick={() =>
                        setWalkInAttendees((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="sm:col-span-1 inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-40"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </fieldset>
            )}

            {/* Front-Desk Payment Settlement & Check-In Options */}
            <fieldset className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <legend className="text-xs font-bold uppercase tracking-wide text-slate-700 px-1">
                Front-Desk Payment &amp; Arrival Settlement
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${fid}-wipay`}
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Initial Settlement Status
                  </label>
                  <select
                    id={`${fid}-wipay`}
                    value={walkInForm.initial_payment_status}
                    onChange={(e) =>
                      setWalkInForm((p) => ({
                        ...p,
                        initial_payment_status: e.target.value as 'pending' | 'paid' | 'waived',
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="pending">Pending (Issue Proforma Invoice)</option>
                    <option value="paid">Paid at Desk / Verified Transfer (Confirm Now)</option>
                    <option value="waived">Waived / Complimentary Seat (Confirm Now)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-wiref`}
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Receipt / Bank / POS Reference (Optional)
                  </label>
                  <input
                    id={`${fid}-wiref`}
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    value={walkInForm.payment_reference}
                    onChange={(e) =>
                      setWalkInForm((p) => ({ ...p, payment_reference: e.target.value }))
                    }
                    placeholder="POS-2026-… or Bank Ref…"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs tabular-nums text-slate-700">
                <span>
                  Authoritative Fee Estimate ({walkInFeeEstimate.count} seat
                  {walkInFeeEstimate.count === 1 ? '' : 's'}
                  {walkInFeeEstimate.complimentary
                    ? ', Payment Waived'
                    : walkInFeeEstimate.earlyBird
                      ? ', Early Bird'
                      : ''}
                  {walkInFeeEstimate.discount > 0
                    ? `, Group -${formatCurrency(walkInFeeEstimate.discount, walkInFeeEstimate.currency)}`
                    : ''}
                  ):
                </span>
                <strong className="text-base text-[#024526]">
                  {walkInFeeEstimate.complimentary
                    ? `${walkInFeeEstimate.currency} 0 (Complimentary)`
                    : formatCurrency(walkInFeeEstimate.total, walkInFeeEstimate.currency)}
                </strong>
              </div>
            </fieldset>

            <div>
              <label
                htmlFor={`${fid}-winotes`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Coordinator Notes (Optional)
              </label>
              <textarea
                id={`${fid}-winotes`}
                rows={2}
                value={walkInForm.notes}
                onChange={(e) => setWalkInForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Walk-in Accra desk enrollment, PO number, or dietary notes…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap gap-5">
              {canCheckIn && (
                <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={walkInForm.check_in_immediately}
                    onChange={(e) =>
                      setWalkInForm((p) => ({ ...p, check_in_immediately: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Mark checked in immediately on arrival
                </label>
              )}
              <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={walkInForm.sms_opt_in}
                  onChange={(e) => setWalkInForm((p) => ({ ...p, sms_opt_in: e.target.checked }))}
                  className="w-4 h-4 accent-[#0C6460]"
                />
                SMS Confirmation Opt-In
              </label>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* BADGE TEMPLATE EDITOR MODAL */}
      <AdminDialog
        open={badgeModalOpen}
        onClose={() => setBadgeModalOpen(false)}
        title={badgeForm.id ? `Edit Badge Template: ${badgeForm.name}` : 'Create Badge Template'}
        description="Configure international PVC, thermal, summit, or A4 badge standards, role bands, and sponsor strips."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBadgeModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="badge-template-form"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Template'}
            </button>
          </>
        }
      >
        <form
          id="badge-template-form"
          onSubmit={(e) => void handleSaveBadgeTemplate(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${fid}-bname`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Template Name
              </label>
              <input
                id={`${fid}-bname`}
                type="text"
                required
                autoComplete="off"
                value={badgeForm.name}
                onChange={(e) => setBadgeForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Executive Summit A6 Credential…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-betype`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Event Type Scope
              </label>
              <select
                id={`${fid}-betype`}
                value={badgeForm.event_type}
                onChange={(e) => setBadgeForm((p) => ({ ...p, event_type: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {BADGE_EVENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${fid}-bpreset`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                International Badge Standard Preset
              </label>
              <select
                id={`${fid}-bpreset`}
                value={badgeForm.preset_standard}
                onChange={(e) => {
                  const nextPreset = e.target.value as BadgePresetStandard;
                  const spec = BADGE_PRESET_STANDARDS[nextPreset];
                  setBadgeForm((p) => ({
                    ...p,
                    preset_standard: nextPreset,
                    width_mm: nextPreset === 'custom' ? p.width_mm : spec.widthMm,
                    height_mm: nextPreset === 'custom' ? p.height_mm : spec.heightMm,
                    orientation: nextPreset === 'custom' ? p.orientation : spec.orientation,
                    print_mode: spec.recommendedPrintMode,
                  }));
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {Object.values(BADGE_PRESET_STANDARDS).map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-600 mt-1">
                {BADGE_PRESET_STANDARDS[badgeForm.preset_standard].description}
              </p>
            </div>
            <div>
              <label
                htmlFor={`${fid}-bpmode`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Default Printer Output Mode
              </label>
              <select
                id={`${fid}-bpmode`}
                value={badgeForm.print_mode}
                onChange={(e) =>
                  setBadgeForm((p) => ({ ...p, print_mode: e.target.value as BadgePrintMode }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="a4_sheet_cropmarks">
                  Multi-Up A4 Sheet with Hairline Crop Marks
                </option>
                <option value="thermal_single">
                  Single Direct Thermal Fanfold / Label Printer
                </option>
                <option value="pvc_direct">Direct CR80 PVC Card Printer (Fargo / Zebra / Evolis)</option>
              </select>
              <p className="text-[11px] text-slate-600 mt-1">
                Use case: {BADGE_PRESET_STANDARDS[badgeForm.preset_standard].useCase}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor={`${fid}-bori`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Orientation
              </label>
              <select
                id={`${fid}-bori`}
                disabled={badgeForm.preset_standard !== 'custom'}
                value={badgeForm.orientation}
                onChange={(e) =>
                  setBadgeForm((p) => ({
                    ...p,
                    orientation: e.target.value as 'portrait' | 'landscape',
                  }))
                }
                className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-600"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
            <div>
              <label
                htmlFor={`${fid}-bw`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Width (mm)
              </label>
              <input
                id={`${fid}-bw`}
                type="number"
                step="0.1"
                min={40}
                max={200}
                disabled={badgeForm.preset_standard !== 'custom'}
                value={badgeForm.width_mm}
                onChange={(e) => setBadgeForm((p) => ({ ...p, width_mm: Number(e.target.value) }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-bh`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Height (mm)
              </label>
              <input
                id={`${fid}-bh`}
                type="number"
                step="0.1"
                min={40}
                max={250}
                disabled={badgeForm.preset_standard !== 'custom'}
                value={badgeForm.height_mm}
                onChange={(e) => setBadgeForm((p) => ({ ...p, height_mm: Number(e.target.value) }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor={`${fid}-bpc`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Primary Color
              </label>
              <input
                id={`${fid}-bpc`}
                type="color"
                value={badgeForm.primary_color}
                onChange={(e) => setBadgeForm((p) => ({ ...p, primary_color: e.target.value }))}
                className="w-full h-11 p-1 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-bac`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Accent Band
              </label>
              <input
                id={`${fid}-bac`}
                type="color"
                value={badgeForm.accent_color}
                onChange={(e) => setBadgeForm((p) => ({ ...p, accent_color: e.target.value }))}
                className="w-full h-11 p-1 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-bbc`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Card Surface
              </label>
              <input
                id={`${fid}-bbc`}
                type="color"
                value={badgeForm.background_color}
                onChange={(e) => setBadgeForm((p) => ({ ...p, background_color: e.target.value }))}
                className="w-full h-11 p-1 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <AdminImageUploader
            label="Badge Logo (Optional)"
            value={badgeForm.logo_url}
            onChange={(url) => setBadgeForm((p) => ({ ...p, logo_url: url }))}
            folder="badges"
            aspectHint="logo"
            hint="Displayed in the physical lanyard badge header. Transparent PNG recommended; converted to WebP automatically."
            disabled={saving}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
            {[
              { key: 'show_qr' as const, label: 'Show Check-In QR Code' },
              { key: 'show_checkin_pin' as const, label: 'Show 6-Digit Check-In PIN' },
              { key: 'show_organization' as const, label: 'Show Organization Name' },
              { key: 'show_role_band' as const, label: 'Show Color-Coded Role Band' },
              { key: 'show_sponsors_strip' as const, label: 'Show Event Partners & Sponsors Strip' },
              { key: 'show_lanyard_slot' as const, label: 'Show Top Lanyard Slot Guide' },
              { key: 'is_default' as const, label: 'Set as Default Badge Template' },
            ].map((opt) => (
              <label
                key={opt.key}
                className="inline-flex items-center gap-2.5 min-h-[44px] text-sm text-slate-800 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={badgeForm[opt.key]}
                  onChange={(e) =>
                    setBadgeForm((p) => ({
                      ...p,
                      [opt.key]: e.target.checked,
                      ...(opt.key === 'show_role_band'
                        ? { show_role_ribbon: e.target.checked }
                        : {}),
                    }))
                  }
                  className="w-4 h-4 accent-[#0C6460]"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </form>
      </AdminDialog>

      {/* BATCH PRINT PREVIEW DIALOG */}
      <AdminDialog
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        title={`Print Physical Name Badges (${printAttendees.length})`}
        description="Choose thermal/PVC single-card output or multi-up A4 sheets with precision crop marks."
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
                ? 'Print Multi-Up A4 Sheet'
                : printOutputMode === 'pvc_direct'
                  ? 'Print Direct PVC Cards'
                  : 'Print Thermal Badges'}
            </button>
          </>
        }
      >
        {activeBadgeConfig && activeBadgeDims && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label
                    htmlFor={`${fid}-printmode`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Printer Output Mode
                  </label>
                  <select
                    id={`${fid}-printmode`}
                    value={printOutputMode}
                    onChange={(e) => setPrintOutputMode(e.target.value as BadgePrintMode)}
                    className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="a4_sheet_cropmarks">
                      Multi-Up A4 Sheet ({activeBadgeA4Grid?.perPage ?? 4}/page + Crop Marks)
                    </option>
                    <option value="thermal_single">
                      Single Thermal Fanfold / Label (1 badge/page)
                    </option>
                    <option value="pvc_direct">Direct PVC Card Printer (1 card/page)</option>
                  </select>
                </div>
                {printOutputMode === 'a4_sheet_cropmarks' && (
                  <label className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCropMarks}
                      onChange={(e) => setShowCropMarks(e.target.checked)}
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Hairline Trim Crop Marks
                  </label>
                )}
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                <span className="font-semibold text-slate-900">
                  {activeBadgeDims.preset.shortLabel}
                </span>{' '}
                · {activeBadgeDims.widthMm} × {activeBadgeDims.heightMm} mm (
                {formatStatusLabel(activeBadgeDims.orientation)})
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 justify-items-center py-2">
              {printAttendees.map((att) => (
                <BadgePrintCard
                  key={att.id}
                  attendee={{
                    id: att.id,
                    full_name: att.full_name,
                    organization: att.organization,
                    job_title: att.job_title,
                    role: 'delegate',
                    ticket_qr_code: att.ticket_qr_code,
                    checkin_pin: att.checkin_pin,
                    email: att.email,
                  }}
                  template={activeBadgeConfig}
                  eventTitle={eventTitleMap.get(att.event_id) || 'TSL Sustainability Academy'}
                  eventDates={
                    eventMap.get(att.event_id)?.start_date
                      ? formatDate(eventMap.get(att.event_id)!.start_date)
                      : undefined
                  }
                  eventLocation={eventMap.get(att.event_id)?.location_name}
                  orgName={settings.org_name || 'TSL Sustainability'}
                  orgLogoUrl={settings.logo_url}
                  sponsors={activeSponsors}
                  qrDataUrl={printQrMap[att.ticket_qr_code] || ''}
                  previewWidthPx={activeBadgeDims.orientation === 'landscape' ? 300 : 250}
                />
              ))}
            </div>
          </div>
        )}
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteEventTarget)}
        onClose={() => setDeleteEventTarget(null)}
        onConfirm={handleDeleteEvent}
        busy={saving}
        title="Delete Event"
        message={`Permanently delete "${deleteEventTarget?.title}"? Associated registrations will also be removed.`}
        confirmLabel="Delete Event"
      />

      <ConfirmDialog
        open={Boolean(deleteBadgeTarget)}
        onClose={() => setDeleteBadgeTarget(null)}
        onConfirm={handleDeleteBadgeTemplate}
        busy={saving}
        confirmDisabled={Boolean(deleteBadgeTarget?.is_default)}
        title="Delete Badge Template"
        message={
          deleteBadgeTarget?.is_default
            ? `"${deleteBadgeTarget.name}" is currently the active default physical badge template and cannot be deleted.`
            : `Permanently delete physical badge template "${deleteBadgeTarget?.name}"?`
        }
        confirmLabel="Delete Template"
      >
        {deleteBadgeTarget?.is_default && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
          >
            Assign another badge template as Default using the star action first, then return to
            delete this template.
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(regConfirmState)}
        onClose={() => setRegConfirmState(null)}
        onConfirm={handleConfirmRegMutation}
        busy={mutatingRegs}
        variant={regConfirmState?.action === 'delete' ? 'danger' : 'warning'}
        title={
          regConfirmState?.action === 'delete'
            ? regConfirmState.rows.length > 1
              ? `Delete ${regConfirmState.rows.length} Registrations`
              : 'Delete Registration'
            : regConfirmState && regConfirmState.rows.length > 1
              ? `Cancel ${regConfirmState.rows.length} Registrations`
              : 'Cancel Registration'
        }
        message={
          regConfirmState
            ? regConfirmState.action === 'delete'
              ? regConfirmState.rows.length > 1
                ? `Permanently delete ${regConfirmState.rows.length} selected registrations and their delegate QR passes? This cannot be undone.`
                : `Permanently delete registration ${regConfirmState.rows[0].registration_code} (${regConfirmState.rows[0].primary_contact_name}) and associated delegate QR passes?`
              : regConfirmState.rows.length > 1
                ? `Mark ${regConfirmState.rows.length} selected registrations as Cancelled?`
                : `Mark registration ${regConfirmState.rows[0].registration_code} (${regConfirmState.rows[0].primary_contact_name}) as Cancelled?`
            : ''
        }
        confirmLabel={
          regConfirmState?.action === 'delete'
            ? regConfirmState.rows.length > 1
              ? 'Delete Selected'
              : 'Delete Registration'
            : regConfirmState && regConfirmState.rows.length > 1
              ? 'Cancel Selected'
              : 'Cancel Registration'
        }
      />

      <ConfirmDialog
        open={Boolean(undoCheckInTarget)}
        onClose={() => setUndoCheckInTarget(null)}
        onConfirm={handleConfirmUndoCheckIn}
        busy={undoingCheckIn}
        variant="warning"
        title="Undo Delegate Check-In"
        message={`Record a check-out and revert check-in status for ${undoCheckInTarget?.full_name} (${undoCheckInTarget?.ticket_qr_code})? This will be recorded in attendance logs and audit history.`}
        confirmLabel="Undo Check-In"
      />

      {/* OFFICIAL A4 INVOICE / RECEIPT MODAL */}
      <InvoiceModal
        open={invoiceModalOpen}
        invoice={activeInvoice}
        loading={invoiceLoading}
        error={invoiceError}
        onClose={() => {
          setInvoiceModalOpen(false);
          setInvoiceEmailStatus(null);
        }}
        orgName={settings.org_name || 'TSL Sustainability Ltd'}
        orgAddress={settings.address}
        orgEmail={settings.primary_email}
        orgPhone={settings.support_phone}
        orgLogoUrl={settings.logo_url}
        onEmailInvoice={
          canManageRegistrations && activeInvoice
            ? () =>
                void handleEmailInvoice(
                  activeInvoice.id,
                  activeInvoice.registration_id ?? undefined
                )
            : undefined
        }
        emailing={emailingInvoice}
        emailStatus={invoiceEmailStatus}
      />
    </div>
  );
}

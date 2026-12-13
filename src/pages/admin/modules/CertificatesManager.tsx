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
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  FileBadge2,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Json, TableRow } from '../../../lib/database.types';
import { useCms } from '../../../context/CmsContext';
import { useAdmin } from '../../../components/admin/AdminContext';
import {
  AdminDataTable,
  type BulkAction,
  type TableColumn,
} from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import { formatDate, formatNumber, generateCode, logAudit } from '../../../components/admin/adminUtils';
import {
  CERTIFICATE_LAYOUT_PRESETS,
  CertificateRenderer,
  renderCertificateBody,
  triggerCertificatePrint,
  type CertificateLayoutStyle,
  type CertificateSignatory,
  type CertificateTemplateConfig,
} from '../../../components/shared/CertificateRenderer';

type CertTemplateRow = TableRow<'certificate_templates'>;
type IssuedCertRow = TableRow<'issued_certificates'>;
type EventRow = Pick<
  TableRow<'events'>,
  'id' | 'title' | 'end_date' | 'program_id' | 'certificate_template_id'
>;
type AttendeeRow = TableRow<'registration_attendees'>;

type CertTab = 'designer' | 'issued';

const EVENT_TYPE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'workshop', label: 'Executive Workshop' },
  { value: 'summit', label: 'Summit / Forum' },
  { value: 'webinar', label: 'Webinar' },
  { value: 'clinic', label: 'Technical Clinic' },
  { value: 'masterclass', label: 'Masterclass' },
  { value: 'conference', label: 'Conference' },
  { value: 'training', label: 'Academy Training' },
  { value: 'all', label: 'All Event Types' },
];

const EVENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_TYPE_OPTIONS.map((o) => [o.value, o.label])
);

interface SignatoryDraft {
  name: string;
  title: string;
  organization: string;
  signing_mode: 'digital' | 'manual';
  signature_url: string;
}

interface TemplateFormState {
  id?: string;
  name: string;
  event_type: string;
  program_type: string;
  layout_style: CertificateLayoutStyle;
  description: string;
  orientation: 'landscape' | 'portrait';
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  border_style: string;
  background_pattern: string;
  background_image_url: string;
  logo_url: string;
  partner_logo_url: string;
  title_text: string;
  subtitle_text: string;
  body_template: string;
  footer_note: string;
  cpd_hours_label: string;
  seal_text: string;
  show_seal: boolean;
  show_qr: boolean;
  show_border: boolean;
  enable_digital_signatures: boolean;
  signatories: SignatoryDraft[];
  is_default: boolean;
}

const DEFAULT_BODY =
  'This certifies that {{participant_name}} of {{organization}} has successfully completed {{program_title}} delivered by TSL Sustainability Academy on {{completion_date}}.';

const DEFAULT_SIGNATORIES: SignatoryDraft[] = [
  {
    name: 'Dr.-Ing. Shelter Lotsu',
    title: 'Founder & CEO',
    organization: 'TSL Sustainability',
    signing_mode: 'manual',
    signature_url: '',
  },
  {
    name: 'Ms. Abiba Nibalanaa Umar',
    title: 'Executive Coordinator',
    organization: 'TSL Academy',
    signing_mode: 'manual',
    signature_url: '',
  },
];

const EMPTY_TEMPLATE: TemplateFormState = {
  name: '',
  event_type: 'workshop',
  program_type: 'academy_workshop',
  layout_style: 'classic_institutional',
  description: '',
  orientation: 'landscape',
  primary_color: '#024526',
  secondary_color: '#0C6460',
  accent_color: '#B45309',
  border_style: 'executive_double_gold',
  background_pattern: 'subtle_botanical_grid',
  background_image_url: '',
  logo_url: '',
  partner_logo_url: '',
  title_text: 'Certificate of Executive Completion',
  subtitle_text: 'TSL Sustainability Academy — ISSB Training Partner',
  body_template: DEFAULT_BODY,
  footer_note:
    'Issued in Accra, Ghana. Verify credential standing via the TSL Sustainability public verification portal or QR seal.',
  cpd_hours_label: '16 Executive CPD Hours',
  seal_text: 'TSL ACADEMY · ISSB TRAINING PARTNER',
  show_seal: true,
  show_qr: true,
  show_border: true,
  enable_digital_signatures: true,
  signatories: DEFAULT_SIGNATORIES.map((s) => ({ ...s })),
  is_default: false,
};

const DYNAMIC_TOKENS = [
  '{{participant_name}}',
  '{{program_title}}',
  '{{organization}}',
  '{{completion_date}}',
  '{{certificate_id}}',
  '{{cpd_hours}}',
] as const;

const TAB_KEYS: readonly CertTab[] = ['designer', 'issued'] as const;

function parseSignatoriesDraft(raw: Json): SignatoryDraft[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_SIGNATORIES.map((s) => ({ ...s }));
  }
  const parsed: SignatoryDraft[] = [];
  for (const item of raw) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      parsed.push({
        name: String(rec.name ?? ''),
        title: String(rec.title ?? rec.role ?? ''),
        organization: String(rec.organization ?? ''),
        signing_mode: rec.signing_mode === 'digital' ? 'digital' : 'manual',
        signature_url: typeof rec.signature_url === 'string' ? rec.signature_url : '',
      });
    } else if (typeof item === 'string') {
      parsed.push({
        name: item,
        title: '',
        organization: '',
        signing_mode: 'manual',
        signature_url: '',
      });
    }
    if (parsed.length >= 3) break;
  }
  return parsed.length > 0 ? parsed : DEFAULT_SIGNATORIES.map((s) => ({ ...s }));
}

function serializeSignatories(list: SignatoryDraft[]): Json {
  return list
    .filter((s) => s.name.trim() || s.title.trim())
    .slice(0, 3)
    .map((s) => ({
      name: s.name.trim(),
      title: s.title.trim(),
      role: s.title.trim(),
      organization: s.organization.trim() || null,
      signing_mode: s.signing_mode,
      signature_url: s.signature_url.trim() || null,
    })) as unknown as Json;
}

function toRendererTemplateConfig(form: TemplateFormState): CertificateTemplateConfig {
  const normalizedSigs: CertificateSignatory[] = form.signatories
    .filter((s) => s.name.trim() || s.title.trim())
    .slice(0, 3)
    .map((s) => ({
      name: s.name.trim() || 'Authorized Signatory',
      title: s.title.trim() || 'TSL Academy',
      organization: s.organization.trim() || null,
      signing_mode: s.signing_mode,
      signature_url: s.signature_url.trim() || null,
    }));

  return {
    id: form.id,
    name: form.name,
    event_type: form.event_type,
    program_type: form.program_type,
    layout_style: form.layout_style,
    orientation: form.orientation,
    primary_color: form.primary_color,
    secondary_color: form.secondary_color,
    accent_color: form.accent_color,
    border_style: form.border_style,
    background_image_url: form.background_image_url || null,
    logo_url: form.logo_url || null,
    partner_logo_url: form.partner_logo_url || null,
    title_text: form.title_text,
    subtitle_text: form.subtitle_text,
    body_template: form.body_template,
    footer_note: form.footer_note || null,
    cpd_hours_label: form.cpd_hours_label || null,
    seal_text: form.seal_text || null,
    show_seal: form.show_seal,
    show_qr: form.show_qr,
    show_qr_verification: form.show_qr,
    show_border: form.show_border,
    enable_digital_signatures: form.enable_digital_signatures,
    signatories: normalizedSigs,
  };
}

function rowToRendererConfig(row: CertTemplateRow): CertificateTemplateConfig {
  const sigs = parseSignatoriesDraft(row.signatories).map((s) => ({
    name: s.name || 'Authorized Signatory',
    title: s.title || 'TSL Academy',
    organization: s.organization || null,
    signing_mode: s.signing_mode,
    signature_url: s.signature_url || null,
  }));

  return {
    id: row.id,
    name: row.name,
    event_type: row.event_type,
    program_type: row.program_type,
    layout_style: row.layout_style,
    orientation: row.orientation,
    primary_color: row.primary_color,
    secondary_color: row.secondary_color,
    accent_color: row.accent_color,
    border_style: row.border_style,
    background_image_url: row.background_image_url,
    logo_url: row.logo_url,
    partner_logo_url: row.partner_logo_url,
    title_text: row.title_text,
    subtitle_text: row.subtitle_text,
    body_template: row.body_template,
    footer_note: row.footer_note,
    cpd_hours_label: row.cpd_hours_label,
    seal_text: row.seal_text,
    show_seal: row.show_seal,
    show_qr: row.show_qr && row.show_qr_verification,
    show_qr_verification: row.show_qr_verification,
    show_border: row.show_border,
    enable_digital_signatures: row.enable_digital_signatures,
    signatories: sigs,
  };
}

interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

async function loadImageForPdf(url: string | null | undefined): Promise<LoadedPdfImage | null> {
  const trimmed = (url ?? '').trim();
  if (!trimmed || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: LoadedPdfImage | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          finish(null);
          return;
        }
        const maxDim = 600;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(natW * scale));
        canvas.height = Math.max(1, Math.round(natH * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        finish({ dataUrl, width: canvas.width, height: canvas.height });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = trimmed;
  });
}

export function CertificatesManager() {
  const { settings } = useCms();
  const { actor, hasPermission, notify } = useAdmin();
  const canManageCerts = hasPermission('certificates.manage');
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: CertTab = searchParams.get('tab') === 'issued' ? 'issued' : 'designer';
  const fid = useId();
  const tabRefs = useRef<Partial<Record<CertTab, HTMLButtonElement | null>>>({});

  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<CertTemplateRow[]>([]);
  const [issued, setIssued] = useState<IssuedCertRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('all_filter');

  // Designer state
  const [form, setForm] = useState<TemplateFormState>(EMPTY_TEMPLATE);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deleteTplTarget, setDeleteTplTarget] = useState<CertTemplateRow | null>(null);

  // Issue Certificate Modal (Individual OR Bulk Checked-In)
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueMode, setIssueMode] = useState<'individual' | 'bulk'>('bulk');
  const [indForm, setIndForm] = useState({
    recipient_name: '',
    recipient_email: '',
    organization: '',
    program_title: '',
    event_id: '',
    template_id: '',
    completion_date: new Date().toISOString().slice(0, 10),
  });
  const [bulkEventId, setBulkEventId] = useState('');
  const [bulkTemplateId, setBulkTemplateId] = useState('');
  const [issuing, setIssuing] = useState(false);

  // Actions: Copy link, Single & Bulk Revoke/Reinstate/Delete ConfirmDialog, Print target
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = useState<{
    rows: IssuedCertRow[];
    targetStatus: 'valid' | 'revoked';
    clearSelection?: () => void;
  } | null>(null);
  const [deleteCertsConfirm, setDeleteCertsConfirm] = useState<{
    rows: IssuedCertRow[];
    clearSelection?: () => void;
  } | null>(null);
  const [mutatingStatus, setMutatingStatus] = useState(false);
  const [printCert, setPrintCert] = useState<{
    cert: IssuedCertRow;
    template: CertTemplateRow;
  } | null>(null);

  const mapRowToForm = useCallback((tpl: CertTemplateRow): TemplateFormState => {
    const layoutKey =
      tpl.layout_style && tpl.layout_style in CERTIFICATE_LAYOUT_PRESETS
        ? (tpl.layout_style as CertificateLayoutStyle)
        : 'classic_institutional';
    return {
      id: tpl.id,
      name: tpl.name,
      event_type: tpl.event_type || 'workshop',
      program_type: tpl.program_type || 'academy_workshop',
      layout_style: layoutKey,
      description: tpl.description ?? '',
      orientation: tpl.orientation,
      primary_color: tpl.primary_color || '#024526',
      secondary_color: tpl.secondary_color || '#0C6460',
      accent_color: tpl.accent_color || '#B45309',
      border_style: tpl.border_style || 'executive_double_gold',
      background_pattern: tpl.background_pattern || 'subtle_botanical_grid',
      background_image_url: tpl.background_image_url ?? '',
      logo_url: tpl.logo_url ?? '',
      partner_logo_url: tpl.partner_logo_url ?? '',
      title_text: tpl.title_text ?? 'Certificate of Completion',
      subtitle_text: tpl.subtitle_text ?? '',
      body_template: tpl.body_template ?? DEFAULT_BODY,
      footer_note: tpl.footer_note ?? '',
      cpd_hours_label: tpl.cpd_hours_label ?? '',
      seal_text: tpl.seal_text ?? 'TSL ACADEMY · ISSB TRAINING PARTNER',
      show_seal: tpl.show_seal !== false,
      show_qr: tpl.show_qr !== false && tpl.show_qr_verification !== false,
      show_border: tpl.show_border !== false,
      enable_digital_signatures: tpl.enable_digital_signatures !== false,
      signatories: parseSignatoriesDraft(tpl.signatories),
      is_default: tpl.is_default,
    };
  }, []);

  const loadTemplateIntoForm = useCallback(
    (tpl: CertTemplateRow) => {
      setForm(mapRowToForm(tpl));
    },
    [mapRowToForm]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, issRes, evRes, attRes] = await Promise.all([
        supabase
          .from('certificate_templates')
          .select('*')
          .order('is_default', { ascending: false })
          .order('event_type', { ascending: true })
          .order('name', { ascending: true }),
        supabase.from('issued_certificates').select('*').order('created_at', { ascending: false }),
        supabase
          .from('events')
          .select('id, title, end_date, program_id, certificate_template_id')
          .order('start_date', { ascending: false }),
        supabase.from('registration_attendees').select('*'),
      ]);

      const firstErr = tplRes.error || issRes.error || evRes.error || attRes.error;
      if (firstErr) {
        notify('error', firstErr.message);
      }

      const tplData = tplRes.data ?? [];
      if (!tplRes.error) setTemplates(tplData);
      if (!issRes.error) setIssued(issRes.data ?? []);
      if (!evRes.error) setEvents(evRes.data ?? []);
      if (!attRes.error) setAttendees(attRes.data ?? []);

      setForm((prev) => {
        if (prev.id || tplData.length === 0) return prev;
        const def = tplData.find((t) => t.is_default) ?? tplData[0];
        return mapRowToForm(def);
      });
    } finally {
      setLoading(false);
    }
  }, [mapRowToForm, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const setTab = (tab: CertTab) => {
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

  const filteredTemplates = useMemo(() => {
    if (eventTypeFilter === 'all_filter') return templates;
    return templates.filter((t) => (t.event_type || 'workshop') === eventTypeFilter);
  }, [templates, eventTypeFilter]);

  const kpis = useMemo(() => {
    const validCount = issued.filter((c) => c.status === 'valid').length;
    const revokedCount = issued.filter((c) => c.status === 'revoked').length;
    const pendingCheckedIn = attendees.filter((a) => a.checked_in && !a.certificate_issued).length;
    const defaultTpl = templates.find((t) => t.is_default)?.name ?? 'None set';
    return { validCount, revokedCount, pendingCheckedIn, defaultTpl };
  }, [issued, attendees, templates]);

  const buildTemplatePayload = (state: TemplateFormState, overrides?: { name?: string; is_default?: boolean }) => ({
    name: (overrides?.name ?? state.name).trim(),
    event_type: state.event_type || 'workshop',
    program_type: state.program_type.trim() || state.event_type || 'academy_workshop',
    layout_style: state.layout_style,
    description: state.description.trim() || null,
    orientation: state.orientation,
    primary_color: state.primary_color,
    secondary_color: state.secondary_color,
    accent_color: state.accent_color,
    border_style: state.border_style,
    background_pattern: state.background_pattern,
    background_image_url: state.background_image_url.trim() || null,
    logo_url: state.logo_url.trim() || null,
    partner_logo_url: state.partner_logo_url.trim() || null,
    title_text: state.title_text.trim() || null,
    subtitle_text: state.subtitle_text.trim() || null,
    body_template: state.body_template.trim() || DEFAULT_BODY,
    footer_note: state.footer_note.trim() || null,
    cpd_hours_label: state.cpd_hours_label.trim() || null,
    seal_text: state.seal_text.trim() || null,
    show_seal: state.show_seal,
    show_qr: state.show_qr,
    show_qr_verification: state.show_qr,
    show_border: state.show_border,
    enable_digital_signatures: state.enable_digital_signatures,
    signatories: serializeSignatories(state.signatories),
    is_default: overrides?.is_default ?? state.is_default,
  });

  // --- Template Designer CRUD, Duplicate & Set Default ---
  const handleSaveTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageCerts) {
      notify('error', 'You do not have permission to edit certificate templates.');
      return;
    }
    if (!form.name.trim()) {
      notify('error', 'Template name is required.');
      return;
    }
    setSavingTemplate(true);
    const previousDefaultId = templates.find((t) => t.is_default && t.id !== form.id)?.id ?? null;
    let clearedPreviousDefault = false;
    try {
      if (form.is_default && previousDefaultId) {
        const clearQ = supabase
          .from('certificate_templates')
          .update({ is_default: false })
          .eq('is_default', true);
        const { error: clearErr } = form.id ? await clearQ.neq('id', form.id) : await clearQ;
        if (clearErr) throw clearErr;
        clearedPreviousDefault = true;
      }

      const payload = buildTemplatePayload(form);

      if (form.id) {
        const { error } = await supabase
          .from('certificate_templates')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'certificate_template.update',
          entityType: 'certificate_templates',
          entityId: form.id,
          summary: `Updated certificate template "${payload.name}" (${payload.event_type}, ${payload.layout_style}, digitalSigs=${payload.enable_digital_signatures})`,
        });
      } else {
        const { data, error } = await supabase
          .from('certificate_templates')
          .insert(payload)
          .select('*')
          .single();
        if (error) throw error;
        setForm((p) => ({ ...p, id: data.id }));
        await logAudit(actor, {
          action: 'certificate_template.create',
          entityType: 'certificate_templates',
          entityId: data.id,
          summary: `Created certificate template "${payload.name}" (${payload.event_type}, ${payload.layout_style})`,
        });
      }

      notify('success', `Saved certificate template "${payload.name}".`);
      await loadAll();
    } catch (err) {
      if (clearedPreviousDefault && previousDefaultId) {
        await supabase
          .from('certificate_templates')
          .update({ is_default: true })
          .eq('id', previousDefaultId);
      }
      notify('error', err instanceof Error ? err.message : 'Unable to save certificate template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDuplicateTemplate = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to duplicate certificate templates.');
      return;
    }
    const baseName = form.name.trim() || 'Certificate Template';
    const copyName = `${baseName} (Copy)`;
    setSavingTemplate(true);
    try {
      const payload = buildTemplatePayload(form, { name: copyName, is_default: false });
      const { data, error } = await supabase
        .from('certificate_templates')
        .insert(payload)
        .select('*')
        .single();
      if (error) throw error;

      await logAudit(actor, {
        action: 'certificate_template.duplicate',
        entityType: 'certificate_templates',
        entityId: data.id,
        summary: `Duplicated certificate template "${baseName}" as "${copyName}"`,
      });
      loadTemplateIntoForm(data);
      notify('success', `Duplicated template as "${copyName}".`);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to duplicate template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleSetDefaultTemplate = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to change the default template.');
      return;
    }
    if (!form.id) {
      setForm((p) => ({ ...p, is_default: true }));
      notify('info', 'Marked as default. Save the template to apply.');
      return;
    }
    if (form.is_default) return;
    setSavingTemplate(true);
    const previousDefaultId = templates.find((t) => t.is_default && t.id !== form.id)?.id ?? null;
    let clearedPreviousDefault = false;
    try {
      if (previousDefaultId) {
        const { error: clearErr } = await supabase
          .from('certificate_templates')
          .update({ is_default: false })
          .eq('is_default', true)
          .neq('id', form.id);
        if (clearErr) throw clearErr;
        clearedPreviousDefault = true;
      }
      const { error } = await supabase
        .from('certificate_templates')
        .update({ is_default: true })
        .eq('id', form.id);
      if (error) throw error;

      setForm((p) => ({ ...p, is_default: true }));
      await logAudit(actor, {
        action: 'certificate_template.set_default',
        entityType: 'certificate_templates',
        entityId: form.id,
        summary: `Set "${form.name}" as default certificate template`,
      });
      notify('success', `"${form.name}" is now the default certificate template.`);
      await loadAll();
    } catch (err) {
      if (clearedPreviousDefault && previousDefaultId) {
        await supabase
          .from('certificate_templates')
          .update({ is_default: true })
          .eq('id', previousDefaultId);
      }
      notify('error', err instanceof Error ? err.message : 'Unable to set default template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to delete certificate templates.');
      return;
    }
    if (!deleteTplTarget) return;
    if (deleteTplTarget.is_default) {
      notify(
        'error',
        'Cannot delete the active default certificate template. Set another template as default first.'
      );
      return;
    }
    setSavingTemplate(true);
    try {
      const { data: deleted, error } = await supabase
        .from('certificate_templates')
        .delete()
        .eq('id', deleteTplTarget.id)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'Certificate template could not be deleted. Your role may lack permission or the template was already removed.'
        );
      }
      await logAudit(actor, {
        action: 'certificate_template.delete',
        entityType: 'certificate_templates',
        entityId: deleteTplTarget.id,
        summary: `Deleted certificate template "${deleteTplTarget.name}"`,
      });
      notify('success', `Deleted template "${deleteTplTarget.name}".`);
      setDeleteTplTarget(null);
      setForm(EMPTY_TEMPLATE);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSavingTemplate(false);
    }
  };

  // --- Eligible Checked-In Attendees for Bulk Issue ---
  const eligibleBulkAttendees = useMemo(() => {
    if (!bulkEventId) return [];
    return attendees.filter(
      (a) => a.event_id === bulkEventId && a.checked_in && !a.certificate_issued
    );
  }, [attendees, bulkEventId]);

  const openIssueModal = (mode: 'individual' | 'bulk' = 'bulk') => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to issue certificates.');
      return;
    }
    const defTpl = templates.find((t) => t.is_default)?.id ?? templates[0]?.id ?? '';
    setIndForm({
      recipient_name: '',
      recipient_email: '',
      organization: '',
      program_title: '',
      event_id: '',
      template_id: defTpl,
      completion_date: new Date().toISOString().slice(0, 10),
    });
    setBulkTemplateId(defTpl);
    const eventWithPending =
      events.find((ev) =>
        attendees.some((a) => a.event_id === ev.id && a.checked_in && !a.certificate_issued)
      ) ?? events[0];
    setBulkEventId(eventWithPending?.id ?? '');
    setIssueMode(mode);
    setIssueOpen(true);
  };

  const handleIssueIndividual = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageCerts) {
      notify('error', 'You do not have permission to issue certificates.');
      return;
    }
    if (!indForm.recipient_name.trim() || !indForm.program_title.trim()) {
      notify('error', 'Recipient name and program title are required.');
      return;
    }

    setIssuing(true);
    try {
      const code = generateCode('TSL-CERT', 6);
      const linkedEvent = events.find((ev) => ev.id === indForm.event_id);
      const { data, error } = await supabase
        .from('issued_certificates')
        .insert({
          certificate_code: code,
          event_id: indForm.event_id || null,
          program_id: linkedEvent?.program_id ?? null,
          template_id: indForm.template_id || null,
          recipient_name: indForm.recipient_name.trim(),
          recipient_email: indForm.recipient_email.trim().toLowerCase() || null,
          organization: indForm.organization.trim() || null,
          program_title: indForm.program_title.trim(),
          completion_date: indForm.completion_date || new Date().toISOString().slice(0, 10),
          issue_date: new Date().toISOString().slice(0, 10),
          status: 'valid',
          rendered_metadata: {
            issued_by: actor.email,
            verification_path: `/verify/${code}`,
          } as Json,
        })
        .select('id')
        .single();
      if (error) throw error;

      await logAudit(actor, {
        action: 'certificate.issue',
        entityType: 'issued_certificates',
        entityId: data.id,
        summary: `Issued certificate ${code} to ${indForm.recipient_name.trim()}`,
      });
      notify('success', `Issued certificate ${code} for ${indForm.recipient_name.trim()}.`);
      setIssueOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to issue certificate.');
    } finally {
      setIssuing(false);
    }
  };

  const handleBulkIssue = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to bulk-issue certificates.');
      return;
    }
    const ev = events.find((e) => e.id === bulkEventId);
    if (!ev || eligibleBulkAttendees.length === 0) {
      notify('info', 'No eligible checked-in delegates pending certificates for this event.');
      return;
    }

    setIssuing(true);
    try {
      const completionDate = ev.end_date.slice(0, 10);
      const issueDate = new Date().toISOString().slice(0, 10);
      const templateId = bulkTemplateId || ev.certificate_template_id || null;

      let count = 0;
      const failures: string[] = [];
      for (const att of eligibleBulkAttendees) {
        const code = generateCode('TSL-CERT', 6);
        const { error: insErr } = await supabase.from('issued_certificates').insert({
          certificate_code: code,
          event_id: ev.id,
          program_id: ev.program_id ?? null,
          attendee_id: att.id,
          template_id: templateId,
          recipient_name: att.full_name,
          recipient_email: att.email,
          organization: att.organization,
          program_title: ev.title,
          completion_date: completionDate,
          issue_date: issueDate,
          status: 'valid',
          rendered_metadata: {
            issued_by: actor.email,
            bulk_batch: true,
          } as Json,
        });
        if (insErr) {
          failures.push(`${att.full_name}: ${insErr.message}`);
          continue;
        }
        const { error: attUpdErr } = await supabase
          .from('registration_attendees')
          .update({ certificate_issued: true, certificate_code: code })
          .eq('id', att.id);
        if (attUpdErr) {
          failures.push(`${att.full_name} (delegate status sync): ${attUpdErr.message}`);
        }
        count += 1;
      }

      if (count > 0) {
        await logAudit(actor, {
          action: 'certificates.bulk_issue',
          entityType: 'issued_certificates',
          entityId: ev.id,
          summary: `Bulk issued ${count} certificate(s) for "${ev.title}"`,
          metadata: { count, failed: failures.length, event_id: ev.id },
        });
      }

      if (failures.length > 0 && count === 0) {
        notify('error', `Bulk issuance failed for ${failures.length} delegate(s): ${failures[0]}`);
        return;
      }

      if (failures.length > 0) {
        notify(
          'error',
          `Issued ${count} certificate(s), but ${failures.length} delegate(s) failed: ${failures[0]}`
        );
      } else {
        notify('success', `Issued ${count} certificate(s) for checked-in delegates.`);
      }
      setIssueOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk issuance encountered an error.');
    } finally {
      setIssuing(false);
    }
  };

  // --- PDF Download via jsPDF (honors digital signatures vs manual wet-ink space) ---
  const handleDownloadPdf = async (cert: IssuedCertRow) => {
    const tpl =
      templates.find((t) => t.id === cert.template_id) ??
      templates.find((t) => t.is_default) ??
      templates[0];
    const orientation = tpl?.orientation === 'portrait' ? 'portrait' : 'landscape';
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    const primary = tpl?.primary_color || '#024526';
    const secondary = tpl?.secondary_color || '#0C6460';
    const accent = tpl?.accent_color || '#B45309';

    doc.setFillColor('#FFFFFF');
    doc.rect(0, 0, w, h, 'F');

    if (tpl?.show_border !== false) {
      doc.setDrawColor(primary);
      doc.setLineWidth(2.4);
      doc.rect(9, 9, w - 18, h - 18);
      doc.setDrawColor(accent);
      doc.setLineWidth(0.9);
      doc.rect(13.5, 13.5, w - 27, h - 27);
    }

    const [primaryLogo, partnerLogo] = await Promise.all([
      loadImageForPdf(tpl?.logo_url || settings.logo_url),
      loadImageForPdf(tpl?.partner_logo_url),
    ]);

    let cursorY = orientation === 'portrait' ? 30 : 25;
    const fitLogo = (img: LoadedPdfImage, maxW: number, maxH: number) => {
      const ratio = Math.min(maxW / img.width, maxH / img.height);
      return { lw: img.width * ratio, lh: img.height * ratio };
    };

    if (primaryLogo && partnerLogo) {
      const pDim = fitLogo(primaryLogo, 44, 14);
      const sDim = fitLogo(partnerLogo, 44, 14);
      const gap = 10;
      const startX = (w - (pDim.lw + gap + sDim.lw)) / 2;
      doc.addImage(primaryLogo.dataUrl, 'PNG', startX, cursorY - 6, pDim.lw, pDim.lh);
      doc.addImage(partnerLogo.dataUrl, 'PNG', startX + pDim.lw + gap, cursorY - 6, sDim.lw, sDim.lh);
      cursorY += Math.max(pDim.lh, sDim.lh) + 8;
    } else if (primaryLogo) {
      const pDim = fitLogo(primaryLogo, 50, 15);
      doc.addImage(primaryLogo.dataUrl, 'PNG', (w - pDim.lw) / 2, cursorY - 6, pDim.lw, pDim.lh);
      cursorY += pDim.lh + 8;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(secondary);
      doc.text('TSL SUSTAINABILITY ACADEMY', w / 2, cursorY + 2, { align: 'center' });
      cursorY += 12;
    }

    const maxTextWidth = w - (orientation === 'portrait' ? 46 : 56);
    const titleFontSize = orientation === 'portrait' ? 23 : 27;
    doc.setFont('times', 'bold');
    doc.setFontSize(titleFontSize);
    doc.setTextColor(primary);
    const titleLines = doc.splitTextToSize(
      tpl?.title_text || 'Certificate of Executive Completion',
      maxTextWidth
    ) as string[];
    cursorY += 4;
    doc.text(titleLines, w / 2, cursorY, { align: 'center' });
    cursorY += titleLines.length * (titleFontSize * 0.42) + 2;

    if (tpl?.subtitle_text) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(secondary);
      const subtitleLines = doc.splitTextToSize(tpl.subtitle_text, maxTextWidth) as string[];
      doc.text(subtitleLines, w / 2, cursorY, { align: 'center' });
      cursorY += subtitleLines.length * 5 + 3;
    }

    if (tpl?.cpd_hours_label) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(accent);
      doc.text(tpl.cpd_hours_label.toUpperCase(), w / 2, cursorY, { align: 'center' });
      cursorY += 6;
    }

    doc.setDrawColor(accent);
    doc.setLineWidth(0.8);
    doc.line(w / 2 - 36, cursorY, w / 2 + 36, cursorY);
    cursorY += orientation === 'portrait' ? 15 : 12;

    const nameFontSize = orientation === 'portrait' ? 25 : 29;
    doc.setFont('times', 'bold');
    doc.setFontSize(nameFontSize);
    doc.setTextColor('#0F172A');
    const nameLines = doc.splitTextToSize(cert.recipient_name, maxTextWidth) as string[];
    doc.text(nameLines, w / 2, cursorY, { align: 'center' });
    cursorY += nameLines.length * (nameFontSize * 0.42) + 2;

    if (cert.organization) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(secondary);
      const orgLines = doc.splitTextToSize(cert.organization, maxTextWidth) as string[];
      doc.text(orgLines, w / 2, cursorY, { align: 'center' });
      cursorY += orgLines.length * 5.5 + 6;
    } else {
      cursorY += 5;
    }

    const bodyText = renderCertificateBody(tpl?.body_template || DEFAULT_BODY, {
      certificate_code: cert.certificate_code,
      recipient_name: cert.recipient_name,
      organization: cert.organization,
      program_title: cert.program_title,
      completion_date: cert.completion_date,
      issue_date: cert.issue_date,
      cpd_credits: tpl?.cpd_hours_label,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11.5);
    doc.setTextColor('#1E293B');
    const wrappedBody = doc.splitTextToSize(bodyText, w - (orientation === 'portrait' ? 52 : 68));
    doc.text(wrappedBody, w / 2, cursorY, { align: 'center' });

    // Signatories (supports Digital transparent images OR clean wet-ink space)
    const sigs = tpl ? parseSignatoriesDraft(tpl.signatories) : [];
    const enableDigital = tpl?.enable_digital_signatures !== false;
    const showQr = tpl?.show_qr !== false && tpl?.show_qr_verification !== false;
    const sigY = h - (orientation === 'portrait' ? 54 : 42);

    if (sigs.length > 0) {
      const loadedSigImages = await Promise.all(
        sigs.map((sig) =>
          enableDigital && sig.signing_mode === 'digital' && sig.signature_url
            ? loadImageForPdf(sig.signature_url)
            : Promise.resolve(null)
        )
      );

      const sigLeft = 24;
      const sigRight = showQr ? w - 52 : w - 24;
      const span = (sigRight - sigLeft) / sigs.length;
      const maxSigWidth = Math.max(36, span - 8);

      sigs.forEach((sig, i) => {
        const cx = sigLeft + span * i + span / 2;
        const lineHalf = Math.min(28, maxSigWidth / 2);
        const sigImg = loadedSigImages[i];
        if (sigImg) {
          const fitted = fitLogo(sigImg, 34, 13);
          doc.addImage(sigImg.dataUrl, 'PNG', cx - fitted.lw / 2, sigY - fitted.lh - 1.5, fitted.lw, fitted.lh);
        }
        doc.setDrawColor(secondary);
        doc.setLineWidth(0.45);
        doc.line(cx - lineHalf, sigY, cx + lineHalf, sigY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor('#0F172A');
        const sigNameLines = doc.splitTextToSize(sig.name, maxSigWidth) as string[];
        doc.text(sigNameLines, cx, sigY + 5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor('#475569');
        const roleText = [sig.title, sig.organization].filter(Boolean).join(', ');
        const sigRoleLines = doc.splitTextToSize(roleText, maxSigWidth) as string[];
        doc.text(sigRoleLines, cx, sigY + 5 + sigNameLines.length * 4.2, { align: 'center' });
      });
    }

    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://tslsustainability.com';
    const verifyUrl = `${origin}/verify/${cert.certificate_code}`;
    if (showQr) {
      try {
        const qrImg = await QRCode.toDataURL(verifyUrl, { width: 160, margin: 1 });
        doc.addImage(qrImg, 'PNG', w - 42, h - 48, 22, 22);
      } catch {
        // Skip QR if generation fails
      }
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor('#475569');
    doc.text(`ID: ${cert.certificate_code} · Verify: ${verifyUrl}`, 18, h - 17);

    doc.save(`${cert.certificate_code}.pdf`);
    notify('success', `Downloaded ${cert.certificate_code}.pdf.`);
  };

  const handlePrintCertificate = (cert: IssuedCertRow) => {
    const tpl =
      templates.find((t) => t.id === cert.template_id) ??
      templates.find((t) => t.is_default) ??
      templates[0];
    if (!tpl) {
      notify('error', 'No certificate template available for printing.');
      return;
    }
    setPrintCert({ cert, template: tpl });
    setTimeout(() => {
      triggerCertificatePrint(
        'tsl-admin-issued-cert-print',
        tpl.orientation === 'portrait' ? 'portrait' : 'landscape'
      );
    }, 180);
  };

  const handleCopyVerifyUrl = async (cert: IssuedCertRow) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://tslsustainability.com';
    const url = `${origin}/verify/${cert.certificate_code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(cert.id);
      notify('success', `Copied verification URL: /verify/${cert.certificate_code}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      notify('info', url);
    }
  };

  const handleConfirmStatusMutation = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to update certificate status.');
      return;
    }
    if (!statusConfirm || statusConfirm.rows.length === 0) return;
    setMutatingStatus(true);
    try {
      const ids = statusConfirm.rows.map((r) => r.id);
      const { error } = await supabase
        .from('issued_certificates')
        .update({ status: statusConfirm.targetStatus })
        .in('id', ids);
      if (error) throw error;

      const isBulk = ids.length > 1;
      const isRevoke = statusConfirm.targetStatus === 'revoked';
      await logAudit(actor, {
        action: isBulk
          ? isRevoke
            ? 'certificates.bulk_revoke'
            : 'certificates.bulk_reinstate'
          : isRevoke
            ? 'certificate.revoke'
            : 'certificate.reinstate',
        entityType: 'issued_certificates',
        entityId: isBulk ? null : ids[0],
        summary: isBulk
          ? `${isRevoke ? 'Revoked' : 'Reinstated'} ${ids.length} certificate(s)`
          : `${isRevoke ? 'Revoked' : 'Reinstated'} certificate ${statusConfirm.rows[0].certificate_code}`,
        metadata: {
          count: ids.length,
          status: statusConfirm.targetStatus,
          certificate_codes: statusConfirm.rows.map((r) => r.certificate_code),
        },
      });

      notify(
        'success',
        isBulk
          ? `${isRevoke ? 'Revoked' : 'Reinstated'} ${ids.length} certificate(s).`
          : `Certificate ${statusConfirm.rows[0].certificate_code} ${
              isRevoke ? 'revoked' : 'reinstated'
            }.`
      );
      statusConfirm.clearSelection?.();
      setStatusConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update certificate status.');
    } finally {
      setMutatingStatus(false);
    }
  };

  const handleConfirmDeleteCerts = async () => {
    if (!canManageCerts) {
      notify('error', 'You do not have permission to delete issued certificates.');
      return;
    }
    if (!deleteCertsConfirm || deleteCertsConfirm.rows.length === 0) return;
    setMutatingStatus(true);
    try {
      const ids = deleteCertsConfirm.rows.map((r) => r.id);
      const { data: deleted, error } = await supabase
        .from('issued_certificates')
        .delete()
        .in('id', ids)
        .select('id, attendee_id, certificate_code');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'No issued certificates were deleted. Your role may lack delete permission or the record was already removed.'
        );
      }

      const deletedIdSet = new Set(deleted.map((d) => d.id));
      const deletedCodes = deleted.map((d) => d.certificate_code);

      const candidateAttendeeIds = Array.from(
        new Set(
          deleted
            .map((d) => d.attendee_id)
            .filter((attId): attId is string => Boolean(attId))
        )
      );
      const attendeeIdsToReset = candidateAttendeeIds.filter(
        (attId) =>
          !issued.some(
            (c) => c.attendee_id === attId && !deletedIdSet.has(c.id) && c.status === 'valid'
          )
      );
      if (attendeeIdsToReset.length > 0) {
        const { error: resetErr } = await supabase
          .from('registration_attendees')
          .update({ certificate_issued: false, certificate_code: null })
          .in('id', attendeeIdsToReset);
        if (resetErr) {
          notify(
            'error',
            `Deleted certificate(s), but could not reset attendee issuance flag: ${resetErr.message}`
          );
        }
      }

      const isBulk = deleted.length > 1;
      await logAudit(actor, {
        action: isBulk ? 'certificates.bulk_delete' : 'certificate.delete',
        entityType: 'issued_certificates',
        entityId: isBulk ? null : deleted[0].id,
        summary: isBulk
          ? `Deleted ${deleted.length} issued certificate record(s)`
          : `Deleted issued certificate ${deletedCodes[0]}`,
      });

      notify(
        'success',
        isBulk
          ? `Deleted ${deleted.length} certificate(s).`
          : `Deleted certificate ${deletedCodes[0]}.`
      );
      deleteCertsConfirm.clearSelection?.();
      setDeleteCertsConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete certificate(s).');
    } finally {
      setMutatingStatus(false);
    }
  };

  const issuedColumns: TableColumn<IssuedCertRow>[] = [
    {
      key: 'certificate_code',
      label: 'Credential Code',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[205px] min-w-0">
          <p className="font-mono text-xs font-bold text-[#0C6460]" translate="no">
            {r.certificate_code}
          </p>
          <p className="font-semibold text-slate-900 truncate" title={r.recipient_name}>
            {r.recipient_name}
          </p>
          <p className="text-xs text-slate-600 truncate">
            {r.organization || r.recipient_email || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'program_title',
      label: 'Program / Event',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <span
          className="text-xs font-medium text-slate-800 block max-w-[185px] truncate"
          title={r.program_title}
        >
          {r.program_title}
        </span>
      ),
    },
    {
      key: 'issue_date',
      label: 'Issued',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(r.issue_date)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <AdminStatusPill
          label={r.status === 'valid' ? 'Valid' : 'Revoked'}
          tone={r.status === 'valid' ? 'emerald' : 'rose'}
          dot
        />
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
            onClick={() => void handleDownloadPdf(r)}
            aria-label={`Download PDF for ${r.certificate_code}`}
            className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => handlePrintCertificate(r)}
            aria-label={`Print certificate ${r.certificate_code}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopyVerifyUrl(r)}
            aria-label={`Copy verification link /verify/${r.certificate_code}`}
            title={`Copy /verify/${r.certificate_code}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            {copiedId === r.id ? (
              <Check className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
          {canManageCerts && (
            <>
              {r.status === 'valid' ? (
                <button
                  type="button"
                  onClick={() => setStatusConfirm({ rows: [r], targetStatus: 'revoked' })}
                  aria-label={`Revoke certificate ${r.certificate_code}`}
                  title="Revoke certificate"
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#92400E] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStatusConfirm({ rows: [r], targetStatus: 'valid' })}
                  aria-label={`Reinstate certificate ${r.certificate_code}`}
                  title="Reinstate certificate"
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteCertsConfirm({ rows: [r] })}
                aria-label={`Delete certificate ${r.certificate_code}`}
                title="Delete certificate record"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const issuedBulkActions: BulkAction<IssuedCertRow>[] = [
    {
      label: 'Bulk Reinstate',
      variant: 'primary',
      icon: <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setStatusConfirm({ rows, targetStatus: 'valid', clearSelection: clear });
      },
    },
    {
      label: 'Bulk Revoke',
      variant: 'amber',
      icon: <ShieldAlert className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setStatusConfirm({ rows, targetStatus: 'revoked', clearSelection: clear });
      },
    },
    {
      label: 'Bulk Delete',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setDeleteCertsConfirm({ rows, clearSelection: clear });
      },
    },
  ];

  const previewTemplateConfig = useMemo(() => toRendererTemplateConfig(form), [form]);
  const samplePreviewData = useMemo(
    () => ({
      certificate_code: 'TSL-CERT-2026-SAMPLE',
      recipient_name: 'Abena Osei-Mensah',
      organization: 'Ghana Sustainability & Assurance Forum',
      program_title: 'IFRS S1 & S2 Sustainability Reporting for Preparers',
      event_title: 'IFRS S1 & S2 Sustainability Reporting for Preparers',
      completion_date: new Date().toISOString().slice(0, 10),
      issue_date: new Date().toISOString().slice(0, 10),
      cpd_credits: form.cpd_hours_label || '16 Executive CPD Hours',
    }),
    [form.cpd_hours_label]
  );

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <AdminPageHeader
          breadcrumbs={[
            { label: 'Admin', to: '/admin' },
            { label: 'Certificates' },
          ]}
          eyebrow="Credentialing & Verification"
          title="Multi-Event Certificates Designer & Registry"
          description="Create unlimited custom templates per event type with 4 executive layout presets, 1–3 signatories, live transparent digital signature uploads, or instant Manual Wet-Ink signing mode."
          badge={
            !canManageCerts ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined
          }
          actions={
            canManageCerts ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openIssueModal('bulk')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Bulk Issue Checked-In
                </button>
                <button
                  type="button"
                  onClick={() => openIssueModal('individual')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Issue Certificate
                </button>
              </div>
            ) : undefined
          }
        />

        <AdminKpiGrid columns={4} ariaLabel="Certificates summary metrics">
          <AdminKpiCard
            label="Certificate Templates"
            value={formatNumber(templates.length)}
            hint={`Default: ${kpis.defaultTpl}`}
            icon={<FileBadge2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="teal"
            loading={loading}
          />
          <AdminKpiCard
            label="Total Issued Credentials"
            value={formatNumber(issued.length)}
            hint={`${formatNumber(kpis.validCount)} valid · ${formatNumber(kpis.revokedCount)} revoked`}
            icon={<Award className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="forest"
            loading={loading}
          />
          <AdminKpiCard
            label="Active Public Credentials"
            value={formatNumber(kpis.validCount)}
            hint="Verifiable at /verify/:code"
            icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="emerald"
            loading={loading}
          />
          <AdminKpiCard
            label="Pending Checked-In Delegates"
            value={formatNumber(kpis.pendingCheckedIn)}
            hint="Checked in without certificate"
            icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            tone="amber"
            loading={loading}
          />
        </AdminKpiGrid>

        {/* Accessible Single-Row Scrollable Tablist */}
        <div
          role="tablist"
          aria-label="Certificate modules"
          className="tsl-tablist gap-1 border-b border-slate-200"
        >
          {[
            {
              key: 'designer' as const,
              label: `Multi-Event Template Designer (${templates.length})`,
              icon: FileBadge2,
            },
            {
              key: 'issued' as const,
              label: `Issued Certificates Registry (${issued.length})`,
              icon: Award,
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

        {/* TAB 1: CONFIGURABLE CERTIFICATE DESIGNER */}
        {activeTab === 'designer' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-designer`} className="space-y-6">
            {/* Template Selector & Event-Type Filter */}
            <AdminSectionCard
              title="Unlimited Custom Template Library"
              description="Filter by event type, edit any template, duplicate baseline designs, or create unlimited event-specific certificates."
              padding="sm"
              actions={
                canManageCerts ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingTemplate}
                      onClick={() => void handleDuplicateTemplate()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <CopyPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={savingTemplate || form.is_default}
                      onClick={() => void handleSetDefaultTemplate()}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        form.is_default
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-200 cursor-default'
                          : 'bg-amber-50 text-[#92400E] border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      <Star className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {form.is_default ? 'Active Default' : 'Set as Default'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...EMPTY_TEMPLATE,
                          signatories: DEFAULT_SIGNATORIES.map((s) => ({ ...s })),
                        })
                      }
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      New Template
                    </button>
                  </div>
                ) : undefined
              }
            >
              <div className="space-y-3">
                {/* Event Type Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={eventTypeFilter === 'all_filter'}
                    onClick={() => setEventTypeFilter('all_filter')}
                    className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-full border transition-colors ${
                      eventTypeFilter === 'all_filter'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    All ({templates.length})
                  </button>
                  {EVENT_TYPE_OPTIONS.map((et) => {
                    const cnt = templates.filter((t) => (t.event_type || 'workshop') === et.value).length;
                    if (cnt === 0 && eventTypeFilter !== et.value) return null;
                    return (
                      <button
                        key={et.value}
                        type="button"
                        aria-pressed={eventTypeFilter === et.value}
                        onClick={() => setEventTypeFilter(et.value)}
                        className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-full border transition-colors ${
                          eventTypeFilter === et.value
                            ? 'bg-[#0C6460] text-white border-[#0C6460]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {et.label} ({cnt})
                      </button>
                    );
                  })}
                </div>

                {/* Template Cards */}
                <div className="flex flex-wrap items-center gap-2">
                  {filteredTemplates.map((tpl) => {
                    const selected = form.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => loadTemplateIntoForm(tpl)}
                        className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                          selected
                            ? 'bg-[#0C6460] text-white border-[#0C6460]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{tpl.name}</span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                            selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {EVENT_TYPE_LABELS[tpl.event_type] ?? tpl.event_type}
                        </span>
                        {tpl.is_default && (
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                              selected ? 'bg-white text-[#024526]' : 'bg-emerald-50 text-emerald-900'
                            }`}
                          >
                            Default
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </AdminSectionCard>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left Pane: Designer Controls */}
              <AdminSectionCard
                className="xl:col-span-5"
                title={form.id ? 'Template Configuration' : 'New Certificate Template'}
                description="All layout, color, and signature edits preview live on the adjacent A4 canvas."
              >
                <form onSubmit={(e) => void handleSaveTemplate(e)} className="space-y-5">
                  {!canManageCerts && (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      Read-only mode. Editing certificate templates requires{' '}
                      <code className="font-mono">certificates.manage</code>.
                    </div>
                  )}

                  <fieldset
                    disabled={!canManageCerts || savingTemplate}
                    className="space-y-5 disabled:opacity-75"
                  >
                    {/* Identity & Event Type */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${fid}-tname`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Template Name
                        </label>
                        <input
                          id={`${fid}-tname`}
                          type="text"
                          required
                          autoComplete="off"
                          value={form.name}
                          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                          placeholder="IFRS S1 & S2 Executive Workshop Certificate"
                          className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`${fid}-etype`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Event Type
                        </label>
                        <select
                          id={`${fid}-etype`}
                          value={form.event_type}
                          onChange={(e) => setForm((p) => ({ ...p, event_type: e.target.value }))}
                          className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          {EVENT_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`${fid}-tori`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Orientation
                        </label>
                        <select
                          id={`${fid}-tori`}
                          value={form.orientation}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              orientation: e.target.value as 'landscape' | 'portrait',
                            }))
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <option value="landscape">Landscape (A4 · 297 × 210 mm)</option>
                          <option value="portrait">Portrait (A4 · 210 × 297 mm)</option>
                        </select>
                      </div>
                    </div>

                    {/* 4 Design Preset Selector */}
                    <fieldset className="space-y-2">
                      <legend className="text-xs font-semibold text-slate-700">
                        Executive Layout Preset
                      </legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.values(CERTIFICATE_LAYOUT_PRESETS).map((preset) => {
                          const active = form.layout_style === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  layout_style: preset.id,
                                  primary_color: preset.defaultPrimary,
                                  secondary_color: preset.defaultSecondary,
                                  accent_color: preset.defaultAccent,
                                }))
                              }
                              className={`text-left p-3 rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                                active
                                  ? 'border-[#0C6460] bg-[#EFFDFC]/70 ring-1 ring-[#0C6460]/30'
                                  : 'border-slate-200 bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  {preset.label}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className="w-3 h-3 rounded-full border border-slate-200"
                                    style={{ backgroundColor: preset.defaultPrimary }}
                                  />
                                  <span
                                    className="w-3 h-3 rounded-full border border-slate-200"
                                    style={{ backgroundColor: preset.defaultAccent }}
                                  />
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                                {preset.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Brand Palette */}
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label htmlFor={`${fid}-c1`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Primary
                        </label>
                        <input
                          id={`${fid}-c1`}
                          type="color"
                          value={form.primary_color}
                          onChange={(e) => setForm((p) => ({ ...p, primary_color: e.target.value }))}
                          className="w-full h-11 p-1 border border-slate-300 rounded-lg"
                        />
                        <span className="block text-[11px] font-mono text-slate-500 mt-0.5 uppercase">
                          {form.primary_color}
                        </span>
                      </div>
                      <div>
                        <label htmlFor={`${fid}-c2`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Secondary
                        </label>
                        <input
                          id={`${fid}-c2`}
                          type="color"
                          value={form.secondary_color}
                          onChange={(e) => setForm((p) => ({ ...p, secondary_color: e.target.value }))}
                          className="w-full h-11 p-1 border border-slate-300 rounded-lg"
                        />
                        <span className="block text-[11px] font-mono text-slate-500 mt-0.5 uppercase">
                          {form.secondary_color}
                        </span>
                      </div>
                      <div>
                        <label htmlFor={`${fid}-c3`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Gold Accent
                        </label>
                        <input
                          id={`${fid}-c3`}
                          type="color"
                          value={form.accent_color}
                          onChange={(e) => setForm((p) => ({ ...p, accent_color: e.target.value }))}
                          className="w-full h-11 p-1 border border-slate-300 rounded-lg"
                        />
                        <span className="block text-[11px] font-mono text-slate-500 mt-0.5 uppercase">
                          {form.accent_color}
                        </span>
                      </div>
                    </div>

                    {/* Typography, CPD Hours & Seal */}
                    <div className="space-y-3">
                      <div>
                        <label htmlFor={`${fid}-tt`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Certificate Heading
                        </label>
                        <input
                          id={`${fid}-tt`}
                          type="text"
                          value={form.title_text}
                          onChange={(e) => setForm((p) => ({ ...p, title_text: e.target.value }))}
                          className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor={`${fid}-tst`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Subtitle / Award Lead-In
                        </label>
                        <input
                          id={`${fid}-tst`}
                          type="text"
                          value={form.subtitle_text}
                          onChange={(e) => setForm((p) => ({ ...p, subtitle_text: e.target.value }))}
                          className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor={`${fid}-cpd`} className="block text-xs font-semibold text-slate-700 mb-1">
                            CPD Hours / Credit Badge
                          </label>
                          <input
                            id={`${fid}-cpd`}
                            type="text"
                            value={form.cpd_hours_label}
                            onChange={(e) => setForm((p) => ({ ...p, cpd_hours_label: e.target.value }))}
                            placeholder="16 Executive CPD Hours"
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label htmlFor={`${fid}-seal`} className="block text-xs font-semibold text-slate-700 mb-1">
                            Embossed Seal Text
                          </label>
                          <input
                            id={`${fid}-seal`}
                            type="text"
                            value={form.seal_text}
                            onChange={(e) => setForm((p) => ({ ...p, seal_text: e.target.value }))}
                            placeholder="OFFICIAL REGISTRY SEAL"
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor={`${fid}-body`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Body Copy (Click tokens to insert)
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {DYNAMIC_TOKENS.map((tok) => (
                            <button
                              key={tok}
                              type="button"
                              onClick={() =>
                                setForm((p) => ({ ...p, body_template: `${p.body_template} ${tok}` }))
                              }
                              className="min-h-[36px] px-2.5 py-1 text-[11px] font-mono font-semibold bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              translate="no"
                            >
                              {tok}
                            </button>
                          ))}
                        </div>
                        <textarea
                          id={`${fid}-body`}
                          rows={3}
                          value={form.body_template}
                          onChange={(e) => setForm((p) => ({ ...p, body_template: e.target.value }))}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label htmlFor={`${fid}-foot`} className="block text-xs font-semibold text-slate-700 mb-1">
                          Footer Registry Note
                        </label>
                        <input
                          id={`${fid}-foot`}
                          type="text"
                          value={form.footer_note}
                          onChange={(e) => setForm((p) => ({ ...p, footer_note: e.target.value }))}
                          className="w-full min-h-[44px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    {/* 1–3 SIGNATORIES BUILDER + MASTER DIGITAL / WET-INK TOGGLE */}
                    <fieldset className="p-4 rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/40 space-y-4">
                      <legend className="text-xs font-bold uppercase tracking-wide text-[#024526] px-1">
                        Authorized Signatories (1–3) &amp; Signing Mode
                      </legend>

                      {/* Master Template Signing Mode Toggle */}
                      <div className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                            <PenTool className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                            Master Template Signature Mode
                          </p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {form.enable_digital_signatures
                              ? 'Digital Signatures Active: renders uploaded transparent signature images for signatories in Digital mode.'
                              : 'Manual Wet-Ink Signing Active: hides all digital signature images and leaves clean white space above signature rules for physical pen signing.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={form.enable_digital_signatures}
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              enable_digital_signatures: !p.enable_digital_signatures,
                            }))
                          }
                          className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                            form.enable_digital_signatures
                              ? 'bg-[#0C6460] text-white border-[#0C6460] hover:bg-[#094F4C]'
                              : 'bg-amber-50 text-[#92400E] border-amber-300 hover:bg-amber-100'
                          }`}
                        >
                          {form.enable_digital_signatures
                            ? 'Use Digital Signatures (Switch to Manual Wet-Ink)'
                            : 'Manual Wet-Ink Signing (Enable Digital Signatures)'}
                        </button>
                      </div>

                      <div className="space-y-3">
                        {form.signatories.map((sig, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-800">
                                Signatory #{idx + 1}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <div
                                  role="group"
                                  aria-label={`Signatory ${idx + 1} signing mode`}
                                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                                >
                                  <button
                                    type="button"
                                    aria-pressed={sig.signing_mode === 'digital'}
                                    onClick={() =>
                                      setForm((p) => ({
                                        ...p,
                                        signatories: p.signatories.map((s, i) =>
                                          i === idx ? { ...s, signing_mode: 'digital' } : s
                                        ),
                                      }))
                                    }
                                    className={`min-h-[34px] px-2.5 text-[11px] font-semibold rounded-md transition-colors ${
                                      sig.signing_mode === 'digital'
                                        ? 'bg-[#0C6460] text-white'
                                        : 'text-slate-700 hover:bg-slate-200/70'
                                    }`}
                                  >
                                    Digital
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={sig.signing_mode === 'manual'}
                                    onClick={() =>
                                      setForm((p) => ({
                                        ...p,
                                        signatories: p.signatories.map((s, i) =>
                                          i === idx ? { ...s, signing_mode: 'manual' } : s
                                        ),
                                      }))
                                    }
                                    className={`min-h-[34px] px-2.5 text-[11px] font-semibold rounded-md transition-colors ${
                                      sig.signing_mode === 'manual'
                                        ? 'bg-[#B45309] text-white'
                                        : 'text-slate-700 hover:bg-slate-200/70'
                                    }`}
                                  >
                                    Manual Wet-Ink
                                  </button>
                                </div>
                                {form.signatories.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label={`Remove signatory ${idx + 1}`}
                                    onClick={() =>
                                      setForm((p) => ({
                                        ...p,
                                        signatories: p.signatories.filter((_, i) => i !== idx),
                                      }))
                                    }
                                    className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-red-700 hover:bg-red-50 rounded-lg"
                                  >
                                    <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <input
                                type="text"
                                aria-label={`Signatory ${idx + 1} full name`}
                                placeholder="Full name (e.g. Dr.-Ing. Shelter Lotsu)"
                                value={sig.name}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    signatories: p.signatories.map((s, i) =>
                                      i === idx ? { ...s, name: e.target.value } : s
                                    ),
                                  }))
                                }
                                className="min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label={`Signatory ${idx + 1} role or title`}
                                placeholder="Title (e.g. Founder & CEO)"
                                value={sig.title}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    signatories: p.signatories.map((s, i) =>
                                      i === idx ? { ...s, title: e.target.value } : s
                                    ),
                                  }))
                                }
                                className="min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label={`Signatory ${idx + 1} organization`}
                                placeholder="Organization (optional, e.g. TSL Sustainability)"
                                value={sig.organization}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    signatories: p.signatories.map((s, i) =>
                                      i === idx ? { ...s, organization: e.target.value } : s
                                    ),
                                  }))
                                }
                                className="sm:col-span-2 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                              />
                            </div>

                            {sig.signing_mode === 'digital' ? (
                              <AdminImageUploader
                                label={`Signatory #${idx + 1} Transparent Signature (PNG / WebP)`}
                                value={sig.signature_url}
                                onChange={(url) =>
                                  setForm((p) => ({
                                    ...p,
                                    signatories: p.signatories.map((s, i) =>
                                      i === idx
                                        ? {
                                            ...s,
                                            signature_url: url,
                                            signing_mode: url ? 'digital' : s.signing_mode,
                                          }
                                        : s
                                    ),
                                  }))
                                }
                                folder="signatures"
                                aspectHint="logo"
                                maxWidth={600}
                                hint="Upload a clean dark-ink signature on transparent background. Rendered directly above the signatory rule."
                                disabled={!canManageCerts || savingTemplate}
                              />
                            ) : (
                              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                Manual Wet-Ink mode: leaves unobstructed signing clearance above the rule for physical ink signature after printing.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      {form.signatories.length < 3 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              signatories: [
                                ...p.signatories,
                                {
                                  name: '',
                                  title: '',
                                  organization: '',
                                  signing_mode: 'manual',
                                  signature_url: '',
                                },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold text-[#0C6460] bg-white border border-[#0C6460]/30 rounded-lg hover:bg-[#EFFDFC]"
                        >
                          <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Add Signatory ({form.signatories.length}/3)
                        </button>
                      )}
                    </fieldset>

                    {/* Branding Logos & Optional Watermark */}
                    <div className="space-y-4">
                      <AdminImageUploader
                        label="Primary Organization Logo"
                        value={form.logo_url}
                        onChange={(url) => setForm((p) => ({ ...p, logo_url: url }))}
                        folder="certificates"
                        aspectHint="logo"
                        hint="Defaults to official TSL Sustainability WebP logo if left blank."
                        disabled={!canManageCerts || savingTemplate}
                      />
                      <AdminImageUploader
                        label="Co-Accreditation / Partner Logo (Optional)"
                        value={form.partner_logo_url}
                        onChange={(url) => setForm((p) => ({ ...p, partner_logo_url: url }))}
                        folder="certificates"
                        aspectHint="logo"
                        disabled={!canManageCerts || savingTemplate}
                      />
                    </div>

                    {/* Visual Options */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.show_seal}
                          onChange={(e) => setForm((p) => ({ ...p, show_seal: e.target.checked }))}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        Show Embossed Seal
                      </label>
                      <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.show_qr}
                          onChange={(e) => setForm((p) => ({ ...p, show_qr: e.target.checked }))}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        Show Verification QR
                      </label>
                      <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.show_border}
                          onChange={(e) => setForm((p) => ({ ...p, show_border: e.target.checked }))}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        Show Decorative Border
                      </label>
                      <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.is_default}
                          onChange={(e) => setForm((p) => ({ ...p, is_default: e.target.checked }))}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        Default Template
                      </label>
                    </div>
                  </fieldset>

                  {canManageCerts && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                      {form.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            const target = templates.find((t) => t.id === form.id);
                            if (target) setDeleteTplTarget(target);
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          Delete Template
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="submit"
                        disabled={savingTemplate}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        {savingTemplate ? 'Saving…' : 'Save Template'}
                      </button>
                    </div>
                  )}
                </form>
              </AdminSectionCard>

              {/* Right Pane: Sticky Live CertificateRenderer Preview */}
              <AdminSectionCard
                className="xl:col-span-7 xl:sticky xl:top-20"
                title={`Live Certificate Preview (${CERTIFICATE_LAYOUT_PRESETS[form.layout_style].label} · ${form.orientation === 'landscape' ? 'Landscape A4' : 'Portrait A4'})`}
                description={
                  form.enable_digital_signatures
                    ? 'Digital Signatures enabled for signatories with uploaded signatures.'
                    : 'Manual Wet-Ink Signing mode active — clean signing lines preserved.'
                }
                actions={
                  <button
                    type="button"
                    onClick={() =>
                      triggerCertificatePrint('tsl-cert-designer-live-preview', form.orientation)
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <Printer className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Print Test Sheet
                  </button>
                }
              >
                <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col items-center justify-center">
                  <div className={form.orientation === 'portrait' ? 'w-full max-w-[460px]' : 'w-full'}>
                    <CertificateRenderer
                      elementId="tsl-cert-designer-live-preview"
                      template={previewTemplateConfig}
                      data={samplePreviewData}
                      orgName={settings.org_name || 'TSL Sustainability & TSL Academy'}
                      orgLogoUrl={settings.logo_url}
                    />
                  </div>
                </div>
              </AdminSectionCard>
            </div>
          </div>
        )}

        {/* TAB 2: ISSUED CERTIFICATES REGISTRY */}
        {activeTab === 'issued' && (
          <div role="tabpanel" aria-labelledby={`${fid}-tab-issued`}>
            <AdminDataTable
              caption="Issued Certificates Registry"
              data={issued}
              columns={issuedColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search certificate code, recipient, organization, program…"
              searchAccessor={(r) =>
                `${r.certificate_code} ${r.recipient_name} ${r.recipient_email ?? ''} ${r.organization ?? ''} ${r.program_title}`
              }
              filters={[
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'valid', label: 'Valid' },
                    { value: 'revoked', label: 'Revoked' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
                {
                  key: 'event',
                  label: 'Event',
                  options: events.map((e) => ({ value: e.id, label: e.title })),
                  predicate: (r, v) => r.event_id === v,
                },
              ]}
              dateAccessor={(r) => r.issue_date}
              dateFilterLabel="Issue Date"
              enableSelection={canManageCerts}
              csvFilename="tsl-issued-certificates.csv"
              bulkActions={canManageCerts ? issuedBulkActions : undefined}
              toolbarExtra={
                canManageCerts ? (
                  <button
                    type="button"
                    onClick={() => openIssueModal('bulk')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Bulk Issue Checked-In
                  </button>
                ) : undefined
              }
            />
          </div>
        )}
      </div>

      {/* PRINT-ONLY CERTIFICATE RENDERER FOR ISSUED CERTIFICATES */}
      {printCert && (
        <div className="hidden print:block">
          <CertificateRenderer
            elementId="tsl-admin-issued-cert-print"
            template={rowToRendererConfig(printCert.template)}
            data={{
              certificate_code: printCert.cert.certificate_code,
              recipient_name: printCert.cert.recipient_name,
              organization: printCert.cert.organization,
              program_title: printCert.cert.program_title,
              completion_date: printCert.cert.completion_date,
              issue_date: printCert.cert.issue_date,
              cpd_credits: printCert.template.cpd_hours_label,
            }}
            orgName={settings.org_name || 'TSL Sustainability & TSL Academy'}
            orgLogoUrl={settings.logo_url}
          />
        </div>
      )}

      {/* ISSUE CERTIFICATES MODAL */}
      <AdminDialog
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title="Issue Verifiable Certificates"
        description="Issue an individual credential or bulk-issue credentials to checked-in event attendees."
        size="lg"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            <button
              type="button"
              onClick={() => setIssueMode('bulk')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                issueMode === 'bulk'
                  ? 'bg-[#0C6460] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Bulk Issue (Checked-In Attendees)
            </button>
            <button
              type="button"
              onClick={() => setIssueMode('individual')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                issueMode === 'individual'
                  ? 'bg-[#0C6460] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Award className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Individual Issuance
            </button>
          </div>

          {issueMode === 'individual' ? (
            <form onSubmit={(e) => void handleIssueIndividual(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fid}-iname`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Recipient Full Name
                  </label>
                  <input
                    id={`${fid}-iname`}
                    type="text"
                    required
                    autoComplete="off"
                    value={indForm.recipient_name}
                    onChange={(e) => setIndForm((p) => ({ ...p, recipient_name: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-iemail`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Recipient Email
                  </label>
                  <input
                    id={`${fid}-iemail`}
                    type="email"
                    spellCheck={false}
                    autoComplete="off"
                    value={indForm.recipient_email}
                    onChange={(e) => setIndForm((p) => ({ ...p, recipient_email: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-iorg`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Organization
                  </label>
                  <input
                    id={`${fid}-iorg`}
                    type="text"
                    autoComplete="off"
                    value={indForm.organization}
                    onChange={(e) => setIndForm((p) => ({ ...p, organization: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-idate`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Completion Date
                  </label>
                  <input
                    id={`${fid}-idate`}
                    type="date"
                    value={indForm.completion_date}
                    onChange={(e) => setIndForm((p) => ({ ...p, completion_date: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-iev`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Event (Optional)
                  </label>
                  <select
                    id={`${fid}-iev`}
                    value={indForm.event_id}
                    onChange={(e) => {
                      const ev = events.find((x) => x.id === e.target.value);
                      setIndForm((p) => ({
                        ...p,
                        event_id: e.target.value,
                        program_title: ev ? ev.title : p.program_title,
                        template_id: ev?.certificate_template_id || p.template_id,
                      }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">Custom Program</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${fid}-itpl`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Certificate Template
                  </label>
                  <select
                    id={`${fid}-itpl`}
                    value={indForm.template_id}
                    onChange={(e) => setIndForm((p) => ({ ...p, template_id: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({EVENT_TYPE_LABELS[t.event_type] ?? t.event_type})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor={`${fid}-iprog`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Program / Course Title on Certificate
                  </label>
                  <input
                    id={`${fid}-iprog`}
                    type="text"
                    required
                    value={indForm.program_title}
                    onChange={(e) => setIndForm((p) => ({ ...p, program_title: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={issuing}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
                >
                  <Award className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {issuing ? 'Issuing…' : 'Issue Certificate'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fid}-bev`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Event
                  </label>
                  <select
                    id={`${fid}-bev`}
                    value={bulkEventId}
                    onChange={(e) => {
                      const ev = events.find((x) => x.id === e.target.value);
                      setBulkEventId(e.target.value);
                      if (ev?.certificate_template_id) {
                        setBulkTemplateId(ev.certificate_template_id);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${fid}-btpl`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Certificate Template
                  </label>
                  <select
                    id={`${fid}-btpl`}
                    value={bulkTemplateId}
                    onChange={(e) => setBulkTemplateId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({EVENT_TYPE_LABELS[t.event_type] ?? t.event_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatNumber(eligibleBulkAttendees.length)} checked-in delegate
                  {eligibleBulkAttendees.length === 1 ? '' : 's'} eligible for issuance
                </p>
                {eligibleBulkAttendees.length > 0 ? (
                  <ul
                    role="list"
                    className="text-xs text-slate-700 space-y-1 max-h-44 overflow-y-auto"
                  >
                    {eligibleBulkAttendees.map((att) => (
                      <li key={att.id}>
                        {att.full_name} {att.organization ? `— ${att.organization}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-600">
                    Delegates must be checked in via the QR Attendance Desk and not already hold a
                    certificate for this event.
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={issuing || eligibleBulkAttendees.length === 0}
                  onClick={() => void handleBulkIssue()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50"
                >
                  <Award className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {issuing
                    ? 'Issuing Batch…'
                    : `Issue ${eligibleBulkAttendees.length} Certificate(s)`}
                </button>
              </div>
            </div>
          )}
        </div>
      </AdminDialog>

      {/* SINGLE & BULK REVOKE / REINSTATE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(statusConfirm)}
        onClose={() => setStatusConfirm(null)}
        onConfirm={handleConfirmStatusMutation}
        busy={mutatingStatus}
        variant={statusConfirm?.targetStatus === 'revoked' ? 'danger' : 'primary'}
        title={
          statusConfirm?.targetStatus === 'revoked'
            ? statusConfirm.rows.length > 1
              ? `Revoke ${statusConfirm.rows.length} Certificates`
              : 'Revoke Certificate'
            : statusConfirm && statusConfirm.rows.length > 1
              ? `Reinstate ${statusConfirm.rows.length} Certificates`
              : 'Reinstate Certificate'
        }
        message={
          statusConfirm
            ? statusConfirm.rows.length > 1
              ? statusConfirm.targetStatus === 'revoked'
                ? `Revoke ${statusConfirm.rows.length} selected certificates? Public verification pages will immediately show Revoked.`
                : `Reinstate ${statusConfirm.rows.length} selected certificates as Valid on the public verification registry?`
              : statusConfirm.targetStatus === 'revoked'
                ? `Revoke certificate ${statusConfirm.rows[0].certificate_code} issued to ${statusConfirm.rows[0].recipient_name}? Public verification at /verify/${statusConfirm.rows[0].certificate_code} will immediately show Revoked.`
                : `Reinstate certificate ${statusConfirm.rows[0].certificate_code} issued to ${statusConfirm.rows[0].recipient_name} as Valid?`
            : ''
        }
        confirmLabel={
          statusConfirm?.targetStatus === 'revoked'
            ? statusConfirm.rows.length > 1
              ? 'Revoke Selected'
              : 'Revoke Certificate'
            : statusConfirm && statusConfirm.rows.length > 1
              ? 'Reinstate Selected'
              : 'Reinstate Certificate'
        }
      />

      {/* SINGLE & BULK DELETE ISSUED CERTIFICATES CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteCertsConfirm)}
        onClose={() => setDeleteCertsConfirm(null)}
        onConfirm={handleConfirmDeleteCerts}
        busy={mutatingStatus}
        title={
          deleteCertsConfirm && deleteCertsConfirm.rows.length > 1
            ? `Delete ${deleteCertsConfirm.rows.length} Issued Certificates`
            : 'Delete Issued Certificate'
        }
        message={
          deleteCertsConfirm
            ? deleteCertsConfirm.rows.length > 1
              ? `Permanently delete ${deleteCertsConfirm.rows.length} selected certificate records? Public verification links will stop resolving.`
              : `Permanently delete certificate ${deleteCertsConfirm.rows[0].certificate_code} issued to ${deleteCertsConfirm.rows[0].recipient_name}? Use Revoke instead if you wish to preserve an auditable verification trail.`
            : ''
        }
        confirmLabel={
          deleteCertsConfirm && deleteCertsConfirm.rows.length > 1
            ? 'Delete Selected'
            : 'Delete Certificate'
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTplTarget)}
        onClose={() => setDeleteTplTarget(null)}
        onConfirm={handleDeleteTemplate}
        busy={savingTemplate}
        confirmDisabled={Boolean(deleteTplTarget?.is_default)}
        title="Delete Certificate Template"
        message={
          deleteTplTarget?.is_default
            ? `"${deleteTplTarget.name}" is currently the active default certificate template and cannot be deleted.`
            : `Permanently delete template "${deleteTplTarget?.name}"? Previously issued certificates remain verifiable.`
        }
        confirmLabel="Delete Template"
      >
        {deleteTplTarget?.is_default && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
          >
            Select another certificate template and click &ldquo;Set as Default&rdquo; first before
            deleting this template.
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

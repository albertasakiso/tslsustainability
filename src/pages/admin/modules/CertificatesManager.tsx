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

type CertTemplateRow = TableRow<'certificate_templates'>;
type IssuedCertRow = TableRow<'issued_certificates'>;
type EventRow = Pick<
  TableRow<'events'>,
  'id' | 'title' | 'end_date' | 'program_id' | 'certificate_template_id'
>;
type AttendeeRow = TableRow<'registration_attendees'>;

type CertTab = 'designer' | 'issued';

interface Signatory {
  name: string;
  role: string;
}

interface TemplateFormState {
  id?: string;
  name: string;
  program_type: string;
  description: string;
  orientation: 'landscape' | 'portrait';
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  border_style: string;
  background_pattern: string;
  logo_url: string;
  partner_logo_url: string;
  title_text: string;
  subtitle_text: string;
  body_template: string;
  signatories: Signatory[];
  show_qr_verification: boolean;
  is_default: boolean;
}

const DEFAULT_BODY =
  'This certifies that {participant_name} of {organization} has successfully completed "{program_title}" delivered by TSL Sustainability Academy on {date}. Credential ID: {certificate_id}.';

const EMPTY_TEMPLATE: TemplateFormState = {
  name: '',
  program_type: 'ifrs_sustainability',
  description: '',
  orientation: 'landscape',
  primary_color: '#0C6460',
  secondary_color: '#024526',
  accent_color: '#B45309',
  border_style: 'executive_double_gold',
  background_pattern: 'subtle_botanical_grid',
  logo_url: '',
  partner_logo_url: '',
  title_text: 'Certificate of Executive Completion',
  subtitle_text: 'TSL Sustainability Academy — ESG & IFRS S1 / S2 Reporting',
  body_template: DEFAULT_BODY,
  signatories: [
    { name: 'Dr. Ing. Shelter Lotsu', role: 'Managing Partner, TSL Sustainability' },
    { name: 'Director of Academy Programmes', role: 'TSL Sustainability Academy' },
  ],
  show_qr_verification: true,
  is_default: false,
};

const DYNAMIC_TOKENS = [
  '{participant_name}',
  '{program_title}',
  '{organization}',
  '{date}',
  '{certificate_id}',
] as const;

const TAB_KEYS: readonly CertTab[] = ['designer', 'issued'] as const;

function parseSignatories(raw: Json): Signatory[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      return {
        name: String(rec.name ?? ''),
        role: String(rec.role ?? rec.title ?? ''),
      };
    }
    return { name: String(item), role: '' };
  });
}

function interpolateCertificateBody(
  template: string,
  vars: {
    participant_name: string;
    program_title: string;
    organization: string;
    date: string;
    certificate_id: string;
  }
): string {
  return template
    .replace(/\{\{?\s*(participant_name|recipient_name)\s*\}?\}/gi, vars.participant_name)
    .replace(/\{\{?\s*program_title\s*\}?\}/gi, vars.program_title)
    .replace(/\{\{?\s*organization\s*\}?\}/gi, vars.organization || 'Participating Institution')
    .replace(/\{\{?\s*(date|completion_date)\s*\}?\}/gi, vars.date)
    .replace(/\{\{?\s*(certificate_id|certificate_code)\s*\}?\}/gi, vars.certificate_id);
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
        // Cross-origin tainted canvas — fall back cleanly to text header
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = trimmed;
  });
}

export function CertificatesManager() {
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

  // Designer state
  const [form, setForm] = useState<TemplateFormState>(EMPTY_TEMPLATE);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deleteTplTarget, setDeleteTplTarget] = useState<CertTemplateRow | null>(null);
  const [sampleQr, setSampleQr] = useState('');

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
    qrUrl: string;
  } | null>(null);

  const loadTemplateIntoForm = useCallback((tpl: CertTemplateRow) => {
    setForm({
      id: tpl.id,
      name: tpl.name,
      program_type: tpl.program_type || 'General Programme',
      description: tpl.description ?? '',
      orientation: tpl.orientation,
      primary_color: tpl.primary_color || '#0C6460',
      secondary_color: tpl.secondary_color || '#024526',
      accent_color: tpl.accent_color || '#B45309',
      border_style: tpl.border_style || 'executive_double_gold',
      background_pattern: tpl.background_pattern || 'subtle_botanical_grid',
      logo_url: tpl.logo_url ?? '',
      partner_logo_url: tpl.partner_logo_url ?? '',
      title_text: tpl.title_text ?? 'Certificate of Completion',
      subtitle_text: tpl.subtitle_text ?? '',
      body_template: tpl.body_template ?? DEFAULT_BODY,
      signatories: parseSignatories(tpl.signatories),
      show_qr_verification: tpl.show_qr_verification,
      is_default: tpl.is_default,
    });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, issRes, evRes, attRes] = await Promise.all([
        supabase.from('certificate_templates').select('*').order('is_default', { ascending: false }),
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
        return {
          id: def.id,
          name: def.name,
          program_type: def.program_type || 'General Programme',
          description: def.description ?? '',
          orientation: def.orientation,
          primary_color: def.primary_color || '#0C6460',
          secondary_color: def.secondary_color || '#024526',
          accent_color: def.accent_color || '#B45309',
          border_style: def.border_style || 'executive_double_gold',
          background_pattern: def.background_pattern || 'subtle_botanical_grid',
          logo_url: def.logo_url ?? '',
          partner_logo_url: def.partner_logo_url ?? '',
          title_text: def.title_text ?? 'Certificate of Completion',
          subtitle_text: def.subtitle_text ?? '',
          body_template: def.body_template ?? DEFAULT_BODY,
          signatories: parseSignatories(def.signatories),
          show_qr_verification: def.show_qr_verification,
          is_default: def.is_default,
        };
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    void QRCode.toDataURL('https://tslsustainability.com/verify/TSL-CERT-2026-SAMPLE', {
      width: 140,
      margin: 1,
    })
      .then(setSampleQr)
      .catch(() => {});
  }, []);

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

  // Live KPI stats
  const kpis = useMemo(() => {
    const validCount = issued.filter((c) => c.status === 'valid').length;
    const revokedCount = issued.filter((c) => c.status === 'revoked').length;
    const pendingCheckedIn = attendees.filter((a) => a.checked_in && !a.certificate_issued).length;
    const defaultTpl = templates.find((t) => t.is_default)?.name ?? 'None set';
    return { validCount, revokedCount, pendingCheckedIn, defaultTpl };
  }, [issued, attendees, templates]);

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

      const payload = {
        name: form.name.trim(),
        program_type: form.program_type.trim() || 'General Programme',
        description: form.description.trim() || null,
        orientation: form.orientation,
        primary_color: form.primary_color,
        secondary_color: form.secondary_color,
        accent_color: form.accent_color,
        border_style: form.border_style,
        background_pattern: form.background_pattern,
        logo_url: form.logo_url.trim() || null,
        partner_logo_url: form.partner_logo_url.trim() || null,
        title_text: form.title_text.trim() || null,
        subtitle_text: form.subtitle_text.trim() || null,
        body_template: form.body_template.trim() || DEFAULT_BODY,
        signatories: form.signatories
          .filter((s) => s.name.trim())
          .map((s) => ({ name: s.name.trim(), role: s.role.trim() })) as unknown as Json,
        show_qr_verification: form.show_qr_verification,
        is_default: form.is_default,
      };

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
          summary: `Updated certificate template "${payload.name}"`,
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
          summary: `Created certificate template "${payload.name}"`,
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
      const payload = {
        name: copyName,
        program_type: form.program_type.trim() || 'General Programme',
        description: form.description.trim() || null,
        orientation: form.orientation,
        primary_color: form.primary_color,
        secondary_color: form.secondary_color,
        accent_color: form.accent_color,
        border_style: form.border_style,
        background_pattern: form.background_pattern,
        logo_url: form.logo_url.trim() || null,
        partner_logo_url: form.partner_logo_url.trim() || null,
        title_text: form.title_text.trim() || null,
        subtitle_text: form.subtitle_text.trim() || null,
        body_template: form.body_template.trim() || DEFAULT_BODY,
        signatories: form.signatories
          .filter((s) => s.name.trim())
          .map((s) => ({ name: s.name.trim(), role: s.role.trim() })) as unknown as Json,
        show_qr_verification: form.show_qr_verification,
        is_default: false,
      };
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

  // --- PDF Download via jsPDF ---
  const handleDownloadPdf = async (cert: IssuedCertRow) => {
    const tpl =
      templates.find((t) => t.id === cert.template_id) ??
      templates.find((t) => t.is_default) ??
      templates[0];
    const orientation = tpl?.orientation === 'portrait' ? 'portrait' : 'landscape';
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    const primary = tpl?.primary_color || '#0C6460';
    const secondary = tpl?.secondary_color || '#024526';
    const accent = tpl?.accent_color || '#B45309';
    const borderStyle = tpl?.border_style || 'executive_double_gold';
    const bgPattern = tpl?.background_pattern || 'subtle_botanical_grid';

    // 1. Background surface & optional subtle pattern
    doc.setFillColor(bgPattern === 'ivory_parchment' ? '#FCFBF6' : '#FFFFFF');
    doc.rect(0, 0, w, h, 'F');
    if (bgPattern === 'subtle_botanical_grid') {
      doc.setFillColor('#DDECEB');
      for (let gx = 20; gx <= w - 20; gx += 14) {
        for (let gy = 20; gy <= h - 20; gy += 14) {
          doc.circle(gx, gy, 0.35, 'F');
        }
      }
    }

    // 2. Border frame honoring border_style & secondary_color
    if (borderStyle === 'executive_double_gold') {
      doc.setDrawColor(primary);
      doc.setLineWidth(2.6);
      doc.rect(9, 9, w - 18, h - 18);
      doc.setDrawColor(secondary);
      doc.setLineWidth(0.45);
      doc.rect(12.5, 12.5, w - 25, h - 25);
      doc.setDrawColor(accent);
      doc.setLineWidth(1.0);
      doc.rect(15, 15, w - 30, h - 30);
    } else if (borderStyle === 'classic_teal_frame') {
      doc.setDrawColor(primary);
      doc.setLineWidth(2.8);
      doc.rect(10, 10, w - 20, h - 20);
      doc.setDrawColor(secondary);
      doc.setLineWidth(1.0);
      doc.rect(14.5, 14.5, w - 29, h - 29);
    } else {
      // modern_minimal
      doc.setDrawColor(primary);
      doc.setLineWidth(1.1);
      doc.rect(12, 12, w - 24, h - 24);
      doc.setFillColor(secondary);
      doc.rect(12, 12, w - 24, 3.2, 'F');
    }

    // 3. Best-effort CORS-loaded primary & partner logos (with graceful text fallback)
    const [primaryLogo, partnerLogo] = await Promise.all([
      loadImageForPdf(tpl?.logo_url),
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
      const totalW = pDim.lw + gap + sDim.lw;
      const startX = (w - totalW) / 2;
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
      if (partnerLogo) {
        const sDim = fitLogo(partnerLogo, 38, 12);
        doc.addImage(partnerLogo.dataUrl, 'PNG', (w - sDim.lw) / 2, cursorY + 5, sDim.lw, sDim.lh);
        cursorY += sDim.lh + 12;
      } else {
        cursorY += 12;
      }
    }

    // 4. Wrapped multi-line title & subtitle (safe on Portrait & Landscape A4)
    const maxTextWidth = w - (orientation === 'portrait' ? 46 : 56);
    const titleFontSize = orientation === 'portrait' ? 23 : 27;
    doc.setFont('times', 'bold');
    doc.setFontSize(titleFontSize);
    doc.setTextColor('#0F172A');
    const titleLines = doc.splitTextToSize(
      tpl?.title_text || 'Certificate of Executive Completion',
      maxTextWidth
    ) as string[];
    cursorY += 5;
    doc.text(titleLines, w / 2, cursorY, { align: 'center' });
    cursorY += titleLines.length * (titleFontSize * 0.42) + 2;

    const subtitleText =
      tpl?.subtitle_text || 'ESG Advisory & IFRS S1 / S2 Sustainability Reporting';
    if (subtitleText) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(secondary);
      const subtitleLines = doc.splitTextToSize(subtitleText, maxTextWidth) as string[];
      doc.text(subtitleLines, w / 2, cursorY, { align: 'center' });
      cursorY += subtitleLines.length * 5.2 + 3;
    }

    doc.setDrawColor(accent);
    doc.setLineWidth(0.8);
    doc.line(w / 2 - 36, cursorY, w / 2 + 36, cursorY);
    cursorY += orientation === 'portrait' ? 16 : 13;

    // 5. Recipient Name & Organization
    const nameFontSize = orientation === 'portrait' ? 25 : 29;
    doc.setFont('times', 'bold');
    doc.setFontSize(nameFontSize);
    doc.setTextColor(primary);
    const nameLines = doc.splitTextToSize(cert.recipient_name, maxTextWidth) as string[];
    doc.text(nameLines, w / 2, cursorY, { align: 'center' });
    cursorY += nameLines.length * (nameFontSize * 0.42) + 2;

    if (cert.organization) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(secondary);
      const orgLines = doc.splitTextToSize(cert.organization, maxTextWidth) as string[];
      doc.text(orgLines, w / 2, cursorY, { align: 'center' });
      cursorY += orgLines.length * 5.5 + 7;
    } else {
      cursorY += 6;
    }

    // 6. Interpolated Body Paragraph
    const bodyText = interpolateCertificateBody(tpl?.body_template || DEFAULT_BODY, {
      participant_name: cert.recipient_name,
      program_title: cert.program_title,
      organization: cert.organization || '',
      date: formatDate(cert.completion_date || cert.issue_date),
      certificate_id: cert.certificate_code,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11.5);
    doc.setTextColor('#1E293B');
    const wrappedBody = doc.splitTextToSize(bodyText, w - (orientation === 'portrait' ? 52 : 68));
    doc.text(wrappedBody, w / 2, cursorY, { align: 'center' });

    // 7. Signatories & Verification QR Seal (non-overlapping layout for Portrait & Landscape)
    const sigs = tpl ? parseSignatories(tpl.signatories) : [];
    const showQr = tpl?.show_qr_verification !== false;
    const sigY = h - (orientation === 'portrait' ? 54 : 44);
    if (sigs.length > 0) {
      const sigLeft = 24;
      const sigRight = showQr ? w - 50 : w - 24;
      const span = (sigRight - sigLeft) / sigs.length;
      const maxSigWidth = Math.max(36, span - 8);
      sigs.forEach((sig, i) => {
        const cx = sigLeft + span * i + span / 2;
        const lineHalf = Math.min(28, maxSigWidth / 2);
        doc.setDrawColor(secondary);
        doc.setLineWidth(0.45);
        doc.line(cx - lineHalf, sigY, cx + lineHalf, sigY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor('#0F172A');
        const sigNameLines = doc.splitTextToSize(sig.name, maxSigWidth) as string[];
        doc.text(sigNameLines, cx, sigY + 5.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor('#475569');
        const sigRoleLines = doc.splitTextToSize(sig.role, maxSigWidth) as string[];
        doc.text(sigRoleLines, cx, sigY + 5.5 + sigNameLines.length * 4.5, { align: 'center' });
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
    doc.text(`ID: ${cert.certificate_code} · Verify: ${verifyUrl}`, 18, h - 18);

    doc.save(`${cert.certificate_code}.pdf`);
    notify('success', `Downloaded ${cert.certificate_code}.pdf.`);
  };

  const handlePrintCertificate = async (cert: IssuedCertRow) => {
    const tpl =
      templates.find((t) => t.id === cert.template_id) ??
      templates.find((t) => t.is_default) ??
      templates[0];
    if (!tpl) {
      notify('error', 'No certificate template available for printing.');
      return;
    }
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://tslsustainability.com';
    const qrUrl = await QRCode.toDataURL(`${origin}/verify/${cert.certificate_code}`, {
      width: 160,
      margin: 1,
    }).catch(() => '');
    setPrintCert({ cert, template: tpl, qrUrl });
    setTimeout(() => {
      window.print();
    }, 120);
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

      // Reset registration_attendees.certificate_issued/code for delegates with no other valid cert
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
        metadata: {
          count: deleted.length,
          certificate_codes: deletedCodes,
          reset_attendee_ids: attendeeIdsToReset,
        },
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
            onClick={() => void handlePrintCertificate(r)}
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

  const previewBody = interpolateCertificateBody(form.body_template || DEFAULT_BODY, {
    participant_name: 'Abena Osei-Mensah',
    program_title: 'IFRS S1 & S2 Sustainability Reporting for Preparers',
    organization: 'Ghana Sustainability & Assurance Forum',
    date: formatDate(new Date().toISOString()),
    certificate_id: 'TSL-CERT-2026-SAMPLE',
  });

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <AdminPageHeader
          breadcrumbs={[
            { label: 'Admin', to: '/admin' },
            { label: 'Certificates' },
          ]}
          eyebrow="Credentialing & Verification"
          title="Certificates Designer & Verification Registry"
          description="Configure branded executive completion certificate templates, issue verifiable credentials to checked-in delegates, and audit public verification status."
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
              label: `Configurable Certificate Designer (${templates.length})`,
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
            {/* Template Selector & Quick Actions Bar */}
            <AdminSectionCard
              title="Template Library"
              description="Select a saved layout to edit, duplicate a baseline design, or designate the default credential template."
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
                      Duplicate Template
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
                      onClick={() => setForm(EMPTY_TEMPLATE)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      New Template
                    </button>
                  </div>
                ) : undefined
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                {templates.map((tpl) => {
                  const selected = form.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => loadTemplateIntoForm(tpl)}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        selected
                          ? 'bg-[#0C6460] text-white border-[#0C6460]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>{tpl.name}</span>
                      {tpl.is_default && (
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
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
            </AdminSectionCard>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left Pane: Designer Controls */}
              <AdminSectionCard
                className="xl:col-span-5"
                title={form.id ? 'Template Configuration' : 'New Certificate Template'}
                description="All changes preview live on the adjacent A4 canvas."
              >
                <form onSubmit={(e) => void handleSaveTemplate(e)} className="space-y-4">
                  {!canManageCerts && (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      You have read-only access to certificate templates. Editing, creating, or issuing certificates requires the <code className="font-mono">certificates.manage</code> permission.
                    </div>
                  )}
                  <fieldset disabled={!canManageCerts || savingTemplate} className="space-y-4 disabled:opacity-75">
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
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-tprog`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Program Type
                      </label>
                      <input
                        id={`${fid}-tprog`}
                        type="text"
                        autoComplete="off"
                        value={form.program_type}
                        onChange={(e) => setForm((p) => ({ ...p, program_type: e.target.value }))}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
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
                        className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="landscape">Landscape (A4)</option>
                        <option value="portrait">Portrait (A4)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor={`${fid}-c1`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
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
                      <label
                        htmlFor={`${fid}-c2`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Secondary
                      </label>
                      <input
                        id={`${fid}-c2`}
                        type="color"
                        value={form.secondary_color}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, secondary_color: e.target.value }))
                        }
                        className="w-full h-11 p-1 border border-slate-300 rounded-lg"
                      />
                      <span className="block text-[11px] font-mono text-slate-500 mt-0.5 uppercase">
                        {form.secondary_color}
                      </span>
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-c3`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={`${fid}-bs`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Border Style
                      </label>
                      <select
                        id={`${fid}-bs`}
                        value={form.border_style}
                        onChange={(e) => setForm((p) => ({ ...p, border_style: e.target.value }))}
                        className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="executive_double_gold">Executive Double Gold</option>
                        <option value="classic_teal_frame">Classic Teal Frame</option>
                        <option value="modern_minimal">Modern Minimal</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-bp`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Background Pattern
                      </label>
                      <select
                        id={`${fid}-bp`}
                        value={form.background_pattern}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, background_pattern: e.target.value }))
                        }
                        className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="subtle_botanical_grid">Subtle Botanical Grid</option>
                        <option value="ivory_parchment">Ivory Parchment</option>
                        <option value="clean_white">Clean White</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <AdminImageUploader
                      label="Primary Organization Logo"
                      value={form.logo_url}
                      onChange={(url) => setForm((p) => ({ ...p, logo_url: url }))}
                      folder="certificates"
                      aspectHint="logo"
                      hint="Displayed in the certificate header. Transparent PNG recommended; converted to WebP automatically."
                      disabled={!canManageCerts || savingTemplate}
                    />
                    <AdminImageUploader
                      label="Partner Logo (Optional)"
                      value={form.partner_logo_url}
                      onChange={(url) => setForm((p) => ({ ...p, partner_logo_url: url }))}
                      folder="certificates"
                      aspectHint="logo"
                      hint="Optional co-branding or accreditation body crest shown beside the primary logo."
                      disabled={!canManageCerts || savingTemplate}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-tt`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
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
                    <label
                      htmlFor={`${fid}-tst`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Subtitle / Accreditation Line
                    </label>
                    <input
                      id={`${fid}-tst`}
                      type="text"
                      value={form.subtitle_text}
                      onChange={(e) => setForm((p) => ({ ...p, subtitle_text: e.target.value }))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-body`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Body Template (Insert dynamic tokens)
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {DYNAMIC_TOKENS.map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, body_template: `${p.body_template} ${tok}` }))
                          }
                          className="min-h-[44px] px-3 py-1.5 text-xs font-mono font-semibold bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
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

                  {/* Authorized Signatories */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Authorized Signatories
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            signatories: [...p.signatories, { name: '', role: '' }],
                          }))
                        }
                        className="inline-flex items-center gap-1 min-h-[44px] px-2 text-xs font-semibold text-[#0C6460] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Add Signatory
                      </button>
                    </div>
                    {form.signatories.map((sig, idx) => (
                      <div key={idx} className="flex gap-2 items-center">
                        <input
                          type="text"
                          aria-label={`Signatory ${idx + 1} name`}
                          placeholder="Signatory name…"
                          value={sig.name}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              signatories: p.signatories.map((s, i) =>
                                i === idx ? { ...s, name: e.target.value } : s
                              ),
                            }))
                          }
                          className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          aria-label={`Signatory ${idx + 1} title`}
                          placeholder="Title or organization…"
                          value={sig.role}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              signatories: p.signatories.map((s, i) =>
                                i === idx ? { ...s, role: e.target.value } : s
                              ),
                            }))
                          }
                          className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          aria-label={`Remove signatory ${idx + 1}`}
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              signatories: p.signatories.filter((_, i) => i !== idx),
                            }))
                          }
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 hover:bg-red-50 rounded-lg shrink-0"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.show_qr_verification}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, show_qr_verification: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#0C6460]"
                      />
                      Include QR Verification Seal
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
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        {savingTemplate ? 'Saving…' : 'Save Template'}
                      </button>
                    </div>
                  )}
                </form>
              </AdminSectionCard>

              {/* Right Pane: Sticky Live Visual Preview Canvas */}
              <AdminSectionCard
                className="xl:col-span-7 xl:sticky xl:top-20"
                title={`Live Visual Canvas (${form.orientation === 'landscape' ? 'Landscape A4' : 'Portrait A4'})`}
                description="Rendered with sample participant tokens and public verification QR seal."
              >
                <div className="bg-slate-100 border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col items-center justify-center">
                  <CertificatePreviewCanvas
                    orientation={form.orientation}
                    primaryColor={form.primary_color}
                    secondaryColor={form.secondary_color}
                    accentColor={form.accent_color}
                    borderStyle={form.border_style}
                    backgroundPattern={form.background_pattern}
                    logoUrl={form.logo_url}
                    partnerLogoUrl={form.partner_logo_url}
                    titleText={form.title_text}
                    subtitleText={form.subtitle_text}
                    recipientName="Abena Osei-Mensah"
                    organization="Ghana Sustainability & Assurance Forum"
                    bodyText={previewBody}
                    signatories={form.signatories}
                    showQr={form.show_qr_verification}
                    qrUrl={sampleQr}
                    certificateCode="TSL-CERT-2026-SAMPLE"
                  />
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

      {/* PRINT-ONLY CERTIFICATE SHEET (honors Portrait vs Landscape A4 cleanly) */}
      {printCert && (
        <>
          <style media="print">{`@page certificate-active { size: A4 ${printCert.template.orientation === 'portrait' ? 'portrait' : 'landscape'}; margin: 0; }`}</style>
          <div
            className="hidden print:block print-certificate-sheet"
            style={{
              page: 'certificate-active',
              inlineSize: printCert.template.orientation === 'portrait' ? '210mm' : '297mm',
              blockSize: printCert.template.orientation === 'portrait' ? '297mm' : '210mm',
            }}
          >
            <CertificatePreviewCanvas
              orientation={printCert.template.orientation}
              primaryColor={printCert.template.primary_color || '#0C6460'}
              secondaryColor={printCert.template.secondary_color || '#024526'}
              accentColor={printCert.template.accent_color || '#B45309'}
              borderStyle={printCert.template.border_style || 'executive_double_gold'}
              backgroundPattern={printCert.template.background_pattern || 'subtle_botanical_grid'}
              logoUrl={printCert.template.logo_url || ''}
              partnerLogoUrl={printCert.template.partner_logo_url || ''}
              titleText={printCert.template.title_text || 'Certificate of Completion'}
              subtitleText={printCert.template.subtitle_text || ''}
              recipientName={printCert.cert.recipient_name}
              organization={printCert.cert.organization || ''}
              bodyText={interpolateCertificateBody(
                printCert.template.body_template || DEFAULT_BODY,
                {
                  participant_name: printCert.cert.recipient_name,
                  program_title: printCert.cert.program_title,
                  organization: printCert.cert.organization || '',
                  date: formatDate(printCert.cert.completion_date || printCert.cert.issue_date),
                  certificate_id: printCert.cert.certificate_code,
                }
              )}
              signatories={parseSignatories(printCert.template.signatories)}
              showQr={printCert.template.show_qr_verification}
              qrUrl={printCert.qrUrl}
              certificateCode={printCert.cert.certificate_code}
              forPrint
            />
          </div>
        </>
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
                  <label
                    htmlFor={`${fid}-iname`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-iemail`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-iorg`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-idate`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-iev`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-itpl`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`${fid}-iprog`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                  <label
                    htmlFor={`${fid}-bev`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Select Event
                  </label>
                  <select
                    id={`${fid}-bev`}
                    value={bulkEventId}
                    onChange={(e) => setBulkEventId(e.target.value)}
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
                  <label
                    htmlFor={`${fid}-btpl`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                        {t.name}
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

function CertificatePreviewCanvas({
  orientation,
  primaryColor,
  secondaryColor = '#024526',
  accentColor,
  borderStyle,
  backgroundPattern,
  logoUrl,
  partnerLogoUrl,
  titleText,
  subtitleText,
  recipientName,
  organization,
  bodyText,
  signatories,
  showQr,
  qrUrl,
  certificateCode,
  forPrint = false,
}: {
  orientation: 'landscape' | 'portrait';
  primaryColor: string;
  secondaryColor?: string;
  accentColor: string;
  borderStyle: string;
  backgroundPattern: string;
  logoUrl: string;
  partnerLogoUrl: string;
  titleText: string;
  subtitleText: string;
  recipientName: string;
  organization: string;
  bodyText: string;
  signatories: Signatory[];
  showQr: boolean;
  qrUrl: string;
  certificateCode: string;
  forPrint?: boolean;
}) {
  const bgStyle = backgroundPattern === 'ivory_parchment' ? '#FCFBF6' : '#FFFFFF';

  return (
    <div
      className={`w-full relative shadow-md flex flex-col justify-between ${
        forPrint
          ? 'h-full overflow-hidden p-8 shadow-none'
          : orientation === 'landscape'
            ? 'max-w-[680px] min-h-[380px] p-4 sm:p-5'
            : 'max-w-[440px] min-h-[480px] p-4 sm:p-5'
      }`}
      style={{
        backgroundColor: bgStyle,
        border: `8px solid ${primaryColor}`,
        backgroundImage:
          backgroundPattern === 'subtle_botanical_grid'
            ? 'radial-gradient(rgba(12, 100, 96, 0.08) 1px, transparent 1px)'
            : undefined,
        backgroundSize: '18px 18px',
      }}
    >
      <div
        className={`flex-1 flex flex-col justify-between text-center gap-3 ${
          forPrint ? 'p-7' : 'p-4 sm:p-5'
        }`}
        style={{
          border:
            borderStyle === 'executive_double_gold'
              ? `2px solid ${accentColor}`
              : borderStyle === 'classic_teal_frame'
                ? `2px solid ${secondaryColor}`
                : '1px solid #E2E8F0',
        }}
      >
        {/* Top Logos & Heading */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-center gap-5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="TSL Sustainability"
                width={100}
                height={36}
                className="h-8 w-auto object-contain"
              />
            ) : (
              <span
                className="text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{ color: secondaryColor }}
              >
                TSL Sustainability Academy
              </span>
            )}
            {partnerLogoUrl && (
              <img
                src={partnerLogoUrl}
                alt="Partner institution"
                width={100}
                height={36}
                className="h-8 w-auto object-contain"
              />
            )}
          </div>
          <p
            className={`${
              forPrint ? 'text-2xl' : 'text-lg sm:text-xl'
            } font-serif font-bold text-slate-900 leading-tight`}
          >
            {titleText || 'Certificate of Executive Completion'}
          </p>
          {subtitleText && (
            <p
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: secondaryColor }}
            >
              {subtitleText}
            </p>
          )}
          <div className="w-16 h-0.5 mx-auto" style={{ backgroundColor: accentColor }} />
        </div>

        {/* Recipient & Body */}
        <div className="my-1.5 space-y-1.5">
          <p
            className={`${
              forPrint ? 'text-3xl' : 'text-xl sm:text-2xl'
            } font-serif font-bold leading-snug`}
            style={{ color: primaryColor }}
          >
            {recipientName}
          </p>
          {organization && (
            <p
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: secondaryColor }}
            >
              {organization}
            </p>
          )}
          <p className="text-xs text-slate-700 leading-relaxed max-w-lg mx-auto">{bodyText}</p>
        </div>

        {/* Signatories & Verification QR */}
        <div className="flex flex-wrap sm:flex-nowrap items-end justify-between gap-3 pt-2">
          <div className="flex-1 flex flex-wrap items-end justify-around gap-3 min-w-0">
            {signatories.map((sig, idx) => (
              <div key={idx} className="text-center min-w-[110px] max-w-[180px]">
                <div className="border-t border-slate-400 pt-1">
                  <p className="text-[11px] font-bold text-slate-900 leading-snug">
                    {sig.name || 'Signatory'}
                  </p>
                  <p className="text-[10px] text-slate-600 leading-snug">{sig.role}</p>
                </div>
              </div>
            ))}
          </div>

          {showQr && qrUrl && (
            <div className="text-center shrink-0 mx-auto sm:mx-0">
              <img
                src={qrUrl}
                alt={`Verification QR code ${certificateCode}`}
                width={56}
                height={56}
                className="w-14 h-14 border border-slate-200 bg-white p-0.5 mx-auto"
              />
              <p className="text-[9px] font-mono text-slate-600 mt-0.5" translate="no">
                {certificateCode}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

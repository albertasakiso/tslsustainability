import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  CheckCircle2,
  Code2,
  CopyPlus,
  Edit3,
  Eye,
  FileCode,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type {
  Json,
  NotificationTemplateChannel,
  TableRow,
} from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminPaginationBar,
  AdminSectionCard,
  AdminStatusPill,
  paginateItems,
} from '../../../components/admin/AdminPrimitives';
import {
  asStringArray,
  callAdminApi,
  formatDate,
  formatNumber,
  logAudit,
  slugify,
} from '../../../components/admin/adminUtils';

type NotificationTemplateRow = TableRow<'notification_templates'>;

interface MergeTagSpec {
  key: string;
  label: string;
  sample: string;
}

const MERGE_TAGS: readonly MergeTagSpec[] = [
  { key: 'participant_name', label: 'Participant Name', sample: 'Dr. Kwame Mensah' },
  { key: 'event_title', label: 'Event Title', sample: 'IFRS S1 & S2 Executive Preparers Workshop' },
  { key: 'event_date', label: 'Event Date', sample: '14 Dec 2026' },
  { key: 'event_location', label: 'Event Location', sample: 'Accra, Ghana (Hybrid)' },
  { key: 'registration_code', label: 'Registration Code', sample: 'TSL-REG-2026-DEMO' },
  { key: 'checkin_pin', label: 'Check-In PIN', sample: '482910' },
  { key: 'invoice_number', label: 'Invoice Number', sample: 'INV-TSL-2026-0042' },
  { key: 'amount_paid', label: 'Amount Paid', sample: 'GHS 2,500.00' },
  { key: 'certificate_code', label: 'Certificate Code', sample: 'TSL-CERT-2026-IFRS-0001' },
  { key: 'verify_url', label: 'Verify URL', sample: 'https://tslsustainability.com/verify/TSL-CERT-2026-IFRS-0001' },
  { key: 'unsubscribe_url', label: 'Unsubscribe URL', sample: 'https://tslsustainability.com/unsubscribe' },
] as const;

const TRIGGER_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  defaultChannel: NotificationTemplateChannel;
}> = [
  { value: 'event_registration_confirmed', label: 'Event Registration Confirmed', defaultChannel: 'email' },
  { value: 'payment_invoice_receipt', label: 'Payment Invoice & Receipt', defaultChannel: 'email' },
  { value: 'training_enrollment_confirmed', label: 'TSL Academy Enrollment Confirmed', defaultChannel: 'email' },
  { value: 'certificate_issued', label: 'Certificate Issued', defaultChannel: 'email' },
  { value: 'event_reminder', label: 'Pre-Event Logistics Reminder', defaultChannel: 'email' },
  { value: 'event_pass_pin', label: 'Delegate Pass & 6-Digit PIN (SMS)', defaultChannel: 'sms' },
  { value: 'payment_confirmed', label: 'Payment Confirmed Notice (SMS)', defaultChannel: 'sms' },
  { value: 'event_broadcast', label: 'Event Update Broadcast (SMS)', defaultChannel: 'sms' },
  { value: 'custom_campaign', label: 'Custom Campaign / Announcement', defaultChannel: 'email' },
];

const SAMPLE_VARS: Record<string, string> = Object.fromEntries(
  MERGE_TAGS.map((t) => [t.key, t.sample])
);

const GSM7_BASIC_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
const GSM7_EXTENDED_CHARS = new Set('^{}\\[~]|€');

interface SmsMetrics {
  encoding: 'GSM-7' | 'UCS-2';
  characters: number;
  septets: number;
  segments: number;
  per_segment_limit: number;
  remaining_in_segment: number;
}

function analyzeSmsMetrics(text: string): SmsMetrics {
  let isGsm7 = true;
  let septets = 0;
  for (const ch of text) {
    if (GSM7_BASIC_CHARS.has(ch)) {
      septets += 1;
    } else if (GSM7_EXTENDED_CHARS.has(ch)) {
      septets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }
  const characters = text.length;
  if (isGsm7) {
    if (septets === 0) {
      return {
        encoding: 'GSM-7',
        characters: 0,
        septets: 0,
        segments: 1,
        per_segment_limit: 160,
        remaining_in_segment: 160,
      };
    }
    const segments = septets <= 160 ? 1 : Math.ceil(septets / 153);
    const limit = segments === 1 ? 160 : 153;
    const capacity = segments === 1 ? 160 : segments * 153;
    return {
      encoding: 'GSM-7',
      characters,
      septets,
      segments,
      per_segment_limit: limit,
      remaining_in_segment: Math.max(0, capacity - septets),
    };
  }
  const segments = characters <= 70 ? 1 : Math.ceil(characters / 67);
  const limit = segments === 1 ? 70 : 67;
  const capacity = segments === 1 ? 70 : segments * 67;
  return {
    encoding: 'UCS-2',
    characters,
    septets: characters * 2,
    segments,
    per_segment_limit: limit,
    remaining_in_segment: Math.max(0, capacity - characters),
  };
}

function escapeHtmlBasic(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLocalTokens(raw: string, vars: Record<string, string>, escapeValues = false): string {
  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const val = vars[key] ?? '';
    return escapeValues ? escapeHtmlBasic(val) : val;
  });
}

function extractUsedMergeVariables(fields: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  for (const field of fields) {
    if (!field) continue;
    let m: RegExpExecArray | null = re.exec(field);
    while (m) {
      if (m[1]) found.add(m[1]);
      m = re.exec(field);
    }
    re.lastIndex = 0;
  }
  return Array.from(found);
}

interface TemplateFormState {
  id?: string;
  slug: string;
  name: string;
  channel: NotificationTemplateChannel;
  trigger_key: string;
  subject: string;
  preheader: string;
  body_html: string;
  body_text: string;
  is_active: boolean;
  is_default: boolean;
}

const DEFAULT_EMAIL_HTML = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:620px;margin:0 auto;line-height:1.6;">
  <div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0;">
    <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;">TSL Sustainability &amp; TSL Academy</p>
    <h1 style="margin:8px 0 0;font-size:22px;font-weight:700;">{{event_title}}</h1>
  </div>
  <div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px;background:#ffffff;">
    <p>Dear {{participant_name}},</p>
    <p>This message confirms your details for <strong>{{event_title}}</strong> scheduled for {{event_date}} ({{event_location}}).</p>
    <p>Registration Code: <strong>{{registration_code}}</strong> | Check-In PIN: <strong>{{checkin_pin}}</strong></p>
    <hr style="border:0;border-top:1px solid #e2e8f0;margin:20px 0;"/>
    <p style="font-size:12px;color:#64748b;">TSL Sustainability Ltd, Accra, Ghana.<br/><a href="{{unsubscribe_url}}" style="color:#0C6460;">Manage communication preferences or unsubscribe</a></p>
  </div>
</div>`;

const EMPTY_FORM: TemplateFormState = {
  slug: '',
  name: '',
  channel: 'email',
  trigger_key: 'event_registration_confirmed',
  subject: 'Update: {{event_title}} ({{registration_code}})',
  preheader: 'Official communication from TSL Sustainability & TSL Academy.',
  body_html: DEFAULT_EMAIL_HTML,
  body_text:
    'Dear {{participant_name}},\n\nYour details for {{event_title}} on {{event_date}} ({{event_location}}) are confirmed. Code: {{registration_code}} | PIN: {{checkin_pin}}.\n\nManage preferences: {{unsubscribe_url}}',
  is_active: true,
  is_default: false,
};

type ActiveInsertField = 'subject' | 'body_html' | 'body_text';
type TemplateActiveFilter = 'all' | 'active' | 'inactive';
type TemplateSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'name_asc'
  | 'name_desc'
  | 'channel_asc'
  | 'trigger_asc';

interface ServerPreviewResult {
  subject: string;
  preheader: string;
  body_html: string;
  body_text: string;
  sms_metrics: SmsMetrics | null;
}

export function NotificationTemplatesManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManage =
    hasPermission('marketing.manage') ||
    hasPermission('settings.manage') ||
    hasPermission('events.manage');
  const fid = useId();

  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<NotificationTemplateRow[]>([]);
  const [channelFilter, setChannelFilter] = useState<'all' | NotificationTemplateChannel>('all');
  const [activeFilter, setActiveFilter] = useState<TemplateActiveFilter>('all');
  const [triggerFilter, setTriggerFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<TemplateSortOption>('updated_desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Editor state
  const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NotificationTemplateRow | null>(null);
  const [activeField, setActiveField] = useState<ActiveInsertField>('body_html');
  const [previewMode, setPreviewMode] = useState<'rendered' | 'plain'>('rendered');

  // Server preview & Test Send Modal
  const [serverPreview, setServerPreview] = useState<ServerPreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const subjectRef = useRef<HTMLInputElement | null>(null);
  const htmlRef = useRef<HTMLTextAreaElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  const loadTemplateIntoForm = useCallback((tpl: NotificationTemplateRow) => {
    setForm({
      id: tpl.id,
      slug: tpl.slug,
      name: tpl.name,
      channel: tpl.channel,
      trigger_key: tpl.trigger_key,
      subject: tpl.subject ?? '',
      preheader: tpl.preheader ?? '',
      body_html: tpl.body_html ?? '',
      body_text: tpl.body_text ?? '',
      is_active: tpl.is_active,
      is_default: tpl.is_default,
    });
    setActiveField(tpl.channel === 'sms' ? 'body_text' : 'body_html');
    setServerPreview(null);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('notification_templates')
        .select('*')
        .order('channel', { ascending: true })
        .order('trigger_key', { ascending: true })
        .order('is_default', { ascending: false });

      if (error) {
        notify('error', error.message);
        return;
      }

      const rows = data ?? [];
      setTemplates(rows);
      setForm((prev) => {
        if (prev.id) {
          const refreshed = rows.find((r) => r.id === prev.id);
          if (refreshed) {
            return {
              id: refreshed.id,
              slug: refreshed.slug,
              name: refreshed.name,
              channel: refreshed.channel,
              trigger_key: refreshed.trigger_key,
              subject: refreshed.subject ?? '',
              preheader: refreshed.preheader ?? '',
              body_html: refreshed.body_html ?? '',
              body_text: refreshed.body_text ?? '',
              is_active: refreshed.is_active,
              is_default: refreshed.is_default,
            };
          }
        }
        if (rows.length > 0 && !prev.name) {
          const first = rows[0];
          return {
            id: first.id,
            slug: first.slug,
            name: first.name,
            channel: first.channel,
            trigger_key: first.trigger_key,
            subject: first.subject ?? '',
            preheader: first.preheader ?? '',
            body_html: first.body_html ?? '',
            body_text: first.body_text ?? '',
            is_active: first.is_active,
            is_default: first.is_default,
          };
        }
        return prev;
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const distinctTriggers = useMemo(() => {
    const map = new Map<string, string>();
    TRIGGER_OPTIONS.forEach((opt) => map.set(opt.value, opt.label));
    templates.forEach((t) => {
      if (!map.has(t.trigger_key)) {
        map.set(t.trigger_key, t.trigger_key.replace(/_/g, ' '));
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = templates.filter((t) => {
      if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
      if (activeFilter === 'active' && !t.is_active) return false;
      if (activeFilter === 'inactive' && t.is_active) return false;
      if (triggerFilter !== 'all' && t.trigger_key !== triggerFilter) return false;
      if (q) {
        const hay = `${t.name} ${t.slug} ${t.trigger_key} ${t.subject ?? ''} ${t.body_text}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      const aTime = Date.parse(a.updated_at || a.created_at || '') || 0;
      const bTime = Date.parse(b.updated_at || b.created_at || '') || 0;
      switch (sortBy) {
        case 'updated_asc':
          return aTime - bTime;
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'channel_asc': {
          const cmp = a.channel.localeCompare(b.channel);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
        case 'trigger_asc': {
          const cmp = a.trigger_key.localeCompare(b.trigger_key);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
        case 'updated_desc':
        default:
          return bTime - aTime;
      }
    });
  }, [templates, channelFilter, activeFilter, triggerFilter, searchQuery, sortBy]);

  const paginatedTemplates = useMemo(
    () => paginateItems(filteredTemplates, page, pageSize),
    [filteredTemplates, page, pageSize]
  );

  const kpis = useMemo(() => {
    const emailCount = templates.filter((t) => t.channel === 'email').length;
    const smsCount = templates.filter((t) => t.channel === 'sms').length;
    const activeCount = templates.filter((t) => t.is_active).length;
    const defaultCount = templates.filter((t) => t.is_default && t.is_active).length;
    return { emailCount, smsCount, activeCount, defaultCount };
  }, [templates]);

  // Live rendered preview (client-side instant + server-side authoritative override)
  const localRendered = useMemo(() => {
    const subject = renderLocalTokens(form.subject || '', SAMPLE_VARS, false);
    const preheader = renderLocalTokens(form.preheader || '', SAMPLE_VARS, false);
    const bodyText = renderLocalTokens(form.body_text || '', SAMPLE_VARS, false);
    const bodyHtml = form.body_html.trim()
      ? renderLocalTokens(form.body_html, SAMPLE_VARS, true)
      : `<div style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#0f172a;padding:20px;">${escapeHtmlBasic(bodyText).replace(/\n/g, '<br/>')}</div>`;
    return {
      subject,
      preheader,
      body_html: bodyHtml,
      body_text: bodyText,
      sms_metrics: form.channel === 'sms' ? analyzeSmsMetrics(bodyText) : null,
    };
  }, [form.subject, form.preheader, form.body_html, form.body_text, form.channel]);

  const effectivePreview = serverPreview ?? localRendered;

  const insertMergeTag = (tagKey: string) => {
    const token = `{{${tagKey}}}`;
    const targetField: ActiveInsertField =
      form.channel === 'sms' ? 'body_text' : activeField;

    const el =
      targetField === 'subject'
        ? subjectRef.current
        : targetField === 'body_html'
          ? htmlRef.current
          : textRef.current;

    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const currentVal = form[targetField];
      const nextVal = `${currentVal.slice(0, start)}${token}${currentVal.slice(end)}`;
      setForm((prev) => ({ ...prev, [targetField]: nextVal }));
      setServerPreview(null);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      setForm((prev) => ({
        ...prev,
        [targetField]: prev[targetField] ? `${prev[targetField]} ${token}` : token,
      }));
      setServerPreview(null);
    }
  };

  const handleServerPreview = async () => {
    setPreviewLoading(true);
    const res = await callAdminApi<
      Record<string, unknown> & {
        subject?: string;
        preheader?: string;
        body_html?: string;
        body_text?: string;
        sms_metrics?: SmsMetrics | null;
      }
    >('/api/notifications', {
      action: 'preview_template',
      template_id: form.id || undefined,
      channel: form.channel,
      trigger_key: form.trigger_key,
      subject: form.channel === 'email' ? form.subject : null,
      preheader: form.channel === 'email' ? form.preheader : null,
      body_html: form.channel === 'email' ? form.body_html : null,
      body_text: form.body_text,
    });
    setPreviewLoading(false);

    if (!res.ok || !res.data) {
      notify('error', res.error || 'Unable to run server-side template preview.');
      return;
    }

    setServerPreview({
      subject: String(res.data.subject ?? ''),
      preheader: String(res.data.preheader ?? ''),
      body_html: String(res.data.body_html ?? ''),
      body_text: String(res.data.body_text ?? ''),
      sms_metrics: (res.data.sms_metrics as SmsMetrics | null) ?? null,
    });
    notify('success', 'Server-rendered preview tested with live API token engine.');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to edit notification templates.');
      return;
    }
    if (!form.name.trim() || !form.trigger_key.trim() || !form.body_text.trim()) {
      notify('error', 'Template name, trigger key, and plain-text message body are required.');
      return;
    }

    setSaving(true);
    const normalizedSlug = (form.slug.trim() || slugify(`${form.name}-${form.channel}`)).toLowerCase();
    const prevDefault = templates.find(
      (t) =>
        t.channel === form.channel &&
        t.trigger_key === form.trigger_key.trim() &&
        t.is_default &&
        t.id !== form.id
    );
    let clearedPrevDefault = false;

    try {
      if (form.is_default && prevDefault) {
        const { error: clearErr } = await supabase
          .from('notification_templates')
          .update({ is_default: false })
          .eq('channel', form.channel)
          .eq('trigger_key', form.trigger_key.trim())
          .eq('is_default', true)
          .neq('id', form.id ?? '00000000-0000-0000-0000-000000000000');
        if (clearErr) throw clearErr;
        clearedPrevDefault = true;
      }

      const mergeVars = extractUsedMergeVariables([
        form.subject,
        form.preheader,
        form.body_html,
        form.body_text,
      ]);

      const payload = {
        slug: normalizedSlug,
        name: form.name.trim(),
        channel: form.channel,
        trigger_key: form.trigger_key.trim(),
        subject: form.channel === 'email' ? form.subject.trim() || null : null,
        preheader: form.channel === 'email' ? form.preheader.trim() || null : null,
        body_html: form.channel === 'email' ? form.body_html.trim() || null : null,
        body_text: form.body_text.trim(),
        merge_variables: mergeVars as unknown as Json,
        is_active: form.is_active,
        is_default: form.is_default,
        updated_by: actor.id,
      };

      if (form.id) {
        const { error } = await supabase
          .from('notification_templates')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'notification_template.update',
          entityType: 'notification_templates',
          entityId: form.id,
          summary: `Updated ${payload.channel.toUpperCase()} template "${payload.name}" (${payload.trigger_key})`,
        });
      } else {
        const { data, error } = await supabase
          .from('notification_templates')
          .insert({ ...payload, created_by: actor.id })
          .select('*')
          .single();
        if (error) throw error;
        setForm((prev) => ({ ...prev, id: data.id, slug: data.slug }));
        await logAudit(actor, {
          action: 'notification_template.create',
          entityType: 'notification_templates',
          entityId: data.id,
          summary: `Created ${payload.channel.toUpperCase()} template "${payload.name}" (${payload.trigger_key})`,
        });
      }

      notify('success', `Saved template "${payload.name}".`);
      setServerPreview(null);
      await loadAll();
    } catch (err) {
      if (clearedPrevDefault && prevDefault) {
        await supabase
          .from('notification_templates')
          .update({ is_default: true })
          .eq('id', prevDefault.id);
      }
      notify('error', err instanceof Error ? err.message : 'Unable to save notification template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl?: NotificationTemplateRow) => {
    if (!canManage) {
      notify('error', 'You do not have permission to duplicate templates.');
      return;
    }
    const source = tpl ?? {
      name: form.name || 'Custom Template',
      slug: form.slug || 'custom-template',
      channel: form.channel,
      trigger_key: form.trigger_key,
      subject: form.subject || null,
      preheader: form.preheader || null,
      body_html: form.body_html || null,
      body_text: form.body_text,
      merge_variables: extractUsedMergeVariables([form.subject, form.body_html, form.body_text]) as unknown as Json,
    };

    const suffix = Math.random().toString(36).slice(2, 6);
    const copyName = `${source.name} (Copy)`;
    const copySlug = `${slugify(source.slug || source.name)}-${suffix}`;

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('notification_templates')
        .insert({
          slug: copySlug,
          name: copyName,
          channel: source.channel,
          trigger_key: source.trigger_key,
          subject: source.subject,
          preheader: source.preheader,
          body_html: source.body_html,
          body_text: source.body_text,
          merge_variables: source.merge_variables,
          is_active: true,
          is_default: false,
          created_by: actor.id,
          updated_by: actor.id,
        })
        .select('*')
        .single();
      if (error) throw error;

      await logAudit(actor, {
        action: 'notification_template.duplicate',
        entityType: 'notification_templates',
        entityId: data.id,
        summary: `Duplicated template "${source.name}" as "${copyName}"`,
      });
      loadTemplateIntoForm(data);
      notify('success', `Duplicated template as "${copyName}".`);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to duplicate template.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (
    tpl: NotificationTemplateRow,
    field: 'is_active' | 'is_default'
  ) => {
    if (!canManage) {
      notify('error', 'You do not have permission to update templates.');
      return;
    }
    setSaving(true);
    try {
      if (field === 'is_default') {
        if (tpl.is_default) return;
        const { error: clearErr } = await supabase
          .from('notification_templates')
          .update({ is_default: false })
          .eq('channel', tpl.channel)
          .eq('trigger_key', tpl.trigger_key)
          .eq('is_default', true);
        if (clearErr) throw clearErr;
        const { error } = await supabase
          .from('notification_templates')
          .update({ is_default: true, is_active: true, updated_by: actor.id })
          .eq('id', tpl.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'notification_template.set_default',
          entityType: 'notification_templates',
          entityId: tpl.id,
          summary: `Set "${tpl.name}" as default ${tpl.channel.toUpperCase()} template for ${tpl.trigger_key}`,
        });
        notify('success', `"${tpl.name}" is now the active default for ${tpl.trigger_key}.`);
      } else {
        const nextVal = !tpl.is_active;
        const { error } = await supabase
          .from('notification_templates')
          .update({ is_active: nextVal, updated_by: actor.id })
          .eq('id', tpl.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'notification_template.toggle_active',
          entityType: 'notification_templates',
          entityId: tpl.id,
          summary: `${nextVal ? 'Activated' : 'Deactivated'} notification template "${tpl.name}"`,
        });
        notify('success', `${nextVal ? 'Activated' : 'Paused'} "${tpl.name}".`);
      }
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update template state.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canManage || !deleteTarget) return;
    setSaving(true);
    try {
      const { data: deleted, error } = await supabase
        .from('notification_templates')
        .delete()
        .eq('id', deleteTarget.id)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error('Template could not be deleted. Verify your permissions.');
      }
      await logAudit(actor, {
        action: 'notification_template.delete',
        entityType: 'notification_templates',
        entityId: deleteTarget.id,
        summary: `Deleted notification template "${deleteTarget.name}" (${deleteTarget.slug})`,
      });
      notify('success', `Deleted template "${deleteTarget.name}".`);
      if (form.id === deleteTarget.id) {
        setForm(EMPTY_FORM);
      }
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete template.');
    } finally {
      setSaving(false);
    }
  };

  const openTestSendModal = () => {
    setTestRecipient(form.channel === 'email' ? actor.email || '' : actor.phone || '');
    setTestFeedback(null);
    setTestModalOpen(true);
  };

  const handleSendTest = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to send test notifications.');
      return;
    }
    if (!testRecipient.trim()) {
      setTestFeedback({
        tone: 'error',
        text: form.channel === 'email' ? 'Enter a staff email address.' : 'Enter a recipient phone number.',
      });
      return;
    }

    setSendingTest(true);
    setTestFeedback(null);
    const res = await callAdminApi<
      Record<string, unknown> & {
        ok?: boolean;
        not_configured?: boolean;
        error?: string;
        delivery?: { providerKey?: string; status?: string; messageId?: string };
      }
    >('/api/notifications', {
      action: 'test_template',
      template_id: form.id || undefined,
      channel: form.channel,
      recipient: testRecipient.trim(),
      subject: form.channel === 'email' ? form.subject : null,
      preheader: form.channel === 'email' ? form.preheader : null,
      body_html: form.channel === 'email' ? form.body_html : null,
      body_text: form.body_text,
    });
    setSendingTest(false);

    if (res.ok) {
      const provider = res.data?.delivery?.providerKey || form.channel;
      const msg = `Test ${form.channel.toUpperCase()} dispatched to ${testRecipient.trim()} via ${provider}.`;
      setTestFeedback({ tone: 'success', text: msg });
      notify('success', msg);
    } else {
      const errText =
        res.error || 'Test dispatch was blocked or failed. Check provider configuration and anti-abuse controls.';
      setTestFeedback({ tone: 'error', text: errText });
      notify('error', errText);
    }
  };

  const startNewTemplate = (channel: NotificationTemplateChannel) => {
    if (channel === 'sms') {
      setForm({
        slug: '',
        name: '',
        channel: 'sms',
        trigger_key: 'event_pass_pin',
        subject: '',
        preheader: '',
        body_html: '',
        body_text:
          'TSL Sustainability: Hi {{participant_name}}, your pass for {{event_title}} is ready. Ref: {{registration_code}} | PIN: {{checkin_pin}}. Reply STOP or visit {{unsubscribe_url}} to opt out.',
        is_active: true,
        is_default: false,
      });
      setActiveField('body_text');
    } else {
      setForm({ ...EMPTY_FORM });
      setActiveField('body_html');
    }
    setServerPreview(null);
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Email & SMS Templates' },
        ]}
        eyebrow="Communications Studio"
        title="Custom Email & SMS Notification Templates"
        description="Author, preview, and test reusable transactional Email and GSM-7 SMS templates with dynamic merge tags, per-trigger defaults, and anti-abuse kill-switch enforcement."
        badge={!canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined}
        actions={
          canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => startNewTemplate('sms')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <MessageSquare className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New SMS Template
              </button>
              <button
                type="button"
                onClick={() => startNewTemplate('email')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New Email Template
              </button>
            </div>
          ) : undefined
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Notification templates summary metrics">
        <AdminKpiCard
          label="Total Templates"
          value={formatNumber(templates.length)}
          hint={`${formatNumber(kpis.activeCount)} active`}
          icon={<FileCode className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Email Templates"
          value={formatNumber(kpis.emailCount)}
          hint="HTML + plain-text layouts"
          icon={<Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="SMS Templates"
          value={formatNumber(kpis.smsCount)}
          hint="GSM-7 / UCS-2 metered"
          icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Active Trigger Defaults"
          value={formatNumber(kpis.defaultCount)}
          hint="Live auto-dispatch bindings"
          icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Filterable Template Selector Strip */}
      <AdminSectionCard
        title={`Template Library (${formatNumber(filteredTemplates.length)})`}
        description="Filter by channel, status, or trigger event, sort the library, select a template to edit, toggle active/default status, or duplicate a baseline layout."
        padding="none"
      >
        {/* Search, Filter & Sort Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor={`${fid}-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Search
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id={`${fid}-search`}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, slug, trigger, subject…"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${fid}-ch-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Channel
            </label>
            <select
              id={`${fid}-ch-filter`}
              value={channelFilter}
              onChange={(e) => {
                setChannelFilter(e.target.value as 'all' | NotificationTemplateChannel);
                setPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="all">All Channels ({templates.length})</option>
              <option value="email">Email Only ({kpis.emailCount})</option>
              <option value="sms">SMS Only ({kpis.smsCount})</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${fid}-active-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Status
            </label>
            <select
              id={`${fid}-active-filter`}
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value as TemplateActiveFilter);
                setPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active ({kpis.activeCount})</option>
              <option value="inactive">Inactive / Paused ({templates.length - kpis.activeCount})</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${fid}-tr-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Trigger Key
            </label>
            <select
              id={`${fid}-tr-filter`}
              value={triggerFilter}
              onChange={(e) => {
                setTriggerFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="all">All Trigger Keys</option>
              {distinctTriggers.map((tr) => (
                <option key={tr.value} value={tr.value}>
                  {tr.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${fid}-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Sort By
            </label>
            <select
              id={`${fid}-sort`}
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as TemplateSortOption);
                setPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="updated_desc">Recently Updated</option>
              <option value="updated_asc">Oldest Updated</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              <option value="channel_asc">Channel (Email → SMS)</option>
              <option value="trigger_asc">Trigger Key (A–Z)</option>
            </select>
          </div>

          {(searchQuery ||
            channelFilter !== 'all' ||
            activeFilter !== 'all' ||
            triggerFilter !== 'all' ||
            sortBy !== 'updated_desc') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setChannelFilter('all');
                setActiveFilter('all');
                setTriggerFilter('all');
                setSortBy('updated_desc');
                setPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Reset
            </button>
          )}
        </div>

        <div className="p-4">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-24 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
              ))}
            </div>
          ) : filteredTemplates.length === 0 ? (
            <AdminEmptyState
              icon={<Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              title="No templates match your filter"
              description="Adjust the channel, status, or trigger filter, or create a new Email or SMS template."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {paginatedTemplates.items.map((tpl) => {
                const selected = form.id === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${
                      selected
                        ? 'border-[#0C6460] bg-[#EFFDFC]/60'
                        : 'border-slate-200 bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadTemplateIntoForm(tpl)}
                      className="text-left space-y-1.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AdminStatusPill
                          label={tpl.channel === 'email' ? 'Email' : 'SMS'}
                          tone={tpl.channel === 'email' ? 'teal' : 'sky'}
                        />
                        {tpl.is_default && <AdminStatusPill label="Default" tone="forest" />}
                        <AdminStatusPill
                          label={tpl.is_active ? 'Active' : 'Paused'}
                          tone={tpl.is_active ? 'emerald' : 'slate'}
                          dot={tpl.is_active}
                        />
                      </div>
                      <p className="text-sm font-semibold text-slate-900 line-clamp-1">{tpl.name}</p>
                      <p className="text-[11px] font-mono text-slate-600 truncate" translate="no">
                        {tpl.trigger_key} · {tpl.slug}
                      </p>
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        Updated {formatDate(tpl.updated_at)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => loadTemplateIntoForm(tpl)}
                          aria-label={`Edit ${tpl.name}`}
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        {canManage && (
                          <>
                            {!tpl.is_default && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleQuickToggle(tpl, 'is_default')}
                                aria-label={`Set ${tpl.name} as default`}
                                title="Set as default for trigger"
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#92400E] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                <Star className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDuplicate(tpl)}
                              aria-label={`Duplicate ${tpl.name}`}
                              title="Duplicate template"
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <CopyPlus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setDeleteTarget(tpl)}
                              aria-label={`Delete ${tpl.name}`}
                              title="Delete template"
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <AdminPaginationBar
          totalItems={filteredTemplates.length}
          page={paginatedTemplates.page}
          pageSize={paginatedTemplates.pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 25, 50, 100]}
          itemLabel="templates"
          ariaLabel="Notification templates pagination"
          className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
        />
      </AdminSectionCard>

      {/* Side-by-Side Editor & Live Preview Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Template Editor */}
        <AdminSectionCard
          className="xl:col-span-6"
          title={form.id ? `Editing: ${form.name || 'Template'}` : 'Create Notification Template'}
          description="Insert dynamic merge tags into Subject, HTML, or Plain Text. Changes preview live alongside."
          actions={
            canManage ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDuplicate()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <CopyPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={openTestSendModal}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/35 rounded-lg hover:bg-emerald-100/70"
                >
                  <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Test Send
                </button>
              </div>
            ) : undefined
          }
        >
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <fieldset disabled={!canManage || saving} className="space-y-4 disabled:opacity-75">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${fid}-name`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Template Name
                  </label>
                  <input
                    id={`${fid}-name`}
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: prev.id ? prev.slug : slugify(nextName),
                      }));
                    }}
                    placeholder="Event Registration Confirmation"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div>
                  <label htmlFor={`${fid}-slug`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Unique Slug
                  </label>
                  <input
                    id={`${fid}-slug`}
                    type="text"
                    required
                    spellCheck={false}
                    value={form.slug}
                    onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                    placeholder="event-registration-confirmed"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label htmlFor={`${fid}-channel`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Channel
                  </label>
                  <select
                    id={`${fid}-channel`}
                    value={form.channel}
                    onChange={(e) => {
                      const nextCh = e.target.value as NotificationTemplateChannel;
                      setForm((prev) => ({ ...prev, channel: nextCh }));
                      setActiveField(nextCh === 'sms' ? 'body_text' : 'body_html');
                      setServerPreview(null);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <option value="email">Email (HTML + Plain Text)</option>
                    <option value="sms">SMS (GSM-7 / Unicode)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor={`${fid}-trigger`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Trigger Key
                  </label>
                  <select
                    id={`${fid}-trigger`}
                    value={form.trigger_key}
                    onChange={(e) => setForm((prev) => ({ ...prev, trigger_key: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {distinctTriggers.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} ({opt.value})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Clickable Merge Tag Insertion Bar */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Tag className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Clickable Merge Tags (inserts into{' '}
                    <strong className="text-[#0C6460]">
                      {form.channel === 'sms'
                        ? 'SMS Body'
                        : activeField === 'subject'
                          ? 'Subject'
                          : activeField === 'body_html'
                            ? 'HTML Body'
                            : 'Plain Text Body'}
                    </strong>
                    )
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MERGE_TAGS.map((tag) => (
                    <button
                      key={tag.key}
                      type="button"
                      onClick={() => insertMergeTag(tag.key)}
                      title={`Insert {{${tag.key}}} — sample: ${tag.sample}`}
                      className="min-h-[44px] px-2.5 py-1 text-[11px] font-mono font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      translate="no"
                    >
                      {`{{${tag.key}}}`}
                    </button>
                  ))}
                </div>
              </div>

              {form.channel === 'email' && (
                <>
                  <div>
                    <label htmlFor={`${fid}-subj`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Subject Line
                    </label>
                    <input
                      ref={subjectRef}
                      id={`${fid}-subj`}
                      type="text"
                      value={form.subject}
                      onFocus={() => setActiveField('subject')}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, subject: e.target.value }));
                        setServerPreview(null);
                      }}
                      placeholder="Registration Confirmed: {{event_title}}"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>

                  <div>
                    <label htmlFor={`${fid}-pre`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Inbox Preheader (Optional)
                    </label>
                    <input
                      id={`${fid}-pre`}
                      type="text"
                      value={form.preheader}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, preheader: e.target.value }));
                        setServerPreview(null);
                      }}
                      placeholder="Short preview snippet shown in Gmail and Outlook…"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>

                  <div>
                    <label htmlFor={`${fid}-html`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Email HTML Markup
                    </label>
                    <textarea
                      ref={htmlRef}
                      id={`${fid}-html`}
                      rows={9}
                      spellCheck={false}
                      value={form.body_html}
                      onFocus={() => setActiveField('body_html')}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, body_html: e.target.value }));
                        setServerPreview(null);
                      }}
                      className="w-full px-3 py-2.5 text-xs font-mono border border-slate-300 rounded-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>
                </>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor={`${fid}-text`} className="block text-xs font-semibold text-slate-700">
                    {form.channel === 'sms' ? 'SMS Message Body (Plain Text)' : 'Plain-Text Fallback Body'}
                  </label>
                  {form.channel === 'sms' && effectivePreview.sms_metrics && (
                    <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                      {effectivePreview.sms_metrics.encoding} · {effectivePreview.sms_metrics.characters} chars ·{' '}
                      {effectivePreview.sms_metrics.segments} seg
                    </span>
                  )}
                </div>
                <textarea
                  ref={textRef}
                  id={`${fid}-text`}
                  rows={form.channel === 'sms' ? 5 : 4}
                  required
                  value={form.body_text}
                  onFocus={() => setActiveField('body_text')}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, body_text: e.target.value }));
                    setServerPreview(null);
                  }}
                  className="w-full px-3 py-2.5 text-xs font-mono border border-slate-300 rounded-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
                {form.channel === 'sms' && (
                  <p className="text-[11px] text-slate-600 mt-1">
                    Keep GSM-7 encoding (avoid smart quotes or emojis) to maximize 160-character single-segment delivery and include an opt-out footer with{' '}
                    <code className="font-mono">{'{{unsubscribe_url}}'}</code>.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Template Active
                </label>
                <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_default}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_default: e.target.checked }))}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Default Template for Trigger &amp; Channel
                </label>
              </div>
            </fieldset>

            {canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                {form.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      const match = templates.find((t) => t.id === form.id);
                      if (match) setDeleteTarget(match);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  {saving ? 'Saving…' : form.id ? 'Save Template' : 'Create Template'}
                </button>
              </div>
            )}
          </form>
        </AdminSectionCard>

        {/* Right: Side-by-Side Live Preview Panel */}
        <AdminSectionCard
          className="xl:col-span-6 xl:sticky xl:top-20"
          title={
            form.channel === 'email'
              ? 'Live Rendered Email Preview'
              : 'Live SMS Preview & Segment Meter'
          }
          description={
            serverPreview
              ? 'Rendered by /api/notifications (preview_template) with HTML escaping active.'
              : 'Live preview using sample TSL delegate data. Verify with the server API anytime.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {form.channel === 'email' && (
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('rendered')}
                    className={`inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      previewMode === 'rendered'
                        ? 'bg-[#0C6460] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('plain')}
                    className={`inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      previewMode === 'plain'
                        ? 'bg-[#0C6460] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Code2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Plain Text
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={previewLoading}
                onClick={() => void handleServerPreview()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${previewLoading ? 'motion-safe:animate-spin' : ''}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {previewLoading ? 'Rendering…' : 'Test via API'}
              </button>
            </div>
          }
        >
          {form.channel === 'email' ? (
            <div className="space-y-4">
              {/* Envelope Header */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1 text-xs">
                <p className="text-slate-600">
                  <strong className="text-slate-900">Subject:</strong>{' '}
                  {effectivePreview.subject || '(No subject set)'}
                </p>
                {effectivePreview.preheader && (
                  <p className="text-slate-600">
                    <strong className="text-slate-900">Preheader:</strong>{' '}
                    {effectivePreview.preheader}
                  </p>
                )}
              </div>

              {previewMode === 'rendered' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-100 p-3 overflow-hidden">
                  <iframe
                    title="Rendered email template preview"
                    sandbox=""
                    srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#f8fafc;}</style></head><body>${effectivePreview.body_html}</body></html>`}
                    className="w-full h-[520px] rounded-lg bg-white border border-slate-200"
                  />
                </div>
              ) : (
                <pre className="p-4 rounded-xl border border-slate-200 bg-slate-950 text-slate-100 text-xs font-mono whitespace-pre-wrap leading-relaxed overflow-x-auto max-h-[520px]">
                  {effectivePreview.body_text}
                </pre>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* GSM-7 / UCS-2 Segment Counter Bar */}
              {effectivePreview.sms_metrics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Encoding</p>
                    <p
                      className={`text-sm font-bold mt-0.5 ${
                        effectivePreview.sms_metrics.encoding === 'GSM-7'
                          ? 'text-emerald-800'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {effectivePreview.sms_metrics.encoding}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Characters</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatNumber(effectivePreview.sms_metrics.characters)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">SMS Segments</p>
                    <p
                      className={`text-sm font-bold mt-0.5 ${
                        effectivePreview.sms_metrics.segments <= 1
                          ? 'text-[#0C6460]'
                          : effectivePreview.sms_metrics.segments <= 2
                            ? 'text-[#B45309]'
                            : 'text-red-700'
                      }`}
                    >
                      {effectivePreview.sms_metrics.segments}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Remaining</p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {effectivePreview.sms_metrics.remaining_in_segment} /{' '}
                      {effectivePreview.sms_metrics.per_segment_limit}
                    </p>
                  </div>
                </div>
              )}

              {/* Feature-Phone / Smartphone SMS Handset Preview */}
              <div className="rounded-2xl border border-slate-300 bg-slate-900 p-5 text-white max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-2">
                  <span className="font-semibold text-emerald-300">TSL Sustain</span>
                  <span>SMS Preview</span>
                </div>
                <div className="rounded-xl rounded-tl-sm bg-slate-800 border border-slate-700 p-3.5 text-sm leading-relaxed text-slate-100 whitespace-pre-wrap break-words">
                  {effectivePreview.body_text || '(Empty SMS body)'}
                </div>
                <p className="text-[11px] text-slate-400 text-right tabular-nums">
                  {effectivePreview.sms_metrics
                    ? `${effectivePreview.sms_metrics.encoding} · ${effectivePreview.sms_metrics.segments} segment(s)`
                    : ''}
                </p>
              </div>
            </div>
          )}

          {/* Active Merge Tokens Detected */}
          <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Detected merge tags:</span>
            {asStringArray(
              extractUsedMergeVariables([form.subject, form.preheader, form.body_html, form.body_text]) as unknown as Json
            ).map((v) => (
              <span
                key={v}
                className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700"
                translate="no"
              >
                {`{{${v}}}`}
              </span>
            ))}
          </div>
        </AdminSectionCard>
      </div>

      {/* TEST SEND MODAL */}
      <AdminDialog
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title={`Send Test ${form.channel === 'email' ? 'Email' : 'SMS'} Template`}
        description="Dispatches the current template with sample merge values via /api/notifications (strictly enforced by outbound anti-abuse & daily cap controls)."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTestModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              form="test-template-form"
              disabled={sendingTest}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {sendingTest ? 'Dispatching…' : `Send Test ${form.channel === 'email' ? 'Email' : 'SMS'}`}
            </button>
          </>
        }
      >
        <form id="test-template-form" onSubmit={(e) => void handleSendTest(e)} className="space-y-4">
          <div>
            <label htmlFor={`${fid}-test-rcpt`} className="block text-xs font-semibold text-slate-700 mb-1">
              {form.channel === 'email' ? 'Staff Recipient Email' : 'Staff Recipient Phone (+233…)'}
            </label>
            <input
              id={`${fid}-test-rcpt`}
              type={form.channel === 'email' ? 'email' : 'tel'}
              required
              autoComplete="off"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder={
                form.channel === 'email' ? 'staff@tslsustainability.com' : '+233 535 065 476'
              }
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
            <p>
              <strong>Template:</strong> {form.name || 'Unsaved Draft'}
            </p>
            <p>
              <strong>Trigger:</strong> <span className="font-mono">{form.trigger_key}</span>
            </p>
            {form.channel === 'email' && (
              <p className="truncate">
                <strong>Subject:</strong> [TEST] {effectivePreview.subject || 'TSL Preview'}
              </p>
            )}
          </div>

          {testFeedback && (
            <div
              role="alert"
              className={`p-3 rounded-lg border text-xs font-medium ${
                testFeedback.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {testFeedback.text}
            </div>
          )}
        </form>
      </AdminDialog>

      {/* DELETE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={saving}
        title="Delete Notification Template"
        message={`Permanently delete ${deleteTarget?.channel.toUpperCase()} template "${deleteTarget?.name}"? System notifications for "${deleteTarget?.trigger_key}" will fall back to built-in layouts if no other default template is active.`}
        confirmLabel="Delete Template"
      />
    </div>
  );
}

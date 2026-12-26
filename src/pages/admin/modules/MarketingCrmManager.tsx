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
import {
  CheckCircle2,
  Edit3,
  Mail,
  MailCheck,
  MailX,
  MessageSquare,
  MessageSquareOff,
  Newspaper,
  Plus,
  Save,
  Send,
  Settings,
  Tag,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { TableRow } from '../../../lib/database.types';
import {
  useAdmin,
  useAdminRealtimeSync,
  useAdminSearchParams,
} from '../../../components/admin/AdminContext';
import {
  AdminDataTable,
  type BulkAction,
  type TableColumn,
} from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  fetchAdminNotificationProviders,
  formatDate,
  formatNumber,
  logAudit,
  parseCsvText,
  type AdminNotificationProviderViewRow,
} from '../../../components/admin/adminUtils';

type ContactRow = TableRow<'contacts'>;
type CampaignRow = TableRow<'marketing_campaigns'>;
type DeliveryRow = TableRow<'campaign_deliveries'>;
type EventSummary = Pick<TableRow<'events'>, 'id' | 'title'>;
type RegEmailSummary = Pick<TableRow<'event_registrations'>, 'event_id' | 'primary_contact_email'>;

type CrmTab = 'contacts' | 'campaigns';

const MERGE_CHIPS = ['{{full_name}}', '{{organization}}', '{{event_title}}'] as const;
const TAB_KEYS: readonly CrmTab[] = ['contacts', 'campaigns'] as const;

function formatSourceLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseCsvOptInFlag(raw: string | undefined): boolean | null {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (!normalized) return null;
  if (['false', '0', 'no', 'n', 'off'].includes(normalized)) return false;
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) return true;
  return null;
}

export function MarketingCrmManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManageMarketing = hasPermission('marketing.manage');
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const activeTab: CrmTab = searchParams.get('tab') === 'campaigns' ? 'campaigns' : 'contacts';
  const fid = useId();
  const tabRefs = useRef<Partial<Record<CrmTab, HTMLButtonElement | null>>>({});

  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [regEmails, setRegEmails] = useState<RegEmailSummary[]>([]);
  const [providers, setProviders] = useState<AdminNotificationProviderViewRow[]>([]);

  // Contact Editor Modal
  const [contactOpen, setContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({
    id: '',
    full_name: '',
    email: '',
    phone: '',
    organization: '',
    job_title: '',
    source: 'manual_import' as ContactRow['source'],
    tags: '',
    email_opt_in: true,
    sms_opt_in: true,
  });

  // Bulk Add Tag Modal
  const [bulkTagState, setBulkTagState] = useState<{
    rows: ContactRow[];
    clearSelection: () => void;
  } | null>(null);
  const [bulkTagInput, setBulkTagInput] = useState('');

  // CSV Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  // Campaign Composer Modal
  const [campOpen, setCampOpen] = useState(false);
  const [campForm, setCampForm] = useState({
    id: '',
    title: '',
    channel: 'email' as CampaignRow['channel'],
    subject: '',
    body_template:
      'Hello {{full_name}},\n\nWe invite {{organization}} to join TSL Sustainability Academy for our upcoming executive cohort.\n\nBest regards,\nTSL Sustainability',
    target_event_id: '',
    target_tags: '',
    target_source: '',
  });
  const [prefilledSegmentNote, setPrefilledSegmentNote] = useState<string | null>(null);
  const [pendingSelectedSegment, setPendingSelectedSegment] = useState<{
    segmentTag: string;
    contacts: ContactRow[];
    clearSelection: () => void;
  } | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [launchTarget, setLaunchTarget] = useState<CampaignRow | null>(null);
  const [launching, setLaunching] = useState(false);

  // Single & Bulk Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<{
    table: 'contacts' | 'marketing_campaigns';
    ids: string[];
    label: string;
    clearSelection?: () => void;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) setLoading(true);
      try {
        const [conRes, campRes, delRes, evRes, regRes, provRes] = await Promise.all([
          supabase.from('contacts').select('*').order('created_at', { ascending: false }),
          supabase.from('marketing_campaigns').select('*').order('created_at', { ascending: false }),
          supabase
            .from('campaign_deliveries')
            .select('*')
            .order('sent_at', { ascending: false })
            .limit(200),
          supabase.from('events').select('id, title').order('start_date', { ascending: false }),
          supabase.from('event_registrations').select('event_id, primary_contact_email'),
          fetchAdminNotificationProviders(),
        ]);

        const firstErr =
          conRes.error?.message ||
          campRes.error?.message ||
          delRes.error?.message ||
          evRes.error?.message ||
          regRes.error?.message ||
          provRes.error;
        if (firstErr && !silent) {
          notify('error', firstErr);
        }

        if (!conRes.error) setContacts(conRes.data ?? []);
        if (!campRes.error) setCampaigns(campRes.data ?? []);
        if (!delRes.error) setDeliveries(delRes.data ?? []);
        if (!evRes.error) setEvents(evRes.data ?? []);
        if (!regRes.error) setRegEmails(regRes.data ?? []);
        if (!provRes.error) setProviders(provRes.data ?? []);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useAdminRealtimeSync(
    'admin-marketing-crm-live',
    ['contacts', 'marketing_campaigns', 'campaign_deliveries', 'event_registrations'],
    () => loadAll({ silent: true }),
    { debounceMs: 400 }
  );

  const setTab = (tab: CrmTab) => {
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

  const defaultEmailProvider = useMemo(
    () =>
      providers.find((p) => p.channel === 'email' && p.is_active && p.is_default) ??
      providers.find((p) => p.channel === 'email' && p.is_active) ??
      null,
    [providers]
  );

  const defaultSmsProvider = useMemo(
    () =>
      providers.find((p) => p.channel === 'sms' && p.is_active && p.is_default) ??
      providers.find((p) => p.channel === 'sms' && p.is_active) ??
      null,
    [providers]
  );

  const allTags = useMemo(() => {
    const s = new Set<string>();
    contacts.forEach((c) => (c.tags ?? []).forEach((t) => s.add(t)));
    return Array.from(s).sort();
  }, [contacts]);

  // Live KPI metrics derived from DB rows
  const kpis = useMemo(() => {
    const emailOptIn = contacts.filter((c) => c.email_opt_in && Boolean(c.email)).length;
    const smsOptIn = contacts.filter((c) => c.sms_opt_in && Boolean(c.phone)).length;
    const sentCampaigns = campaigns.filter((c) => c.status === 'sent').length;
    const delivered = campaigns.reduce((acc, c) => acc + Number(c.delivered_count ?? 0), 0);
    const failed = campaigns.reduce((acc, c) => acc + Number(c.failed_count ?? 0), 0);
    return { emailOptIn, smsOptIn, sentCampaigns, delivered, failed };
  }, [contacts, campaigns]);

  // --- Contact CRUD & Bulk Operations ---
  const handleSaveContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to manage CRM contacts.');
      return;
    }
    if (!contactForm.full_name.trim()) {
      notify('error', 'Contact full name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: contactForm.full_name.trim(),
        email: contactForm.email.trim().toLowerCase() || null,
        phone: contactForm.phone.trim() || null,
        organization: contactForm.organization.trim() || null,
        job_title: contactForm.job_title.trim() || null,
        source: contactForm.source,
        tags: contactForm.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        email_opt_in: contactForm.email_opt_in,
        sms_opt_in: contactForm.sms_opt_in,
      };
      if (contactForm.id) {
        const { error } = await supabase
          .from('contacts')
          .update(payload)
          .eq('id', contactForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'contact.update',
          entityType: 'contacts',
          entityId: contactForm.id,
          summary: `Updated CRM contact ${payload.full_name}`,
        });
      } else {
        const { data, error } = await supabase
          .from('contacts')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'contact.create',
          entityType: 'contacts',
          entityId: data.id,
          summary: `Added CRM contact ${payload.full_name}`,
        });
      }
      notify('success', `Saved contact "${payload.full_name}".`);
      setContactOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const toggleContactOptIn = async (row: ContactRow, field: 'email_opt_in' | 'sms_opt_in') => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to modify contact consent.');
      return;
    }
    const nextValue = field === 'email_opt_in' ? !row.email_opt_in : !row.sms_opt_in;
    const patch =
      field === 'email_opt_in' ? { email_opt_in: nextValue } : { sms_opt_in: nextValue };
    const { error } = await supabase.from('contacts').update(patch).eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `contact.${field}_toggle`,
      entityType: 'contacts',
      entityId: row.id,
      summary: `Set ${field === 'email_opt_in' ? 'Email' : 'SMS'} consent to ${
        nextValue ? 'opt-in' : 'opt-out'
      } for ${row.full_name}`,
    });
    await loadAll();
  };

  const handleBulkConsentUpdate = async (
    rows: ContactRow[],
    field: 'email_opt_in' | 'sms_opt_in',
    value: boolean,
    clearSelection: () => void
  ) => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to modify contact consent.');
      return;
    }
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return;
    const patch = field === 'email_opt_in' ? { email_opt_in: value } : { sms_opt_in: value };
    const { error } = await supabase.from('contacts').update(patch).in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    const channelLabel = field === 'email_opt_in' ? 'Email' : 'SMS';
    const stateLabel = value ? 'Opt-In' : 'Opt-Out';
    await logAudit(actor, {
      action: `contacts.bulk_${field}_${value ? 'on' : 'off'}`,
      entityType: 'contacts',
      summary: `Set ${channelLabel} ${stateLabel} for ${ids.length} contact(s)`,
      metadata: { count: ids.length, field, value, contact_ids: ids },
    });
    notify('success', `Updated ${ids.length} contact(s) to ${channelLabel} ${stateLabel}.`);
    clearSelection();
    await loadAll();
  };

  const handleConfirmBulkAddTag = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to modify contact tags.');
      return;
    }
    if (!bulkTagState) return;
    const newTags = bulkTagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (newTags.length === 0) {
      notify('error', 'Enter at least one tag name to assign.');
      return;
    }

    setSaving(true);
    try {
      let updated = 0;
      const failures: string[] = [];
      for (const contact of bulkTagState.rows) {
        const merged = Array.from(new Set([...(contact.tags ?? []), ...newTags]));
        const { error } = await supabase
          .from('contacts')
          .update({ tags: merged })
          .eq('id', contact.id);
        if (error) {
          failures.push(`${contact.full_name}: ${error.message}`);
        } else {
          updated += 1;
        }
      }

      if (updated > 0) {
        await logAudit(actor, {
          action: 'contacts.bulk_add_tag',
          entityType: 'contacts',
          summary: `Added tag(s) [${newTags.join(', ')}] to ${updated} contact(s)`,
          metadata: { tags: newTags, count: updated, failed: failures.length },
        });
      }

      if (failures.length > 0 && updated === 0) {
        notify('error', `Failed to apply tags: ${failures[0]}`);
        return;
      }
      if (failures.length > 0) {
        notify(
          'error',
          `Assigned tags to ${updated} contact(s), but ${failures.length} failed (${failures[0]}).`
        );
      } else {
        notify('success', `Assigned tag(s) "${newTags.join(', ')}" to ${updated} contact(s).`);
      }

      bulkTagState.clearSelection();
      setBulkTagState(null);
      setBulkTagInput('');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to add tags.');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkLaunchCampaignForContacts = async (
    rows: ContactRow[],
    clearSelection: () => void
  ) => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to launch marketing campaigns.');
      return;
    }
    if (rows.length === 0) return;

    // Defer writing the segment tag to contacts until the campaign is actually saved/launched
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = Math.random().toString(36).slice(2, 6);
    const segmentTag = `selected-${stamp}-${suffix}`;

    const emailReach = rows.filter((c) => c.email_opt_in && Boolean(c.email)).length;
    const smsReach = rows.filter((c) => c.sms_opt_in && Boolean(c.phone)).length;

    setPendingSelectedSegment({
      segmentTag,
      contacts: rows,
      clearSelection,
    });

    setCampForm({
      id: '',
      title: `Selected Contacts Outreach (${rows.length})`,
      channel: emailReach > 0 && smsReach > 0 ? 'both' : smsReach > 0 ? 'sms' : 'email',
      subject: 'TSL Sustainability Academy Update',
      body_template:
        'Hello {{full_name}},\n\nWe invite {{organization}} to review our upcoming TSL Sustainability Academy sessions.\n\nWarm regards,\nTSL Sustainability',
      target_event_id: '',
      target_tags: segmentTag,
      target_source: '',
    });
    setPrefilledSegmentNote(
      `Targeting ${rows.length} selected contact(s) (${emailReach} Email opt-in, ${smsReach} SMS opt-in). Segment tag "${segmentTag}" will only be applied when you save or launch this campaign.`
    );
    setTab('campaigns');
    setCampOpen(true);
    notify('info', `Campaign composer pre-filled for ${rows.length} selected contact(s).`);
  };

  // --- CSV Import ---
  const parsedCsvPreview = useMemo(() => parseCsvText(csvText), [csvText]);

  const handleImportCsv = async () => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to import CRM contacts.');
      return;
    }
    if (parsedCsvPreview.length === 0) {
      notify('error', 'Paste or upload a valid CSV with at least one data row.');
      return;
    }
    setImporting(true);
    try {
      // Load current contacts so CSV imports never re-subscribe opted-out records or wipe existing tags
      const { data: existingRows, error: existingErr } = await supabase
        .from('contacts')
        .select('id, email, full_name, phone, organization, job_title, tags, email_opt_in, sms_opt_in');
      if (existingErr) throw existingErr;

      const existingByEmail = new Map<
        string,
        Pick<
          ContactRow,
          | 'id'
          | 'email'
          | 'full_name'
          | 'phone'
          | 'organization'
          | 'job_title'
          | 'tags'
          | 'email_opt_in'
          | 'sms_opt_in'
        >
      >();
      (existingRows ?? []).forEach((c) => {
        const key = (c.email ?? '').trim().toLowerCase();
        if (key) existingByEmail.set(key, c);
      });

      let createdCount = 0;
      let updatedCount = 0;
      const rowErrors: string[] = [];

      for (let i = 0; i < parsedCsvPreview.length; i += 1) {
        const row = parsedCsvPreview[i];
        const fullName = (row.full_name || row.name || row.delegate || '').trim();
        const email = (row.email || '').trim().toLowerCase();
        const phone = (row.phone || row.mobile || row.telephone || '').trim();
        if (!fullName && !email && !phone) continue;

        const csvTags = (row.tags || '')
          .split(/[;|,]/)
          .map((t) => t.trim())
          .filter(Boolean);

        const parsedEmailOptIn = parseCsvOptInFlag(row.email_opt_in);
        const parsedSmsOptIn = parseCsvOptInFlag(row.sms_opt_in);
        const existing = email ? existingByEmail.get(email) : undefined;

        if (existing) {
          // Act 843 compliance: never re-opt-in an existing opted-out contact via CSV import,
          // and always preserve existing tags while merging any new CSV tags.
          const mergedTags = Array.from(new Set([...(existing.tags ?? []), ...csvTags]));
          const nextEmailOptIn =
            existing.email_opt_in === false
              ? false
              : parsedEmailOptIn === false
                ? false
                : existing.email_opt_in;
          const nextSmsOptIn =
            existing.sms_opt_in === false
              ? false
              : parsedSmsOptIn === false
                ? false
                : existing.sms_opt_in;

          const updatePayload = {
            full_name: fullName || existing.full_name,
            phone: phone || existing.phone,
            organization: (row.organization || row.company || '').trim() || existing.organization,
            job_title: (row.job_title || row.role || '').trim() || existing.job_title,
            tags: mergedTags.length > 0 ? mergedTags : ['imported'],
            email_opt_in: nextEmailOptIn,
            sms_opt_in: nextSmsOptIn,
          };

          const { error } = await supabase
            .from('contacts')
            .update(updatePayload)
            .eq('id', existing.id);
          if (error) {
            rowErrors.push(`Row ${i + 2} (${email}): ${error.message}`);
          } else {
            updatedCount += 1;
            existingByEmail.set(email, { ...existing, ...updatePayload });
          }
        } else {
          const insertPayload = {
            full_name: fullName || email.split('@')[0] || 'Imported Contact',
            email: email || null,
            phone: phone || null,
            organization: (row.organization || row.company || '').trim() || null,
            job_title: (row.job_title || row.role || '').trim() || null,
            source: 'manual_import' as const,
            tags: csvTags.length > 0 ? csvTags : ['imported'],
            email_opt_in: parsedEmailOptIn ?? true,
            sms_opt_in: parsedSmsOptIn ?? true,
          };

          const { data: inserted, error } = await supabase
            .from('contacts')
            .insert(insertPayload)
            .select(
              'id, email, full_name, phone, organization, job_title, tags, email_opt_in, sms_opt_in'
            )
            .single();
          if (error) {
            rowErrors.push(`Row ${i + 2} (${email || fullName || phone}): ${error.message}`);
          } else {
            createdCount += 1;
            if (email && inserted) {
              existingByEmail.set(email, inserted);
            }
          }
        }
      }

      const totalProcessed = createdCount + updatedCount;
      if (totalProcessed > 0) {
        await logAudit(actor, {
          action: 'contacts.csv_import',
          entityType: 'contacts',
          summary: `Imported ${createdCount} new and updated ${updatedCount} existing CRM contact(s) via CSV`,
          metadata: { created: createdCount, updated: updatedCount, failed: rowErrors.length },
        });
      }

      if (rowErrors.length > 0 && totalProcessed === 0) {
        notify('error', `CSV import failed (${rowErrors.length} error(s)): ${rowErrors[0]}`);
        return;
      }

      if (rowErrors.length > 0) {
        notify(
          'error',
          `Imported ${createdCount} new and updated ${updatedCount} contact(s), but ${rowErrors.length} row(s) failed: ${rowErrors[0]}`
        );
      } else {
        notify(
          'success',
          `Imported ${createdCount} new and updated ${updatedCount} existing contact(s) into CRM.`
        );
      }

      setCsvText('');
      setImportOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImporting(false);
    }
  };

  // --- Campaign Save, Test & Launch ---
  const saveCampaignRecord = async (): Promise<CampaignRow | null> => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to save or launch campaigns.');
      return null;
    }
    if (!campForm.title.trim() || !campForm.body_template.trim()) {
      notify('error', 'Campaign title and message body are required.');
      return null;
    }
    const targetTagsList = campForm.target_tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    // Apply deferred segment tag to selected contacts ONLY when campaign is actually saved/launched
    if (
      pendingSelectedSegment &&
      targetTagsList.some(
        (t) => t.toLowerCase() === pendingSelectedSegment.segmentTag.toLowerCase()
      )
    ) {
      const segmentTag = pendingSelectedSegment.segmentTag;
      let taggedCount = 0;
      const tagErrors: string[] = [];
      for (const c of pendingSelectedSegment.contacts) {
        const merged = Array.from(new Set([...(c.tags ?? []), segmentTag]));
        const { error } = await supabase.from('contacts').update({ tags: merged }).eq('id', c.id);
        if (error) {
          tagErrors.push(`${c.full_name}: ${error.message}`);
        } else {
          taggedCount += 1;
        }
      }
      if (taggedCount === 0 && tagErrors.length > 0) {
        throw new Error(`Unable to tag selected contacts for campaign: ${tagErrors[0]}`);
      }
      if (tagErrors.length > 0) {
        notify(
          'error',
          `Tagged ${taggedCount} contact(s), but ${tagErrors.length} failed: ${tagErrors[0]}`
        );
      }
      await logAudit(actor, {
        action: 'contacts.bulk_prepare_campaign_segment',
        entityType: 'contacts',
        summary: `Tagged ${taggedCount} selected contact(s) with "${segmentTag}" for targeted campaign`,
        metadata: { segment_tag: segmentTag, count: taggedCount, failed: tagErrors.length },
      });
      pendingSelectedSegment.clearSelection();
      setPendingSelectedSegment(null);
    }

    const payload = {
      title: campForm.title.trim(),
      channel: campForm.channel,
      subject: campForm.subject.trim() || null,
      body_template: campForm.body_template,
      target_event_id: campForm.target_event_id || null,
      target_tags: targetTagsList,
      target_source: campForm.target_source || null,
      created_by: actor.id,
    };

    if (campForm.id) {
      const { data, error } = await supabase
        .from('marketing_campaigns')
        .update(payload)
        .eq('id', campForm.id)
        .select('*')
        .single();
      if (error) throw error;
      await logAudit(actor, {
        action: 'marketing_campaign.update',
        entityType: 'marketing_campaigns',
        entityId: campForm.id,
        summary: `Updated marketing campaign "${payload.title}"`,
      });
      return data;
    }

    const { data, error } = await supabase
      .from('marketing_campaigns')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    setCampForm((p) => ({ ...p, id: data.id }));
    await logAudit(actor, {
      action: 'marketing_campaign.create',
      entityType: 'marketing_campaigns',
      entityId: data.id,
      summary: `Drafted ${payload.channel} campaign "${payload.title}"`,
    });
    return data;
  };

  const handleSaveCampaign = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await saveCampaignRecord();
      if (!saved) return;
      notify('success', `Saved campaign "${saved.title}".`);
      setCampOpen(false);
      setPrefilledSegmentNote(null);
      setPendingSelectedSegment(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndPrepareLaunch = async () => {
    setSaving(true);
    try {
      const saved = await saveCampaignRecord();
      if (!saved) return;
      setCampOpen(false);
      setPrefilledSegmentNote(null);
      setPendingSelectedSegment(null);
      await loadAll();
      setLaunchTarget(saved);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestMessage = async () => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to dispatch test messages.');
      return;
    }
    const recipient = testRecipient.trim();
    if (!recipient) {
      notify('error', 'Enter a test email address or phone number first.');
      return;
    }
    setSendingTest(true);
    const channel: 'email' | 'sms' = recipient.includes('@') ? 'email' : 'sms';
    const providerKey =
      channel === 'email'
        ? defaultEmailProvider?.provider_key || 'brevo'
        : defaultSmsProvider?.provider_key || 'arkesel';
    const res = await callAdminApi<{ message?: string }>('/api/notifications', {
      action: 'test_provider',
      provider_key: providerKey,
      test_recipient: recipient,
    });
    setSendingTest(false);
    if (res.ok) {
      await logAudit(actor, {
        action: 'marketing_campaign.send_test',
        entityType: 'marketing_campaigns',
        summary: `Sent test ${channel.toUpperCase()} message to ${recipient} via ${providerKey}`,
      });
      notify('success', res.data?.message || `Test ${channel.toUpperCase()} sent to ${recipient}.`);
    } else {
      notify('error', res.error || `Test ${channel.toUpperCase()} dispatch failed.`);
    }
  };

  const handleLaunchCampaign = async () => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to launch campaigns.');
      return;
    }
    if (!launchTarget) return;
    setLaunching(true);
    const res = await callAdminApi<{
      delivered_count?: number;
      failed_count?: number;
      recipient_count?: number;
    }>('/api/notifications', {
      action: 'send_campaign',
      campaign_id: launchTarget.id,
    });
    setLaunching(false);
    if (res.ok) {
      await logAudit(actor, {
        action: 'marketing_campaign.launch',
        entityType: 'marketing_campaigns',
        entityId: launchTarget.id,
        summary: `Launched campaign "${launchTarget.title}" (${res.data?.delivered_count ?? 0} sent, ${res.data?.failed_count ?? 0} failed)`,
      });
      notify(
        'success',
        `Campaign "${launchTarget.title}" dispatched: ${res.data?.delivered_count ?? 0} sent, ${res.data?.failed_count ?? 0} failed.`
      );
      setLaunchTarget(null);
      await loadAll();
    } else {
      notify('error', res.error || 'Campaign launch failed.');
      setLaunchTarget(null);
      await loadAll();
    }
  };

  const handleConfirmDelete = async () => {
    if (!canManageMarketing) {
      notify('error', 'You do not have permission to delete CRM records.');
      return;
    }
    if (!deleteTarget || deleteTarget.ids.length === 0) return;
    setSaving(true);
    try {
      const { data: deleted, error } = await supabase
        .from(deleteTarget.table)
        .delete()
        .in('id', deleteTarget.ids)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'No records were deleted. Your role may lack delete permission or the record was already removed.'
        );
      }
      const deletedIds = deleted.map((d) => d.id);
      const isBulk = deletedIds.length > 1;
      await logAudit(actor, {
        action: isBulk ? `${deleteTarget.table}.bulk_delete` : `${deleteTarget.table}.delete`,
        entityType: deleteTarget.table,
        entityId: isBulk ? null : deletedIds[0],
        summary: isBulk
          ? `Deleted ${deletedIds.length} record(s) from ${deleteTarget.table}`
          : `Deleted ${deleteTarget.label}`,
        metadata: { count: deletedIds.length, ids: deletedIds },
      });
      notify(
        'success',
        isBulk
          ? `Deleted ${deletedIds.length} record(s).`
          : `Deleted "${deleteTarget.label}".`
      );
      deleteTarget.clearSelection?.();
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  // Exact live audience count preview inside composer (mirrors api/notifications.ts filters)
  const composerAudienceEstimate = useMemo(() => {
    const tags = campForm.target_tags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const pendingContactIds = pendingSelectedSegment
      ? new Set(pendingSelectedSegment.contacts.map((c) => c.id))
      : null;
    const pendingTagLower = pendingSelectedSegment?.segmentTag.toLowerCase() ?? null;

    const eventEmailSet = campForm.target_event_id
      ? new Set(
          regEmails
            .filter((r) => r.event_id === campForm.target_event_id)
            .map((r) => r.primary_contact_email.toLowerCase())
        )
      : null;

    const filtered = contacts.filter((c) => {
      if (campForm.target_source && c.source !== campForm.target_source) return false;
      if (tags.length > 0) {
        const contactTags = (c.tags ?? []).map((t) => t.toLowerCase());
        if (pendingContactIds && pendingTagLower && pendingContactIds.has(c.id)) {
          contactTags.push(pendingTagLower);
        }
        if (!contactTags.some((t) => tags.includes(t))) {
          return false;
        }
      }
      if (eventEmailSet) {
        if (!c.email || !eventEmailSet.has(c.email.toLowerCase())) return false;
      }
      return true;
    });

    return {
      totalMatched: filtered.length,
      email: filtered.filter((c) => c.email_opt_in && Boolean(c.email)).length,
      sms: filtered.filter((c) => c.sms_opt_in && Boolean(c.phone)).length,
    };
  }, [
    contacts,
    regEmails,
    campForm.target_source,
    campForm.target_tags,
    campForm.target_event_id,
    pendingSelectedSegment,
  ]);

  // --- Columns & Bulk Actions ---
  const contactColumns: TableColumn<ContactRow>[] = [
    {
      key: 'full_name',
      label: 'Contact',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[195px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={r.full_name}>
            {r.full_name}
          </p>
          <p
            className="text-xs text-slate-600 truncate"
            title={`${r.organization || 'Independent'}${r.job_title ? ` · ${r.job_title}` : ''}`}
          >
            {r.organization || 'Independent'} {r.job_title ? `· ${r.job_title}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'email',
      label: 'Email & Phone',
      sortable: true,
      className: 'px-3',
      exportValue: (r) => `${r.email ?? ''} ${r.phone ?? ''}`.trim(),
      render: (r) => (
        <div className="text-xs max-w-[175px] min-w-0">
          <p className="text-slate-900 truncate" title={r.email || undefined}>
            {r.email || '—'}
          </p>
          <p className="text-slate-600 truncate tabular-nums">{r.phone || '—'}</p>
        </div>
      ),
    },
    {
      key: 'source',
      label: 'Source',
      sortable: true,
      className: 'px-3',
      render: (r) => <AdminStatusPill label={formatSourceLabel(r.source)} tone="slate" />,
    },
    {
      key: 'tags',
      label: 'Tags',
      className: 'px-3',
      exportValue: (r) => (r.tags ?? []).join('; '),
      render: (r) => (
        <div className="flex flex-wrap gap-1 max-w-[140px]">
          {(r.tags ?? []).slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/20 max-w-[125px] truncate"
            >
              {tag}
            </span>
          ))}
          {(r.tags ?? []).length > 2 && (
            <span className="px-1.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
              +{(r.tags ?? []).length - 2}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'opt_ins',
      label: 'Consent',
      className: 'px-3',
      exportValue: (r) =>
        `Email:${r.email_opt_in ? 'Yes' : 'No'} / SMS:${r.sms_opt_in ? 'Yes' : 'No'}`,
      render: (r) =>
        canManageMarketing ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void toggleContactOptIn(r, 'email_opt_in')}
              aria-label={`Toggle email opt-in for ${r.full_name} (currently ${
                r.email_opt_in ? 'opted in' : 'opted out'
              })`}
              className={`min-h-[44px] px-2.5 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                r.email_opt_in
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
            >
              Email
            </button>
            <button
              type="button"
              onClick={() => void toggleContactOptIn(r, 'sms_opt_in')}
              aria-label={`Toggle SMS opt-in for ${r.full_name} (currently ${
                r.sms_opt_in ? 'opted in' : 'opted out'
              })`}
              className={`min-h-[44px] px-2.5 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                r.sms_opt_in
                  ? 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
            >
              SMS
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <AdminStatusPill
              label={r.email_opt_in ? 'Email On' : 'Email Off'}
              tone={r.email_opt_in ? 'emerald' : 'slate'}
            />
            <AdminStatusPill
              label={r.sms_opt_in ? 'SMS On' : 'SMS Off'}
              tone={r.sms_opt_in ? 'sky' : 'slate'}
            />
          </div>
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (r) =>
        canManageMarketing ? (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setContactForm({
                  id: r.id,
                  full_name: r.full_name,
                  email: r.email ?? '',
                  phone: r.phone ?? '',
                  organization: r.organization ?? '',
                  job_title: r.job_title ?? '',
                  source: r.source,
                  tags: (r.tags ?? []).join(', '),
                  email_opt_in: r.email_opt_in,
                  sms_opt_in: r.sms_opt_in,
                });
                setContactOpen(true);
              }}
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({ table: 'contacts', ids: [r.id], label: r.full_name })
              }
              aria-label={`Delete contact ${r.full_name}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">Read-only</span>
        ),
    },
  ];

  const contactBulkActions: BulkAction<ContactRow>[] = [
    {
      label: 'Add Tag',
      variant: 'default',
      icon: <Tag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setBulkTagInput('');
        setBulkTagState({ rows, clearSelection: clear });
      },
    },
    {
      label: 'Opt-In Email',
      variant: 'default',
      icon: <MailCheck className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkConsentUpdate(rows, 'email_opt_in', true, clear),
    },
    {
      label: 'Opt-Out Email',
      variant: 'default',
      icon: <MailX className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkConsentUpdate(rows, 'email_opt_in', false, clear),
    },
    {
      label: 'Opt-In SMS',
      variant: 'default',
      icon: <MessageSquare className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkConsentUpdate(rows, 'sms_opt_in', true, clear),
    },
    {
      label: 'Opt-Out SMS',
      variant: 'default',
      icon: <MessageSquareOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkConsentUpdate(rows, 'sms_opt_in', false, clear),
    },
    {
      label: 'Launch Campaign',
      variant: 'primary',
      icon: <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkLaunchCampaignForContacts(rows, clear),
    },
    {
      label: 'Delete Selected',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setDeleteTarget({
          table: 'contacts',
          ids: rows.map((r) => r.id),
          label: `${rows.length} selected contact(s)`,
          clearSelection: clear,
        });
      },
    },
  ];

  const campaignColumns: TableColumn<CampaignRow>[] = [
    {
      key: 'title',
      label: 'Campaign',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[205px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={r.title}>
            {r.title}
          </p>
          <p className="text-xs text-slate-600 truncate" title={r.subject || r.body_template}>
            {r.subject || r.body_template}
          </p>
        </div>
      ),
    },
    {
      key: 'channel',
      label: 'Channel',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <AdminStatusPill
          label={r.channel === 'both' ? 'Email + SMS' : r.channel.toUpperCase()}
          tone={r.channel === 'both' ? 'teal' : r.channel === 'sms' ? 'sky' : 'slate'}
        />
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <AdminStatusPill
          label={formatSourceLabel(r.status)}
          tone={r.status === 'sent' ? 'emerald' : r.status === 'failed' ? 'rose' : 'amber'}
          dot
        />
      ),
    },
    {
      key: 'delivered_count',
      label: 'Delivery',
      numeric: true,
      align: 'right',
      className: 'px-3',
      render: (r) => (
        <div className="text-xs tabular-nums whitespace-nowrap">
          <p className="font-semibold text-slate-900">
            {formatNumber(r.delivered_count)} sent · {formatNumber(r.failed_count)} fail
          </p>
          <p className="text-slate-600">{formatNumber(r.recipient_count)} targeted</p>
        </div>
      ),
    },
    {
      key: 'sent_at',
      label: 'Sent At',
      sortable: true,
      className: 'px-3',
      render: (r) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatDate(r.sent_at, true)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (r) => {
        if (!canManageMarketing) {
          return <span className="text-xs text-slate-500">Read-only</span>;
        }
        const isDraft = r.status === 'draft';
        return (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setLaunchTarget(r)}
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Launch
            </button>
            <button
              type="button"
              onClick={() => {
                setPrefilledSegmentNote(null);
                setPendingSelectedSegment(null);
                setCampForm({
                  id: r.id,
                  title: r.title,
                  channel: r.channel,
                  subject: r.subject ?? '',
                  body_template: r.body_template,
                  target_event_id: r.target_event_id ?? '',
                  target_tags: (r.target_tags ?? []).join(', '),
                  target_source: r.target_source ?? '',
                });
                setCampOpen(true);
              }}
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              aria-label={isDraft ? `Edit draft campaign ${r.title}` : `Edit campaign ${r.title}`}
            >
              <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{isDraft ? 'Edit Draft' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({ table: 'marketing_campaigns', ids: [r.id], label: r.title })
              }
              aria-label={`Delete campaign ${r.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
  ];

  const campaignBulkActions: BulkAction<CampaignRow>[] = [
    {
      label: 'Delete Campaigns',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setDeleteTarget({
          table: 'marketing_campaigns',
          ids: rows.map((r) => r.id),
          label: `${rows.length} selected campaign(s)`,
          clearSelection: clear,
        });
      },
    },
  ];

  const deliveryColumns: TableColumn<DeliveryRow>[] = [
    {
      key: 'recipient_address',
      label: 'Recipient',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <span className="font-mono text-xs" translate="no">
          {r.recipient_address}
        </span>
      ),
    },
    {
      key: 'channel',
      label: 'Channel',
      sortable: true,
      render: (r) => (
        <AdminStatusPill label={r.channel.toUpperCase()} tone={r.channel === 'email' ? 'teal' : 'sky'} />
      ),
    },
    {
      key: 'provider_key',
      label: 'Provider',
      sortable: true,
      render: (r) => <span className="text-xs font-medium">{r.provider_key || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (r) => (
        <AdminStatusPill
          label={formatSourceLabel(r.status)}
          tone={
            r.status === 'sent' || r.status === 'delivered'
              ? 'emerald'
              : r.status === 'failed'
                ? 'rose'
                : 'slate'
          }
          dot
        />
      ),
    },
    {
      key: 'error_message',
      label: 'Message ID / Diagnostic',
      render: (r) => (
        <span className="text-xs text-slate-600 block max-w-xs truncate">
          {r.error_message || r.provider_message_id || '—'}
        </span>
      ),
    },
    {
      key: 'sent_at',
      label: 'Timestamp',
      sortable: true,
      render: (r) => (
        <span className="text-xs text-slate-600 tabular-nums">{formatDate(r.sent_at, true)}</span>
      ),
    },
  ];

  const smsSegments = Math.max(1, Math.ceil(campForm.body_template.length / 160));

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Marketing CRM' },
        ]}
        eyebrow="Audience & Communications"
        title="Participant CRM & Marketing Campaigns"
        description="Maintain opt-in delegate lists, organize segment tags, import and export contacts, and dispatch targeted Email and SMS campaigns."
        badge={
          !canManageMarketing ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/newsletters"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-[#d8f8f5] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Newspaper className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Newsletter Studio
            </Link>
            {!canManageMarketing ? null : activeTab === 'contacts' ? (
              <>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContactForm({
                      id: '',
                      full_name: '',
                      email: '',
                      phone: '',
                      organization: '',
                      job_title: '',
                      source: 'manual_import',
                      tags: '',
                      email_opt_in: true,
                      sms_opt_in: true,
                    });
                    setContactOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Add Contact
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPrefilledSegmentNote(null);
                  setPendingSelectedSegment(null);
                  setCampForm({
                    id: '',
                    title: '',
                    channel: 'email',
                    subject: '',
                    body_template:
                      'Hello {{full_name}},\n\nWe invite {{organization}} to register for our upcoming TSL Sustainability Academy cohort.\n\nWarm regards,\nTSL Sustainability',
                    target_event_id: '',
                    target_tags: '',
                    target_source: '',
                  });
                  setCampOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Compose Campaign
              </button>
            )}
          </div>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="CRM and campaign metrics">
        <AdminKpiCard
          label="Total CRM Contacts"
          value={formatNumber(contacts.length)}
          hint={`${formatNumber(allTags.length)} distinct segment tags`}
          icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Email Opt-In Audience"
          value={formatNumber(kpis.emailOptIn)}
          hint="Contacts with email & consent"
          icon={<Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="SMS Opt-In Audience"
          value={formatNumber(kpis.smsOptIn)}
          hint="Contacts with phone & consent"
          icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Dispatched Campaigns"
          value={formatNumber(kpis.sentCampaigns)}
          hint={`${formatNumber(kpis.delivered)} sent · ${formatNumber(kpis.failed)} failed`}
          icon={<Send className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Accessible Single-Row Scrollable Tablist */}
      <div
        role="tablist"
        aria-label="CRM and Campaigns"
        className="tsl-tablist gap-1 border-b border-slate-200"
      >
        {[
          {
            key: 'contacts' as const,
            label: `Participant CRM (${contacts.length})`,
            icon: Users,
          },
          {
            key: 'campaigns' as const,
            label: `Email & SMS Campaigns (${campaigns.length})`,
            icon: Mail,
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

      {activeTab === 'contacts' ? (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-contacts`}>
          <AdminDataTable
            caption="Participant CRM Contacts"
            data={contacts}
            columns={contactColumns}
            getRowId={(r) => r.id}
            loading={loading}
            searchPlaceholder="Search name, email, phone, organization, tags…"
            searchAccessor={(r) =>
              `${r.full_name} ${r.email ?? ''} ${r.phone ?? ''} ${r.organization ?? ''} ${(r.tags ?? []).join(' ')}`
            }
            filters={[
              {
                key: 'source',
                label: 'Source',
                options: [
                  { value: 'event_registration', label: 'Event Registration' },
                  { value: 'academy_inquiry', label: 'Academy Inquiry' },
                  { value: 'newsletter', label: 'Newsletter' },
                  { value: 'contact_form', label: 'Contact Form' },
                  { value: 'manual_import', label: 'Manual Import' },
                ],
                predicate: (r, v) => r.source === v,
              },
              {
                key: 'tag',
                label: 'Tag',
                options: allTags.map((t) => ({ value: t, label: t })),
                predicate: (r, v) => (r.tags ?? []).includes(v),
              },
              {
                key: 'optin',
                label: 'Opt-In',
                options: [
                  { value: 'email', label: 'Email Opt-In' },
                  { value: 'sms', label: 'SMS Opt-In' },
                ],
                predicate: (r, v) => (v === 'email' ? r.email_opt_in : r.sms_opt_in),
              },
            ]}
            dateAccessor={(r) => r.created_at}
            dateFilterLabel="Added"
            enableSelection={canManageMarketing}
            csvFilename="tsl-crm-contacts.csv"
            bulkActions={canManageMarketing ? contactBulkActions : undefined}
          />
        </div>
      ) : (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-campaigns`} className="space-y-6">
          {/* Active Default Email (Brevo SMTP) & SMS (Arkesel) Dispatch Providers Indicator */}
          <AdminSectionCard
            title="Active Dispatch Providers"
            description="Campaigns route through the active default email and SMS providers configured in System Configuration."
            padding="sm"
            actions={
              <Link
                to="/admin/system"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Settings className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Manage Providers
              </Link>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/20 shrink-0">
                    <Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Default Email Provider
                    </p>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {defaultEmailProvider ? defaultEmailProvider.display_name : 'Not configured'}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {defaultEmailProvider?.sender_address_or_id || 'No default sender address'}
                    </p>
                  </div>
                </div>
                <AdminStatusPill
                  label={defaultEmailProvider ? 'Active' : 'Inactive'}
                  tone={defaultEmailProvider ? 'emerald' : 'amber'}
                  dot
                />
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 shrink-0">
                    <MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Default SMS Provider
                    </p>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {defaultSmsProvider ? defaultSmsProvider.display_name : 'Not configured'}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      Sender ID: {defaultSmsProvider?.sender_address_or_id || 'TSLAcademy'}
                    </p>
                  </div>
                </div>
                <AdminStatusPill
                  label={defaultSmsProvider ? 'Active' : 'Inactive'}
                  tone={defaultSmsProvider ? 'emerald' : 'amber'}
                  dot
                />
              </div>
            </div>
          </AdminSectionCard>

          <AdminDataTable
            caption="Marketing Campaigns"
            data={campaigns}
            columns={campaignColumns}
            getRowId={(r) => r.id}
            loading={loading}
            searchPlaceholder="Search campaign title, subject, body…"
            searchAccessor={(r) => `${r.title} ${r.subject ?? ''} ${r.body_template}`}
            filters={[
              {
                key: 'channel',
                label: 'Channel',
                options: [
                  { value: 'email', label: 'Email' },
                  { value: 'sms', label: 'SMS' },
                  { value: 'both', label: 'Email + SMS' },
                ],
                predicate: (r, v) => r.channel === v,
              },
              {
                key: 'status',
                label: 'Status',
                options: [
                  { value: 'draft', label: 'Draft' },
                  { value: 'sent', label: 'Sent' },
                  { value: 'failed', label: 'Failed' },
                ],
                predicate: (r, v) => r.status === v,
              },
            ]}
            dateAccessor={(r) => r.created_at}
            dateFilterLabel="Created"
            enableSelection={canManageMarketing}
            csvFilename="tsl-marketing-campaigns.csv"
            bulkActions={canManageMarketing ? campaignBulkActions : undefined}
          />

          <AdminSectionCard
            title={`Campaign Delivery Logs (${formatNumber(deliveries.length)})`}
            description="Per-recipient delivery receipts and provider diagnostic IDs."
            icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Campaign Delivery Logs"
              data={deliveries}
              columns={deliveryColumns}
              getRowId={(r) => r.id}
              loading={loading}
              enableSelection={false}
              searchPlaceholder="Search recipient address, provider, message ID…"
              searchAccessor={(r) =>
                `${r.recipient_address} ${r.provider_key ?? ''} ${r.status} ${r.error_message ?? ''}`
              }
              filters={[
                {
                  key: 'channel',
                  label: 'Channel',
                  options: [
                    { value: 'email', label: 'Email' },
                    { value: 'sms', label: 'SMS' },
                  ],
                  predicate: (r, v) => r.channel === v,
                },
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'sent', label: 'Sent' },
                    { value: 'delivered', label: 'Delivered' },
                    { value: 'failed', label: 'Failed' },
                    { value: 'test', label: 'Test' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
              ]}
              dateAccessor={(r) => r.sent_at}
              dateFilterLabel="Sent"
              csvFilename="tsl-campaign-deliveries.csv"
            />
          </AdminSectionCard>
        </div>
      )}

      {/* BULK ADD TAG MODAL */}
      <AdminDialog
        open={Boolean(bulkTagState)}
        onClose={() => setBulkTagState(null)}
        title={`Add Tags to ${bulkTagState?.rows.length ?? 0} Selected Contact(s)`}
        description="Assign one or more comma-separated tags without overwriting existing tags."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkTagState(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="bulk-tag-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Tag className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Applying…' : 'Apply Tags'}
            </button>
          </>
        }
      >
        <form id="bulk-tag-form" onSubmit={(e) => void handleConfirmBulkAddTag(e)} className="space-y-4">
          <div>
            <label
              htmlFor={`${fid}-btag`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Tag Name(s) (comma-separated)
            </label>
            <input
              id={`${fid}-btag`}
              type="text"
              required
              autoComplete="off"
              value={bulkTagInput}
              onChange={(e) => setBulkTagInput(e.target.value)}
              placeholder="ifrs-alumni, ghana-banking-2026…"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>
          {allTags.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-600">Existing Tags (click to add)</p>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {allTags.slice(0, 18).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      const current = bulkTagInput
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (!current.includes(tag)) {
                        setBulkTagInput([...current, tag].join(', '));
                      }
                    }}
                    className="min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 text-slate-700 hover:bg-[#EFFDFC] hover:text-[#0C6460] border border-slate-200 transition-colors"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </AdminDialog>

      {/* CONTACT MODAL */}
      <AdminDialog
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title={contactForm.id ? 'Edit CRM Contact' : 'Add CRM Contact'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setContactOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="crm-contact-form"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Contact'}
            </button>
          </>
        }
      >
        <form id="crm-contact-form" onSubmit={(e) => void handleSaveContact(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-cname`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Full Name
              </label>
              <input
                id={`${fid}-cname`}
                type="text"
                required
                autoComplete="off"
                value={contactForm.full_name}
                onChange={(e) => setContactForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-cemail`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Email Address
              </label>
              <input
                id={`${fid}-cemail`}
                type="email"
                spellCheck={false}
                autoComplete="off"
                value={contactForm.email}
                onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-cphone`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Phone / Mobile
              </label>
              <input
                id={`${fid}-cphone`}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={contactForm.phone}
                onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+233…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-corg`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Organization
              </label>
              <input
                id={`${fid}-corg`}
                type="text"
                autoComplete="off"
                value={contactForm.organization}
                onChange={(e) => setContactForm((p) => ({ ...p, organization: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-crole`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Job Title
              </label>
              <input
                id={`${fid}-crole`}
                type="text"
                autoComplete="off"
                value={contactForm.job_title}
                onChange={(e) => setContactForm((p) => ({ ...p, job_title: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-csrc`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Source
              </label>
              <select
                id={`${fid}-csrc`}
                value={contactForm.source}
                onChange={(e) =>
                  setContactForm((p) => ({
                    ...p,
                    source: e.target.value as ContactRow['source'],
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="manual_import">Manual Import</option>
                <option value="event_registration">Event Registration</option>
                <option value="academy_inquiry">Academy Inquiry</option>
                <option value="newsletter">Newsletter</option>
                <option value="contact_form">Contact Form</option>
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor={`${fid}-ctags`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Tags (comma-separated)
            </label>
            <input
              id={`${fid}-ctags`}
              type="text"
              autoComplete="off"
              value={contactForm.tags}
              onChange={(e) => setContactForm((p) => ({ ...p, tags: e.target.value }))}
              placeholder="ifrs-alumni, banking-sector, cfo…"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={contactForm.email_opt_in}
                onChange={(e) => setContactForm((p) => ({ ...p, email_opt_in: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Opted in for Email Campaigns
            </label>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={contactForm.sms_opt_in}
                onChange={(e) => setContactForm((p) => ({ ...p, sms_opt_in: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Opted in for SMS Alerts
            </label>
          </div>
        </form>
      </AdminDialog>

      {/* CSV IMPORT MODAL */}
      <AdminDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Participant Contacts (CSV)"
        description="Expected columns: full_name, email, phone, organization, job_title, tags."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || parsedCsvPreview.length === 0}
              onClick={() => void handleImportCsv()}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50"
            >
              {importing ? 'Importing…' : `Import ${parsedCsvPreview.length} Contact(s)`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor={`${fid}-csvfile`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Upload CSV File
            </label>
            <input
              id={`${fid}-csvfile`}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then(setCsvText);
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2.5 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#EFFDFC] file:text-[#0C6460]"
            />
          </div>
          <div>
            <label
              htmlFor={`${fid}-csvtxt`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Or Paste CSV Rows
            </label>
            <textarea
              id={`${fid}-csvtxt`}
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`full_name,email,phone,organization,tags\nKwame Boateng,k.boateng@example.com,+233240000000,Accra Bank,ifrs-2026`}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <p className="text-xs text-slate-600 tabular-nums">
            Detected rows ready to import: <strong>{formatNumber(parsedCsvPreview.length)}</strong>
          </p>
        </div>
      </AdminDialog>

      {/* EXECUTIVE CAMPAIGN COMPOSER MODAL */}
      <AdminDialog
        open={campOpen}
        onClose={() => {
          setCampOpen(false);
          setPrefilledSegmentNote(null);
          setPendingSelectedSegment(null);
        }}
        title={campForm.id ? 'Edit Campaign' : 'Compose Email / SMS Campaign'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setCampOpen(false);
                setPrefilledSegmentNote(null);
                setPendingSelectedSegment(null);
              }}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="campaign-composer-form"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndPrepareLaunch()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Save &amp; Launch
            </button>
          </>
        }
      >
        <form
          id="campaign-composer-form"
          onSubmit={(e) => void handleSaveCampaign(e)}
          className="space-y-4"
        >
          {prefilledSegmentNote && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-[#EFFDFC] border border-[#0C6460]/30 text-xs text-[#024526] font-medium"
            >
              {prefilledSegmentNote}
            </div>
          )}

          {/* Active Provider Indicator Strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            <span className="font-semibold text-slate-800">Active Routes:</span>
            {(campForm.channel === 'email' || campForm.channel === 'both') && (
              <AdminStatusPill
                label={`Email: ${defaultEmailProvider?.display_name ?? 'Brevo (Not active)'}`}
                tone={defaultEmailProvider ? 'emerald' : 'amber'}
                dot
              />
            )}
            {(campForm.channel === 'sms' || campForm.channel === 'both') && (
              <AdminStatusPill
                label={`SMS: ${defaultSmsProvider?.display_name ?? 'Arkesel (Not active)'}`}
                tone={defaultSmsProvider ? 'sky' : 'amber'}
                dot
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-mtitle`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Campaign Name
              </label>
              <input
                id={`${fid}-mtitle`}
                type="text"
                required
                autoComplete="off"
                value={campForm.title}
                onChange={(e) => setCampForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Dec 2026 IFRS S1/S2 Alumni Notice…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-mchan`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Delivery Channel
              </label>
              <select
                id={`${fid}-mchan`}
                value={campForm.channel}
                onChange={(e) =>
                  setCampForm((p) => ({ ...p, channel: e.target.value as CampaignRow['channel'] }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="email">Email Only</option>
                <option value="sms">SMS Only</option>
                <option value="both">Dual Channel (Email + SMS)</option>
              </select>
            </div>
          </div>

          {(campForm.channel === 'email' || campForm.channel === 'both') && (
            <div>
              <label
                htmlFor={`${fid}-msub`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Email Subject Line
              </label>
              <input
                id={`${fid}-msub`}
                type="text"
                autoComplete="off"
                value={campForm.subject}
                onChange={(e) => setCampForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {/* Audience Targeting + Live Audience Count Preview */}
          <fieldset className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <legend className="text-xs font-bold uppercase tracking-wide text-slate-700 px-1">
              Audience Segment Filters
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor={`${fid}-mev`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Past Event Registrants
                </label>
                <select
                  id={`${fid}-mev`}
                  value={campForm.target_event_id}
                  onChange={(e) => setCampForm((p) => ({ ...p, target_event_id: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">All CRM Contacts</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-msrc`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Contact Source
                </label>
                <select
                  id={`${fid}-msrc`}
                  value={campForm.target_source}
                  onChange={(e) => setCampForm((p) => ({ ...p, target_source: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">Any Source</option>
                  <option value="event_registration">Event Registration</option>
                  <option value="academy_inquiry">Academy Inquiry</option>
                  <option value="newsletter">Newsletter</option>
                  <option value="contact_form">Contact Form</option>
                  <option value="manual_import">Manual Import</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-mtags`}
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Matching Tags (comma-separated)
                </label>
                <input
                  id={`${fid}-mtags`}
                  type="text"
                  autoComplete="off"
                  value={campForm.target_tags}
                  onChange={(e) => setCampForm((p) => ({ ...p, target_tags: e.target.value }))}
                  placeholder="event_registrant, newsletter…"
                  className="w-full min-h-[44px] px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-700 tabular-nums">
              <span className="font-semibold text-[#024526]">Live Audience Preview:</span>
              <span>
                <strong>{formatNumber(composerAudienceEstimate.totalMatched)}</strong> matching
                contact(s)
              </span>
              <span>·</span>
              <span>
                <strong>{formatNumber(composerAudienceEstimate.email)}</strong> email opt-in
              </span>
              <span>·</span>
              <span>
                <strong>{formatNumber(composerAudienceEstimate.sms)}</strong> SMS opt-in
              </span>
            </div>
          </fieldset>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label htmlFor={`${fid}-mbody`} className="block text-xs font-semibold text-slate-700">
                Message Body (Click merge tags to insert)
              </label>
              {(campForm.channel === 'sms' || campForm.channel === 'both') && (
                <span className="text-[11px] text-slate-600 tabular-nums">
                  {formatNumber(campForm.body_template.length)} chars · {smsSegments} SMS segment
                  {smsSegments === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {MERGE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    setCampForm((p) => ({ ...p, body_template: `${p.body_template} ${chip}` }))
                  }
                  className="min-h-[44px] px-3 py-1.5 text-xs font-mono font-semibold bg-[#EFFDFC] text-[#0C6460] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  translate="no"
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              id={`${fid}-mbody`}
              rows={6}
              required
              value={campForm.body_template}
              onChange={(e) => setCampForm((p) => ({ ...p, body_template: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {/* Send Test Message Box */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[210px]">
              <label
                htmlFor={`${fid}-mtest`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Send Test Message (Email or Phone Number)
              </label>
              <input
                id={`${fid}-mtest`}
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="you@tslsustainability.com or +233…"
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="button"
              disabled={sendingTest}
              onClick={() => void handleSendTestMessage()}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {sendingTest ? 'Sending Test…' : 'Send Test Message'}
            </button>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(launchTarget)}
        onClose={() => setLaunchTarget(null)}
        onConfirm={handleLaunchCampaign}
        busy={launching}
        variant="primary"
        title="Launch Marketing Campaign"
        message={`Dispatch "${launchTarget?.title}" (${launchTarget?.channel.toUpperCase()}) via /api/notifications to all matching opt-in contacts?`}
        confirmLabel="Launch Campaign Now"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={saving}
        title="Confirm Deletion"
        message={`Permanently delete ${deleteTarget?.label}? This action cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}

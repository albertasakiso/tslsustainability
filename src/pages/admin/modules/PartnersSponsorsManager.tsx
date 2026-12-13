import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Handshake,
  Home,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { PartnerSponsorCategory, TableRow } from '../../../lib/database.types';
import { safeCmsHref } from '../../../lib/cmsSafety';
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
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import { formatNumber, logAudit, slugify } from '../../../components/admin/adminUtils';

type PartnerRow = TableRow<'partners_sponsors'>;
type EventSummary = Pick<TableRow<'events'>, 'id' | 'title' | 'start_date'>;

const PARTNER_TIERS: ReadonlyArray<{
  value: PartnerSponsorCategory;
  label: string;
  tone: AdminTone;
}> = [
  { value: 'strategic_partner', label: 'Strategic Partner', tone: 'forest' },
  { value: 'regulatory_partner', label: 'Regulatory Partner', tone: 'teal' },
  { value: 'training_partner', label: 'Training Partner', tone: 'emerald' },
  { value: 'platinum_sponsor', label: 'Platinum Sponsor', tone: 'sky' },
  { value: 'gold_sponsor', label: 'Gold Sponsor', tone: 'amber' },
  { value: 'silver_sponsor', label: 'Silver Sponsor', tone: 'slate' },
  { value: 'institutional_sponsor', label: 'Institutional Sponsor', tone: 'teal' },
  { value: 'media_partner', label: 'Media Partner', tone: 'sky' },
];

const TIER_META: Record<PartnerSponsorCategory, { label: string; tone: AdminTone }> =
  Object.fromEntries(PARTNER_TIERS.map((t) => [t.value, { label: t.label, tone: t.tone }])) as Record<
    PartnerSponsorCategory,
    { label: string; tone: AdminTone }
  >;

interface PartnerFormState {
  id?: string;
  name: string;
  slug: string;
  category: PartnerSponsorCategory;
  logo_url: string;
  website_url: string;
  description: string;
  event_id: string;
  featured_on_home: boolean;
  is_published: boolean;
  display_order: number;
}

const EMPTY_FORM: PartnerFormState = {
  name: '',
  slug: '',
  category: 'strategic_partner',
  logo_url: '',
  website_url: '',
  description: '',
  event_id: '',
  featured_on_home: true,
  is_published: true,
  display_order: 60,
};

function validateWebsiteUrl(raw: string): { valid: boolean; normalized: string | null; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, normalized: null };
  const safe = safeCmsHref(trimmed, null);
  if (!safe || !/^https?:\/\//i.test(safe)) {
    return {
      valid: false,
      normalized: null,
      reason: 'Website URL must start with https:// or http:// and contain a valid host.',
    };
  }
  try {
    const parsed = new URL(safe);
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        normalized: null,
        reason: 'Enter a complete domain URL (for example, https://icagh.org).',
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: null, reason: 'Website URL format is invalid.' };
  }
}

export function PartnersSponsorsManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManage = hasPermission('cms.edit') || hasPermission('events.manage');
  const fid = useId();

  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PartnerFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    rows: PartnerRow[];
    clearSelection?: () => void;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, eRes] = await Promise.all([
        supabase
          .from('partners_sponsors')
          .select('*')
          .order('display_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('events')
          .select('id, title, start_date')
          .order('start_date', { ascending: false }),
      ]);

      const firstErr = pRes.error || eRes.error;
      if (firstErr) {
        notify('error', firstErr.message);
      }
      if (!pRes.error) setPartners(pRes.data ?? []);
      if (!eRes.error) setEvents(eRes.data ?? []);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const eventTitleMap = useMemo(
    () => new Map(events.map((ev) => [ev.id, ev.title])),
    [events]
  );

  const kpis = useMemo(() => {
    const published = partners.filter((p) => p.is_published).length;
    const featured = partners.filter((p) => p.featured_on_home && p.is_published).length;
    const withLogo = partners.filter((p) => Boolean(p.logo_url)).length;
    const eventLinked = partners.filter((p) => Boolean(p.event_id)).length;
    return { published, featured, withLogo, eventLinked };
  }, [partners]);

  const urlCheck = useMemo(() => validateWebsiteUrl(form.website_url), [form.website_url]);

  const openCreateModal = () => {
    if (!canManage) {
      notify('error', 'You do not have permission to add partners or sponsors.');
      return;
    }
    const maxOrder = partners.reduce((acc, p) => Math.max(acc, p.display_order || 0), 0);
    setForm({
      ...EMPTY_FORM,
      display_order: maxOrder + 10,
    });
    setModalOpen(true);
  };

  const openEditModal = (row: PartnerRow) => {
    if (!canManage) {
      notify('error', 'You do not have permission to edit partners or sponsors.');
      return;
    }
    setForm({
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      logo_url: row.logo_url ?? '',
      website_url: row.website_url ?? '',
      description: row.description ?? '',
      event_id: row.event_id ?? '',
      featured_on_home: row.featured_on_home,
      is_published: row.is_published,
      display_order: row.display_order ?? 0,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to save partner records.');
      return;
    }
    if (!form.name.trim()) {
      notify('error', 'Partner or sponsor name is required.');
      return;
    }
    if (!urlCheck.valid) {
      notify('error', urlCheck.reason || 'Please enter a valid website URL.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug: (form.slug.trim() || slugify(form.name)).toLowerCase(),
        category: form.category,
        logo_url: form.logo_url.trim() || null,
        website_url: urlCheck.normalized,
        description: form.description.trim() || null,
        event_id: form.event_id || null,
        featured_on_home: form.featured_on_home,
        is_published: form.is_published,
        display_order: Number(form.display_order) || 0,
      };

      if (form.id) {
        const { error } = await supabase
          .from('partners_sponsors')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'partner_sponsor.update',
          entityType: 'partners_sponsors',
          entityId: form.id,
          summary: `Updated partner/sponsor "${payload.name}" (${payload.category})`,
        });
        notify('success', `Saved "${payload.name}".`);
      } else {
        const { data, error } = await supabase
          .from('partners_sponsors')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'partner_sponsor.create',
          entityType: 'partners_sponsors',
          entityId: data.id,
          summary: `Added partner/sponsor "${payload.name}" (${payload.category})`,
        });
        notify('success', `Added "${payload.name}" to Partners & Sponsors.`);
      }

      setModalOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save partner/sponsor.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleField = async (
    row: PartnerRow,
    field: 'is_published' | 'featured_on_home'
  ) => {
    if (!canManage) {
      notify('error', 'You do not have permission to update partners or sponsors.');
      return;
    }
    const nextValue = !row[field];
    const patch =
      field === 'is_published' ? { is_published: nextValue } : { featured_on_home: nextValue };
    const { error } = await supabase
      .from('partners_sponsors')
      .update(patch)
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `partner_sponsor.${field}`,
      entityType: 'partners_sponsors',
      entityId: row.id,
      summary: `${field === 'is_published' ? (nextValue ? 'Published' : 'Unpublished') : nextValue ? 'Featured on Home' : 'Removed from Home'}: "${row.name}"`,
    });
    notify(
      'success',
      field === 'is_published'
        ? `${nextValue ? 'Published' : 'Unpublished'} "${row.name}".`
        : `${nextValue ? 'Featured' : 'Unfeatured'} "${row.name}" on Home.`
    );
    await loadAll();
  };

  const handleAdjustOrder = async (row: PartnerRow, delta: number) => {
    if (!canManage) return;
    const nextOrder = Math.max(0, (row.display_order ?? 0) + delta);
    const { error } = await supabase
      .from('partners_sponsors')
      .update({ display_order: nextOrder })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await loadAll();
  };

  const handleConfirmDelete = async () => {
    if (!canManage || !deleteConfirm || deleteConfirm.rows.length === 0) return;
    setSaving(true);
    try {
      const ids = deleteConfirm.rows.map((r) => r.id);
      const { data: deleted, error } = await supabase
        .from('partners_sponsors')
        .delete()
        .in('id', ids)
        .select('id, name');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error('Partner/sponsor record could not be deleted.');
      }
      const isBulk = deleted.length > 1;
      await logAudit(actor, {
        action: isBulk ? 'partners_sponsors.bulk_delete' : 'partner_sponsor.delete',
        entityType: 'partners_sponsors',
        entityId: isBulk ? null : deleted[0].id,
        summary: isBulk
          ? `Deleted ${deleted.length} partner/sponsor record(s)`
          : `Deleted partner/sponsor "${deleted[0].name}"`,
      });
      notify(
        'success',
        isBulk
          ? `Deleted ${deleted.length} partner/sponsor record(s).`
          : `Deleted "${deleted[0].name}".`
      );
      deleteConfirm.clearSelection?.();
      setDeleteConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumn<PartnerRow>[] = [
    {
      key: 'name',
      label: 'Organization & Logo',
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="flex items-center gap-3 min-w-0 max-w-[280px]">
          {row.logo_url ? (
            <img
              src={row.logo_url}
              alt={`${row.name} logo`}
              width={40}
              height={40}
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white object-contain p-1 shrink-0"
            />
          ) : (
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-[#024526] font-bold text-xs shrink-0">
              {row.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={row.name}>
              {row.name}
            </p>
            {row.website_url ? (
              <a
                href={safeCmsHref(row.website_url, null) ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#0C6460] hover:underline truncate max-w-[200px]"
              >
                <span className="truncate">{row.website_url.replace(/^https?:\/\//i, '')}</span>
                <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : (
              <p className="text-[11px] text-slate-500">Institutional emblem card</p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Tier / Category',
      sortable: true,
      render: (row) => {
        const meta = TIER_META[row.category] ?? { label: row.category, tone: 'slate' as AdminTone };
        return <AdminStatusPill label={meta.label} tone={meta.tone} />;
      },
    },
    {
      key: 'event_id',
      label: 'Scope / Event',
      sortable: true,
      sortValue: (row) => (row.event_id ? eventTitleMap.get(row.event_id) ?? 'Event' : 'Global'),
      render: (row) =>
        row.event_id ? (
          <span
            className="text-xs font-medium text-slate-800 block max-w-[170px] truncate"
            title={eventTitleMap.get(row.event_id) ?? 'Event'}
          >
            {eventTitleMap.get(row.event_id) ?? 'Linked Event'}
          </span>
        ) : (
          <AdminStatusPill label="Global Partner" tone="slate" />
        ),
    },
    {
      key: 'display_order',
      label: 'Order',
      sortable: true,
      numeric: true,
      align: 'center',
      render: (row) => (
        <div className="inline-flex items-center gap-1 tabular-nums">
          {canManage && (
            <button
              type="button"
              onClick={() => void handleAdjustOrder(row, -10)}
              aria-label={`Move ${row.name} earlier in display order`}
              className="inline-flex items-center justify-center w-8 h-8 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <span className="w-8 text-center font-mono text-xs font-semibold text-slate-800">
            {row.display_order}
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => void handleAdjustOrder(row, 10)}
              aria-label={`Move ${row.name} later in display order`}
              className="inline-flex items-center justify-center w-8 h-8 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'is_published',
      label: 'Visibility',
      sortable: true,
      exportValue: (row) =>
        `${row.is_published ? 'Published' : 'Draft'} | ${row.featured_on_home ? 'Home Featured' : 'Directory Only'}`,
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!canManage}
            onClick={() => void handleToggleField(row, 'is_published')}
            aria-label={row.is_published ? `Unpublish ${row.name}` : `Publish ${row.name}`}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-full disabled:cursor-default"
          >
            <AdminStatusPill
              label={row.is_published ? 'Published' : 'Hidden'}
              tone={row.is_published ? 'emerald' : 'slate'}
              dot={row.is_published}
            />
          </button>
          <button
            type="button"
            disabled={!canManage}
            onClick={() => void handleToggleField(row, 'featured_on_home')}
            aria-label={
              row.featured_on_home
                ? `Remove ${row.name} from Home showcase`
                : `Feature ${row.name} on Home showcase`
            }
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-full disabled:cursor-default"
          >
            <AdminStatusPill
              label={row.featured_on_home ? 'Home' : 'Subpage'}
              tone={row.featured_on_home ? 'amber' : 'slate'}
            />
          </button>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) =>
        canManage ? (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => openEditModal(row)}
              className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirm({ rows: [row] })}
              aria-label={`Delete ${row.name}`}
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

  const bulkActions: BulkAction<PartnerRow>[] = [
    {
      label: 'Publish Selected',
      variant: 'primary',
      icon: <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: async (rows, clear) => {
        const ids = rows.map((r) => r.id);
        const { error } = await supabase
          .from('partners_sponsors')
          .update({ is_published: true })
          .in('id', ids);
        if (error) {
          notify('error', error.message);
          return;
        }
        await logAudit(actor, {
          action: 'partners_sponsors.bulk_publish',
          entityType: 'partners_sponsors',
          summary: `Published ${ids.length} partner/sponsor record(s)`,
        });
        notify('success', `Published ${ids.length} partner/sponsor record(s).`);
        clear();
        await loadAll();
      },
    },
    {
      label: 'Hide Selected',
      variant: 'default',
      icon: <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: async (rows, clear) => {
        const ids = rows.map((r) => r.id);
        const { error } = await supabase
          .from('partners_sponsors')
          .update({ is_published: false })
          .in('id', ids);
        if (error) {
          notify('error', error.message);
          return;
        }
        await logAudit(actor, {
          action: 'partners_sponsors.bulk_hide',
          entityType: 'partners_sponsors',
          summary: `Hidden ${ids.length} partner/sponsor record(s)`,
        });
        notify('success', `Hidden ${ids.length} partner/sponsor record(s).`);
        clear();
        await loadAll();
      },
    },
    {
      label: 'Delete Selected',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => setDeleteConfirm({ rows, clearSelection: clear }),
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Partners & Sponsors' },
        ]}
        eyebrow="Ecosystem & Event Sponsorships"
        title="Partners & Sponsors Directory"
        description="Manage institutional partners, regulatory alliances, and event sponsors published in real time across the Homepage, About page, Event pages, and badge sponsor strips."
        badge={!canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Add Partner / Sponsor
            </button>
          ) : undefined
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Partners and sponsors summary metrics">
        <AdminKpiCard
          label="Total Partners & Sponsors"
          value={formatNumber(partners.length)}
          hint={`${formatNumber(kpis.published)} live on website`}
          icon={<Handshake className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Featured on Homepage"
          value={formatNumber(kpis.featured)}
          hint="Synced via Supabase Realtime"
          icon={<Home className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="WebP Logos Uploaded"
          value={`${formatNumber(kpis.withLogo)} / ${formatNumber(partners.length)}`}
          hint="Fallback to institutional crest if unset"
          icon={<Building2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Event-Specific Sponsors"
          value={formatNumber(kpis.eventLinked)}
          hint="Displayed on linked event pages & badges"
          icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="amber"
          loading={loading}
        />
      </AdminKpiGrid>

      <AdminDataTable
        caption="TSL Partners and Sponsors Registry"
        data={partners}
        columns={columns}
        getRowId={(row) => row.id}
        loading={loading}
        defaultSortKey="display_order"
        defaultSortDir="asc"
        searchPlaceholder="Search organization name, slug, description, website…"
        searchAccessor={(row) =>
          `${row.name} ${row.slug} ${row.category} ${row.website_url ?? ''} ${row.description ?? ''}`
        }
        filters={[
          {
            key: 'category',
            label: 'Tier',
            options: PARTNER_TIERS.map((t) => ({ value: t.value, label: t.label })),
            predicate: (row, val) => row.category === val,
          },
          {
            key: 'event',
            label: 'Event Association',
            options: [
              { value: '__global__', label: 'Global Institutional Partners' },
              ...events.map((ev) => ({ value: ev.id, label: ev.title })),
            ],
            predicate: (row, val) =>
              val === '__global__' ? !row.event_id : row.event_id === val,
          },
          {
            key: 'published',
            label: 'Status',
            options: [
              { value: 'published', label: 'Published' },
              { value: 'hidden', label: 'Hidden' },
              { value: 'home', label: 'Featured on Home' },
            ],
            predicate: (row, val) =>
              val === 'published'
                ? row.is_published
                : val === 'hidden'
                  ? !row.is_published
                  : row.featured_on_home,
          },
        ]}
        enableSelection={canManage}
        bulkActions={canManage ? bulkActions : undefined}
        csvFilename="tsl-partners-sponsors.csv"
      />

      {/* CREATE / EDIT MODAL */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Partner: ${form.name}` : 'Add Partner or Sponsor'}
        description="Changes synchronize immediately with the live public site via Supabase Realtime."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="partner-sponsor-form"
              disabled={saving || !urlCheck.valid}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add Partner / Sponsor'}
            </button>
          </>
        }
      >
        <form id="partner-sponsor-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-pname`} className="block text-xs font-semibold text-slate-700 mb-1">
                Organization Name
              </label>
              <input
                id={`${fid}-pname`}
                type="text"
                required
                value={form.name}
                onChange={(e) => {
                  const next = e.target.value;
                  setForm((p) => ({
                    ...p,
                    name: next,
                    slug: p.id ? p.slug : slugify(next),
                  }));
                }}
                placeholder="Institute of Chartered Accountants, Ghana (ICAG)"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-pslug`} className="block text-xs font-semibold text-slate-700 mb-1">
                Slug
              </label>
              <input
                id={`${fid}-pslug`}
                type="text"
                required
                spellCheck={false}
                value={form.slug}
                onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-ptier`} className="block text-xs font-semibold text-slate-700 mb-1">
                Partner / Sponsor Tier
              </label>
              <select
                id={`${fid}-ptier`}
                value={form.category}
                onChange={(e) =>
                  setForm((p) => ({ ...p, category: e.target.value as PartnerSponsorCategory }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {PARTNER_TIERS.map((tier) => (
                  <option key={tier.value} value={tier.value}>
                    {tier.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${fid}-pevent`} className="block text-xs font-semibold text-slate-700 mb-1">
                Associated Event (Optional)
              </label>
              <select
                id={`${fid}-pevent`}
                value={form.event_id}
                onChange={(e) => setForm((p) => ({ ...p, event_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">Global / All Pages</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${fid}-purl`} className="block text-xs font-semibold text-slate-700 mb-1">
                Official Website URL (HTTPS Safety Checked)
              </label>
              <div className="relative">
                <Globe
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id={`${fid}-purl`}
                  type="url"
                  spellCheck={false}
                  value={form.website_url}
                  onChange={(e) => setForm((p) => ({ ...p, website_url: e.target.value }))}
                  placeholder="https://organization.org"
                  className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border rounded-lg focus-visible:outline-none focus-visible:ring-2 ${
                    !urlCheck.valid
                      ? 'border-red-400 focus-visible:ring-red-600'
                      : 'border-slate-300 focus-visible:ring-[#0C6460]'
                  }`}
                />
              </div>
              {!urlCheck.valid ? (
                <p role="alert" className="text-[11px] text-red-700 mt-1">
                  {urlCheck.reason}
                </p>
              ) : form.website_url.trim() ? (
                <p className="inline-flex items-center gap-1 text-[11px] text-emerald-800 mt-1">
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Verified safe external URL
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor={`${fid}-pord`} className="block text-xs font-semibold text-slate-700 mb-1">
                Display Order (lower appears first)
              </label>
              <input
                id={`${fid}-pord`}
                type="number"
                min={0}
                value={form.display_order}
                onChange={(e) => setForm((p) => ({ ...p, display_order: Number(e.target.value) }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <AdminImageUploader
            label="Partner / Sponsor Logo (Auto WebP)"
            value={form.logo_url}
            onChange={(url) => setForm((p) => ({ ...p, logo_url: url }))}
            folder="partners"
            aspectHint="logo"
            hint="Upload a high-resolution transparent PNG, SVG, or WebP logo. Stored in tsl-media/partners/ and rendered crisp on white cards and badge sponsor strips."
            disabled={saving}
          />

          <div>
            <label htmlFor={`${fid}-pdesc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Partnership / Sponsorship Summary
            </label>
            <textarea
              id={`${fid}-pdesc`}
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Concise institutional partnership role or sponsorship scope…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Published on Live Website
            </label>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured_on_home}
                onChange={(e) => setForm((p) => ({ ...p, featured_on_home: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Feature on Homepage Showcase
            </label>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleConfirmDelete}
        busy={saving}
        title={
          deleteConfirm && deleteConfirm.rows.length > 1
            ? `Delete ${deleteConfirm.rows.length} Partners / Sponsors`
            : 'Delete Partner / Sponsor'
        }
        message={
          deleteConfirm
            ? deleteConfirm.rows.length > 1
              ? `Permanently delete ${deleteConfirm.rows.length} selected partner/sponsor entries? They will be removed immediately from the public website.`
              : `Permanently delete "${deleteConfirm.rows[0].name}" from Partners & Sponsors?`
            : ''
        }
        confirmLabel={
          deleteConfirm && deleteConfirm.rows.length > 1 ? 'Delete Selected' : 'Delete Entry'
        }
      />
    </div>
  );
}

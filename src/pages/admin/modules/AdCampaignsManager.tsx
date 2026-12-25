import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Calendar,
  Clock,
  Edit3,
  Eye,
  Megaphone,
  MousePointerClick,
  PauseCircle,
  Percent,
  PhoneCall,
  PlayCircle,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { AdPlacement, AdThemeVariant, TableRow } from '../../../lib/database.types';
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
import {
  formatDate,
  formatNumber,
  formatPercent,
  fromLocalDateTimeInput,
  logAudit,
  slugify,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';

type AdRow = TableRow<'ad_campaigns'>;
type EventSummary = Pick<TableRow<'events'>, 'id' | 'title' | 'slug'>;

interface AdFormState {
  id?: string;
  title: string;
  slug: string;
  placement: AdPlacement;
  headline: string;
  subheadline: string;
  body: string;
  badge_text: string;
  cta_label: string;
  cta_url: string;
  event_id: string;
  image_url: string;
  theme_variant: AdThemeVariant;
  countdown_end: string;
  target_pages: string;
  priority: string;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
}

const EMPTY_AD: AdFormState = {
  title: '',
  slug: '',
  placement: 'announcement_bar',
  headline: '',
  subheadline: '',
  body: '',
  badge_text: 'Limited Seats',
  cta_label: 'Register Now',
  cta_url: '/events',
  event_id: '',
  image_url: '',
  theme_variant: 'emerald',
  countdown_end: '',
  target_pages: '*',
  priority: '10',
  starts_at: '',
  ends_at: '',
  is_active: true,
};

const PLACEMENT_LABELS: Record<AdPlacement, string> = {
  announcement_bar: 'Announcement Bar',
  hero_spotlight: 'Hero Spotlight',
  slide_in_card: 'Slide-In Card',
  modal_offer: 'Modal Offer',
  inline_banner: 'Inline Banner',
};

const PREVIEW_THEME_STYLES: Record<
  AdThemeVariant,
  { bar: string; card: string; badge: string; button: string; subtleBtn: string }
> = {
  emerald: {
    bar: 'bg-[#024526] text-white border-emerald-900',
    card: 'border-[#0C6460]/30 bg-white text-slate-900',
    badge: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/25',
    button: 'bg-[#0C6460] text-white',
    subtleBtn: 'border-slate-300 text-slate-700 bg-white',
  },
  gold: {
    bar: 'bg-[#78350F] text-white border-amber-900',
    card: 'border-amber-300 bg-amber-50/50 text-slate-900',
    badge: 'bg-amber-100 text-[#92400E] border-amber-300',
    button: 'bg-[#B45309] text-white',
    subtleBtn: 'border-amber-300 text-amber-950 bg-white',
  },
  urgent: {
    bar: 'bg-[#9A3412] text-white border-orange-950',
    card: 'border-orange-300 bg-white text-slate-900',
    badge: 'bg-orange-50 text-[#9A3412] border-orange-300',
    button: 'bg-[#B45309] text-white',
    subtleBtn: 'border-slate-300 text-slate-700 bg-white',
  },
  slate: {
    bar: 'bg-slate-900 text-white border-slate-700',
    card: 'border-slate-200 bg-slate-50 text-slate-900',
    badge: 'bg-slate-200 text-slate-800 border-slate-300',
    button: 'bg-slate-900 text-white',
    subtleBtn: 'border-slate-300 text-slate-700 bg-white',
  },
};

export function AdCampaignsManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManageAds = hasPermission('ads.manage');
  const fid = useId();

  const [ads, setAds] = useState<AdRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewAdId, setPreviewAdId] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<AdFormState>(EMPTY_AD);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    rows: AdRow[];
    clearSelection?: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [adsRes, evRes] = await Promise.all([
      supabase
        .from('ad_campaigns')
        .select('*')
        .order('priority', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase.from('events').select('id, title, slug').order('start_date', { ascending: false }),
    ]);

    if (adsRes.error) {
      notify('error', adsRes.error.message);
    } else {
      const list = adsRes.data ?? [];
      setAds(list);
      setPreviewAdId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        const firstActive = list.find((a) => a.is_active) ?? list[0];
        return firstActive?.id ?? '';
      });
    }
    if (evRes.error) {
      notify('error', evRes.error.message);
    }
    setEvents(evRes.data ?? []);
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Live impressions / clicks / CTR KPIs from DB
  const kpis = useMemo(() => {
    const activeCount = ads.filter((a) => a.is_active).length;
    const pausedCount = ads.length - activeCount;
    const totalImpressions = ads.reduce((acc, a) => acc + Number(a.impressions_count ?? 0), 0);
    const totalClicks = ads.reduce((acc, a) => acc + Number(a.clicks_count ?? 0), 0);
    return { activeCount, pausedCount, totalImpressions, totalClicks };
  }, [ads]);

  const previewAd = useMemo(
    () => ads.find((a) => a.id === previewAdId) ?? ads[0] ?? null,
    [ads, previewAdId]
  );

  const openCreate = () => {
    if (!canManageAds) {
      notify('error', 'You do not have permission to create ad campaigns.');
      return;
    }
    setForm(EMPTY_AD);
    setSlugTouched(false);
    setModalOpen(true);
  };

  const openEdit = (row: AdRow) => {
    if (!canManageAds) {
      notify('error', 'You do not have permission to edit ad campaigns.');
      return;
    }
    setForm({
      id: row.id,
      title: row.title,
      slug: row.slug,
      placement: row.placement,
      headline: row.headline,
      subheadline: row.subheadline ?? '',
      body: row.body ?? '',
      badge_text: row.badge_text ?? '',
      cta_label: row.cta_label ?? '',
      cta_url: row.cta_url ?? '',
      event_id: row.event_id ?? '',
      image_url: row.image_url ?? '',
      theme_variant: row.theme_variant,
      countdown_end: toLocalDateTimeInput(row.countdown_end),
      target_pages: (row.target_pages ?? ['*']).join(', '),
      priority:
        typeof row.priority === 'number' && Number.isFinite(row.priority)
          ? String(row.priority)
          : '10',
      starts_at: toLocalDateTimeInput(row.starts_at),
      ends_at: toLocalDateTimeInput(row.ends_at),
      is_active: row.is_active,
    });
    setSlugTouched(true);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageAds) {
      notify('error', 'You do not have permission to modify ad campaigns.');
      return;
    }
    if (!form.title.trim() || !form.headline.trim()) {
      notify('error', 'Campaign title and headline are required.');
      return;
    }

    const rawPriority = form.priority.trim();
    const parsedPriority = rawPriority === '' ? 10 : Number(rawPriority);
    if (!Number.isFinite(parsedPriority)) {
      notify('error', 'Priority must be a valid number.');
      return;
    }

    const startsAtIso = fromLocalDateTimeInput(form.starts_at);
    const endsAtIso = fromLocalDateTimeInput(form.ends_at);
    if (startsAtIso && endsAtIso && new Date(endsAtIso).getTime() < new Date(startsAtIso).getTime()) {
      notify('error', 'Campaign end date & time must be on or after the start date & time.');
      return;
    }

    setSaving(true);
    try {
      const targetPages = form.target_pages
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);

      const payload = {
        title: form.title.trim(),
        slug: (form.slug.trim() || slugify(form.title)).toLowerCase(),
        placement: form.placement,
        headline: form.headline.trim(),
        subheadline: form.subheadline.trim() || null,
        body: form.body.trim() || null,
        badge_text: form.badge_text.trim() || null,
        cta_label: form.cta_label.trim() || null,
        cta_url: form.cta_url.trim() || null,
        event_id: form.event_id || null,
        image_url: form.image_url.trim() || null,
        theme_variant: form.theme_variant,
        countdown_end: fromLocalDateTimeInput(form.countdown_end),
        target_pages: targetPages.length > 0 ? targetPages : ['*'],
        priority: parsedPriority,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        is_active: form.is_active,
      };

      if (form.id) {
        const { error } = await supabase
          .from('ad_campaigns')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'ad_campaign.update',
          entityType: 'ad_campaigns',
          entityId: form.id,
          summary: `Updated interactive ad campaign "${payload.title}" (${payload.placement})`,
        });
        notify('success', `Saved "${payload.title}" — synced to live public placements.`);
      } else {
        const { data, error } = await supabase
          .from('ad_campaigns')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        setPreviewAdId(data.id);
        await logAudit(actor, {
          action: 'ad_campaign.create',
          entityType: 'ad_campaigns',
          entityId: data.id,
          summary: `Created interactive ad campaign "${payload.title}" (${payload.placement})`,
        });
        notify('success', `Created campaign "${payload.title}".`);
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: AdRow) => {
    if (!canManageAds) {
      notify('error', 'You do not have permission to change campaign status.');
      return;
    }
    const nextVal = !row.is_active;
    const { error } = await supabase
      .from('ad_campaigns')
      .update({ is_active: nextVal })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'ad_campaign.toggle_active',
      entityType: 'ad_campaigns',
      entityId: row.id,
      summary: `${nextVal ? 'Activated' : 'Paused'} interactive ad "${row.title}"`,
    });
    notify('success', `"${row.title}" ${nextVal ? 'activated' : 'paused'} live.`);
    await loadData();
  };

  const handleBulkToggleActive = async (
    rows: AdRow[],
    isActive: boolean,
    clearSelection: () => void
  ) => {
    if (!canManageAds) {
      notify('error', 'You do not have permission to modify ad campaigns.');
      return;
    }
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return;
    const { error } = await supabase
      .from('ad_campaigns')
      .update({ is_active: isActive })
      .in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: isActive ? 'ad_campaigns.bulk_activate' : 'ad_campaigns.bulk_pause',
      entityType: 'ad_campaigns',
      summary: `${isActive ? 'Activated' : 'Paused'} ${ids.length} ad campaign(s)`,
      metadata: { count: ids.length, is_active: isActive, ad_ids: ids },
    });
    notify('success', `${isActive ? 'Activated' : 'Paused'} ${ids.length} campaign(s).`);
    clearSelection();
    await loadData();
  };

  const handleDelete = async () => {
    if (!canManageAds) {
      notify('error', 'You do not have permission to delete ad campaigns.');
      return;
    }
    if (!deleteTarget || deleteTarget.rows.length === 0) return;
    setDeleting(true);
    try {
      const ids = deleteTarget.rows.map((r) => r.id);
      const { data: deleted, error } = await supabase
        .from('ad_campaigns')
        .delete()
        .in('id', ids)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        throw new Error(
          'No ad campaigns were deleted. Your role may lack permission or the record was already removed.'
        );
      }
      const deletedIds = deleted.map((d) => d.id);
      const isBulk = deletedIds.length > 1;
      await logAudit(actor, {
        action: isBulk ? 'ad_campaigns.bulk_delete' : 'ad_campaign.delete',
        entityType: 'ad_campaigns',
        entityId: isBulk ? null : deletedIds[0],
        summary: isBulk
          ? `Deleted ${deletedIds.length} ad campaign(s)`
          : `Deleted ad campaign "${deleteTarget.rows[0].title}"`,
        metadata: { count: deletedIds.length, ad_ids: deletedIds },
      });
      notify(
        'success',
        isBulk
          ? `Deleted ${deletedIds.length} campaign(s).`
          : `Deleted "${deleteTarget.rows[0].title}".`
      );
      deleteTarget.clearSelection?.();
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<AdRow>[] = [
    {
      key: 'title',
      label: 'Campaign',
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="max-w-[210px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={row.title}>
            {row.title}
          </p>
          <p className="text-xs text-slate-600 truncate" title={row.headline}>
            {row.headline}
          </p>
        </div>
      ),
    },
    {
      key: 'placement',
      label: 'Placement',
      sortable: true,
      className: 'px-3',
      render: (row) => <AdminStatusPill label={PLACEMENT_LABELS[row.placement]} tone="slate" />,
    },
    {
      key: 'is_active',
      label: 'State',
      sortable: true,
      className: 'px-3',
      exportValue: (row) => (row.is_active ? 'Live' : 'Paused'),
      render: (row) =>
        canManageAds ? (
          <button
            type="button"
            onClick={() => void toggleActive(row)}
            aria-label={`Toggle state for ${row.title} (currently ${row.is_active ? 'live' : 'paused'})`}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
              row.is_active
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${row.is_active ? 'bg-emerald-600' : 'bg-slate-400'}`}
              aria-hidden="true"
            />
            {row.is_active ? 'Live' : 'Paused'}
          </button>
        ) : (
          <AdminStatusPill
            label={row.is_active ? 'Live' : 'Paused'}
            tone={row.is_active ? 'emerald' : 'slate'}
            dot
          />
        ),
    },
    {
      key: 'impressions_count',
      label: 'Performance',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'px-3',
      sortValue: (row) => row.impressions_count,
      exportValue: (row) =>
        `${row.impressions_count} impr / ${row.clicks_count} clicks (${formatPercent(
          row.clicks_count,
          row.impressions_count
        )})`,
      render: (row) => (
        <div className="tabular-nums whitespace-nowrap">
          <p className="text-xs text-slate-700">
            <strong className="text-slate-900">{formatNumber(row.impressions_count)}</strong> impr ·{' '}
            <strong className="text-slate-900">{formatNumber(row.clicks_count)}</strong> clicks
          </p>
          <p className="text-xs font-semibold text-[#0C6460]">
            CTR {formatPercent(row.clicks_count, row.impressions_count)}
          </p>
        </div>
      ),
    },
    {
      key: 'ends_at',
      label: 'Schedule',
      sortable: true,
      className: 'px-3',
      render: (row) => (
        <div className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          <p>{row.starts_at ? formatDate(row.starts_at) : 'Now'}</p>
          <p className="text-slate-600">→ {row.ends_at ? formatDate(row.ends_at) : 'Ongoing'}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-3',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setPreviewAdId(row.id)}
            aria-label={`Preview placement for ${row.title}`}
            title="Preview placement"
            className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
              previewAd?.id === row.id
                ? 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/40'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {canManageAds && (
            <>
              <button
                type="button"
                onClick={() => openEdit(row)}
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget({ rows: [row] })}
                aria-label={`Delete ad campaign ${row.title}`}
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

  const bulkActions: BulkAction<AdRow>[] = [
    {
      label: 'Bulk Activate',
      variant: 'primary',
      icon: <PlayCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkToggleActive(rows, true, clear),
    },
    {
      label: 'Bulk Pause',
      variant: 'amber',
      icon: <PauseCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkToggleActive(rows, false, clear),
    },
    {
      label: 'Bulk Delete',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => {
        setDeleteTarget({ rows, clearSelection: clear });
      },
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Interactive Ads' },
        ]}
        eyebrow="Campaign Placements & Telemetry"
        title="Interactive Advertising & Placement Manager"
        description="Manage public announcement bars, hero spotlights, inline banners, slide-in cards, and modal offers with live impression and click-through metrics."
        badge={
          canManageAds ? (
            <AdminStatusPill label="Realtime Frontend Sync" tone="emerald" dot />
          ) : (
            <AdminStatusPill label="Read-Only Access" tone="slate" />
          )
        }
        actions={
          canManageAds ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              New Ad Campaign
            </button>
          ) : undefined
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Ad campaign performance metrics">
        <AdminKpiCard
          label="Active Campaigns"
          value={formatNumber(kpis.activeCount)}
          hint={`${formatNumber(kpis.pausedCount)} paused · ${formatNumber(ads.length)} total`}
          icon={<Megaphone className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Total Impressions"
          value={formatNumber(kpis.totalImpressions)}
          hint="Analytics-consented public views"
          icon={<Eye className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Total Clicks"
          value={formatNumber(kpis.totalClicks)}
          hint="Primary CTA & callback requests"
          icon={<MousePointerClick className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Blended Click-Through Rate"
          value={formatPercent(kpis.totalClicks, kpis.totalImpressions)}
          hint="Clicks divided by impressions"
          icon={<Percent className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Live Placement Visual Inspector Card */}
      {previewAd && (
        <AdminSectionCard
          title={`Live Placement Preview — ${PLACEMENT_LABELS[previewAd.placement]}`}
          description={`Previewing "${previewAd.title}" · Target routes: ${(previewAd.target_pages ?? ['*']).join(', ')}`}
          icon={<Eye className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`${fid}-prevsel`} className="visually-hidden">
                Select campaign to preview
              </label>
              <select
                id={`${fid}-prevsel`}
                value={previewAd.id}
                onChange={(e) => setPreviewAdId(e.target.value)}
                className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {ads.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({PLACEMENT_LABELS[a.placement]})
                  </option>
                ))}
              </select>
              {canManageAds && (
                <button
                  type="button"
                  onClick={() => openEdit(previewAd)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Edit Campaign
                </button>
              )}
            </div>
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs text-slate-600 tabular-nums">
              <div className="flex flex-wrap items-center gap-3">
                <AdminStatusPill
                  label={previewAd.is_active ? 'Live' : 'Paused'}
                  tone={previewAd.is_active ? 'emerald' : 'slate'}
                  dot
                />
                <span>
                  Impressions: <strong className="text-slate-900">{formatNumber(previewAd.impressions_count)}</strong>
                </span>
                <span>
                  Clicks: <strong className="text-slate-900">{formatNumber(previewAd.clicks_count)}</strong>
                </span>
                <span>
                  CTR:{' '}
                  <strong className="text-[#0C6460]">
                    {formatPercent(previewAd.clicks_count, previewAd.impressions_count)}
                  </strong>
                </span>
              </div>
              <span>Priority: {formatNumber(previewAd.priority)}</span>
            </div>
          }
        >
          <AdPlacementPreview
            placement={previewAd.placement}
            themeVariant={previewAd.theme_variant}
            headline={previewAd.headline}
            subheadline={previewAd.subheadline ?? ''}
            body={previewAd.body ?? ''}
            badgeText={previewAd.badge_text ?? ''}
            ctaLabel={previewAd.cta_label ?? 'Register Now'}
            imageUrl={previewAd.image_url ?? ''}
            countdownEnd={previewAd.countdown_end}
          />
        </AdminSectionCard>
      )}

      <AdminDataTable
        caption="Interactive Ad Campaigns"
        data={ads}
        columns={columns}
        getRowId={(r) => r.id}
        loading={loading}
        searchPlaceholder="Search campaign title, headline, placement…"
        searchAccessor={(r) =>
          `${r.title} ${r.headline} ${r.subheadline ?? ''} ${r.placement} ${r.badge_text ?? ''}`
        }
        filters={[
          {
            key: 'placement',
            label: 'Placement',
            options: Object.entries(PLACEMENT_LABELS).map(([value, label]) => ({ value, label })),
            predicate: (r, v) => r.placement === v,
          },
          {
            key: 'theme',
            label: 'Theme',
            options: [
              { value: 'emerald', label: 'Emerald' },
              { value: 'gold', label: 'Gold' },
              { value: 'slate', label: 'Slate' },
              { value: 'urgent', label: 'Urgent' },
            ],
            predicate: (r, v) => r.theme_variant === v,
          },
          {
            key: 'active',
            label: 'Status',
            options: [
              { value: 'active', label: 'Live' },
              { value: 'paused', label: 'Paused' },
            ],
            predicate: (r, v) => (v === 'active' ? r.is_active : !r.is_active),
          },
        ]}
        dateAccessor={(r) => r.created_at}
        dateFilterLabel="Created"
        enableSelection={canManageAds}
        defaultSortKey="impressions_count"
        defaultSortDir="desc"
        csvFilename="tsl-ad-campaigns.csv"
        bulkActions={canManageAds ? bulkActions : undefined}
      />

      {/* CREATE / EDIT CAMPAIGN DIALOG WITH LIVE PLACEMENT PREVIEW */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Campaign: ${form.title}` : 'Create Interactive Ad Campaign'}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="ad-campaign-form"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : 'Save & Sync Live'}
            </button>
          </>
        }
      >
        <div className="space-y-6">
          {/* Faithful Live Placement Preview */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Live Placement Preview ({PLACEMENT_LABELS[form.placement]})
              </p>
              <span className="text-xs text-slate-500 capitalize">
                Theme: {form.theme_variant}
              </span>
            </div>
            <AdPlacementPreview
              placement={form.placement}
              themeVariant={form.theme_variant}
              headline={form.headline || 'Campaign headline preview…'}
              subheadline={form.subheadline}
              body={form.body}
              badgeText={form.badge_text}
              ctaLabel={form.cta_label || 'Register Now'}
              imageUrl={form.image_url}
              countdownEnd={fromLocalDateTimeInput(form.countdown_end)}
            />
          </div>

          <form id="ad-campaign-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-title`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Internal Campaign Title
                </label>
                <input
                  id={`${fid}-title`}
                  type="text"
                  required
                  autoComplete="off"
                  value={form.title}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) => ({
                      ...p,
                      title: val,
                      slug: slugTouched ? p.slug : slugify(val),
                    }));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-slug`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Slug
                </label>
                <input
                  id={`${fid}-slug`}
                  type="text"
                  required
                  spellCheck={false}
                  autoComplete="off"
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setForm((p) => ({ ...p, slug: e.target.value }));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-place`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Placement Slot
                </label>
                <select
                  id={`${fid}-place`}
                  value={form.placement}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, placement: e.target.value as AdPlacement }))
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {Object.entries(PLACEMENT_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-head`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Public Headline
                </label>
                <input
                  id={`${fid}-head`}
                  type="text"
                  required
                  autoComplete="off"
                  value={form.headline}
                  onChange={(e) => setForm((p) => ({ ...p, headline: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-sub`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Subheadline
                </label>
                <input
                  id={`${fid}-sub`}
                  type="text"
                  autoComplete="off"
                  value={form.subheadline}
                  onChange={(e) => setForm((p) => ({ ...p, subheadline: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-badge`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Badge Pill Text
                </label>
                <input
                  id={`${fid}-badge`}
                  type="text"
                  autoComplete="off"
                  value={form.badge_text}
                  onChange={(e) => setForm((p) => ({ ...p, badge_text: e.target.value }))}
                  placeholder="Early Bird GHS 5,000…"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-theme`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Theme Variant
                </label>
                <select
                  id={`${fid}-theme`}
                  value={form.theme_variant}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, theme_variant: e.target.value as AdThemeVariant }))
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="emerald">Emerald (TSL Corporate)</option>
                  <option value="gold">Institutional Gold</option>
                  <option value="slate">Executive Slate</option>
                  <option value="urgent">Urgent Deadline</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-ctal`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  CTA Button Label
                </label>
                <input
                  id={`${fid}-ctal`}
                  type="text"
                  autoComplete="off"
                  value={form.cta_label}
                  onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-ctau`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  CTA Destination URL
                </label>
                <input
                  id={`${fid}-ctau`}
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={form.cta_url}
                  onChange={(e) => setForm((p) => ({ ...p, cta_url: e.target.value }))}
                  placeholder="/events/ifrs-s1-s2-preparers-workshop-dec-2026"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-ev`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Linked Event (Optional)
                </label>
                <select
                  id={`${fid}-ev`}
                  value={form.event_id}
                  onChange={(e) => {
                    const id = e.target.value;
                    const ev = events.find((x) => x.id === id);
                    setForm((p) => ({
                      ...p,
                      event_id: id,
                      cta_url: ev ? `/events/${ev.slug}` : p.cta_url,
                    }));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="">No linked event</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-pages`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Pages (comma-separated, `*` for all)
                </label>
                <input
                  id={`${fid}-pages`}
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={form.target_pages}
                  onChange={(e) => setForm((p) => ({ ...p, target_pages: e.target.value }))}
                  placeholder="*, /, /academy, /events"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-cd`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Countdown Deadline
                </label>
                <input
                  id={`${fid}-cd`}
                  type="datetime-local"
                  value={form.countdown_end}
                  onChange={(e) => setForm((p) => ({ ...p, countdown_end: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-st`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Starts At
                </label>
                <input
                  id={`${fid}-st`}
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => setForm((p) => ({ ...p, starts_at: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-en`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Ends At
                </label>
                <input
                  id={`${fid}-en`}
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm((p) => ({ ...p, ends_at: e.target.value }))}
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor={`${fid}-prio`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Priority (Lower First)
                </label>
                <input
                  id={`${fid}-prio`}
                  type="number"
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`${fid}-body`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Body Copy (for Cards / Modals)
              </label>
              <textarea
                id={`${fid}-body`}
                rows={2}
                value={form.body}
                onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <AdminImageUploader
              label="Ad Campaign Image (Optional)"
              value={form.image_url}
              onChange={(url) => setForm((p) => ({ ...p, image_url: url }))}
              folder="ads"
              aspectHint="poster"
              hint="Displayed uncropped in Slide-In Cards and Modal Offers. Uploaded files are converted to WebP."
              disabled={saving}
            />

            <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Campaign is active and visible on public routes
            </label>
          </form>
        </div>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={deleting}
        title={
          deleteTarget && deleteTarget.rows.length > 1
            ? `Delete ${deleteTarget.rows.length} Ad Campaigns`
            : 'Delete Ad Campaign'
        }
        message={
          deleteTarget
            ? deleteTarget.rows.length > 1
              ? `Permanently delete ${deleteTarget.rows.length} selected ad campaigns and their impression/click counters?`
              : `Permanently delete campaign "${deleteTarget.rows[0].title}" and its impression/click counters?`
            : ''
        }
        confirmLabel={
          deleteTarget && deleteTarget.rows.length > 1 ? 'Delete Selected' : 'Delete Campaign'
        }
      />
    </div>
  );
}

function AdPlacementPreview({
  placement,
  themeVariant,
  headline,
  subheadline,
  body,
  badgeText,
  ctaLabel,
  imageUrl,
  countdownEnd,
}: {
  placement: AdPlacement;
  themeVariant: AdThemeVariant;
  headline: string;
  subheadline: string;
  body: string;
  badgeText: string;
  ctaLabel: string;
  imageUrl: string;
  countdownEnd: string | null;
}) {
  const theme = PREVIEW_THEME_STYLES[themeVariant] ?? PREVIEW_THEME_STYLES.emerald;
  const countdownText = countdownEnd ? formatDate(countdownEnd, true) : null;

  if (placement === 'announcement_bar') {
    return (
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
        <div className={`px-4 py-3 ${theme.bar}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {badgeText && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/30 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
                  <Megaphone className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  {badgeText}
                </span>
              )}
              <span className="font-semibold text-white">{headline}</span>
              {subheadline && <span className="text-emerald-100/90">— {subheadline}</span>}
              {countdownText && (
                <span className="inline-flex items-center gap-1 rounded bg-black/30 px-2 py-0.5 font-mono text-[11px] text-amber-200 tabular-nums">
                  <Clock className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  {countdownText}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {ctaLabel && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[#024526]">
                  {ctaLabel}
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/30 px-2.5 py-1.5 text-xs font-semibold text-white">
                <PhoneCall className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                Callback
              </span>
              <X className="w-4 h-4 text-white/75" strokeWidth={1.75} aria-hidden="true" />
            </div>
          </div>
        </div>
        <div className="px-4 py-2 text-[11px] text-slate-500 bg-white">
          Public site header renders directly below this top announcement bar.
        </div>
      </div>
    );
  }

  if (placement === 'hero_spotlight') {
    return (
      <div className="rounded-xl bg-slate-100 border border-slate-200 p-4 sm:p-5 flex justify-center">
        <div className={`w-full max-w-xl rounded-2xl border p-5 shadow-sm ${theme.card}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {badgeText && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${theme.badge}`}
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                {badgeText}
              </span>
            )}
            {countdownText && (
              <span className="inline-flex items-center gap-1 rounded bg-[#EFFDFC] px-2 py-1 font-mono text-xs font-semibold text-[#024526] border border-[#0C6460]/20 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                Ends {countdownText}
              </span>
            )}
          </div>
          <p className="mt-3 text-lg font-bold text-slate-900">{headline}</p>
          {subheadline && <p className="mt-1 text-sm font-semibold text-[#0C6460]">{subheadline}</p>}
          {body && <p className="mt-2 text-sm text-slate-600 leading-relaxed">{body}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {ctaLabel && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${theme.button}`}
              >
                {ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${theme.subtleBtn}`}
            >
              <PhoneCall className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Request Callback
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (placement === 'inline_banner') {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#0C6460]/30 bg-gradient-to-r from-[#024526] via-[#064e3b] to-[#0C6460] p-6 text-white shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              {badgeText && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-200">
                  <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {badgeText}
                </span>
              )}
              {countdownText && (
                <span className="inline-flex items-center gap-1 rounded bg-black/30 px-2 py-0.5 font-mono text-xs text-white tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
                  {countdownText}
                </span>
              )}
            </div>
            <p className="text-xl sm:text-2xl font-bold text-white leading-snug">{headline}</p>
            {subheadline && <p className="text-sm font-medium text-emerald-100">{subheadline}</p>}
            {body && <p className="text-xs text-emerald-100/90 leading-relaxed">{body}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {ctaLabel && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#024526]">
                {ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white">
              <PhoneCall className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Request Callback
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (placement === 'slide_in_card') {
    return (
      <div className="rounded-xl bg-slate-100 border border-slate-200 p-4 sm:p-5 flex items-end justify-end min-h-[210px]">
        <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#0C6460]/30 bg-white shadow-md">
          <div className="flex items-center justify-between gap-2 bg-[#024526] px-4 py-2.5 text-white">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-200 truncate">
              <Megaphone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{badgeText || 'Featured Offer'}</span>
            </span>
            <X className="w-4 h-4 text-emerald-100 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="p-4 space-y-2.5">
            <div className="flex items-start gap-3">
              {imageUrl && (
                <div className="h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <img
                    src={imageUrl}
                    alt={headline}
                    width={64}
                    height={56}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 leading-snug">{headline}</p>
                {subheadline && (
                  <p className="mt-0.5 text-xs font-semibold text-[#0C6460]">{subheadline}</p>
                )}
              </div>
            </div>
            {body && <p className="text-xs text-slate-600 line-clamp-2">{body}</p>}
            {countdownText && (
              <p className="text-[11px] font-mono text-[#024526] bg-[#EFFDFC] inline-block px-2 py-0.5 rounded tabular-nums">
                Deadline: {countdownText}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {ctaLabel && (
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${theme.button}`}
                >
                  {ctaLabel}
                  <ArrowRight className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                <PhoneCall className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                Callback
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // modal_offer
  return (
    <div className="rounded-xl bg-slate-900/60 border border-slate-300 p-4 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl border border-slate-200">
        <div className="flex items-center justify-between bg-[#024526] px-5 py-3.5 text-white">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-200">
            {badgeText || 'Special Offer'}
          </span>
          <X className="w-4 h-4 text-emerald-100" strokeWidth={1.75} aria-hidden="true" />
        </div>
        {imageUrl && (
          <div className="flex items-center justify-center bg-slate-50 p-3 border-b border-slate-100">
            <img
              src={imageUrl}
              alt={headline}
              width={480}
              height={180}
              className="max-h-36 w-full object-contain"
            />
          </div>
        )}
        <div className="p-5 space-y-2.5">
          <p className="text-xl font-bold text-slate-900 leading-snug">{headline}</p>
          {subheadline && <p className="text-sm font-semibold text-[#0C6460]">{subheadline}</p>}
          {body && <p className="text-sm text-slate-600 leading-relaxed">{body}</p>}
          {countdownText && (
            <p className="inline-flex items-center gap-1.5 rounded bg-[#EFFDFC] px-2.5 py-1 font-mono text-xs font-semibold text-[#024526] border border-[#0C6460]/20 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
              Offer ends {countdownText}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {ctaLabel && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${theme.button}`}
              >
                {ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700">
              <PhoneCall className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Request Callback
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Json, TableRow } from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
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
  asStringArray,
  formatDate,
  formatNumber,
  logAudit,
  slugify,
} from '../../../components/admin/adminUtils';

type ServiceRow = TableRow<'services'>;

interface ServiceForm {
  id?: string;
  title: string;
  slug: string;
  category: string;
  standard_framework: string;
  target_audience: string;
  icon_name: string;
  cover_image_url: string;
  summary: string;
  description: string;
  deliverables: string[];
  sort_order: number;
  is_featured: boolean;
  is_published: boolean;
}

const EMPTY_FORM: ServiceForm = {
  title: '',
  slug: '',
  category: 'ESG Advisory',
  standard_framework: 'IFRS S1 & S2',
  target_audience: '',
  icon_name: 'ShieldCheck',
  cover_image_url: '',
  summary: '',
  description: '',
  deliverables: [],
  sort_order: 10,
  is_featured: false,
  is_published: true,
};

export function ServicesManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const canManage = isSuperAdmin || hasPermission('services.manage');
  const fid = useId();

  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [inspectRow, setInspectRow] = useState<ServiceRow | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [deliverableDraft, setDeliverableDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceRow | null>(null);
  const [bulkDeleteState, setBulkDeleteState] = useState<{
    rows: ServiceRow[];
    clear: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadServices = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('title', { ascending: true });
    if (error) notify('error', error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  const openCreate = () => {
    if (!canManage) {
      notify('error', 'Your account has read-only access to advisory services.');
      return;
    }
    setForm(EMPTY_FORM);
    setSlugTouched(false);
    setDeliverableDraft('');
    setModalOpen(true);
  };

  const openEdit = (row: ServiceRow) => {
    if (!canManage) {
      notify('error', 'Your account has read-only access to advisory services.');
      return;
    }
    setForm({
      id: row.id,
      title: row.title,
      slug: row.slug,
      category: row.category ?? '',
      standard_framework: row.standard_framework ?? '',
      target_audience: row.target_audience ?? '',
      icon_name: row.icon_name ?? '',
      cover_image_url: row.cover_image_url ?? '',
      summary: row.summary ?? '',
      description: row.description ?? '',
      deliverables: asStringArray(row.deliverables),
      sort_order: row.sort_order ?? 0,
      is_featured: row.is_featured,
      is_published: row.is_published,
    });
    setSlugTouched(true);
    setDeliverableDraft('');
    setModalOpen(true);
  };

  const addDeliverable = () => {
    const clean = deliverableDraft.trim();
    if (!clean) return;
    setForm((prev) => ({ ...prev, deliverables: [...prev.deliverables, clean] }));
    setDeliverableDraft('');
  };

  const removeDeliverable = (index: number) => {
    setForm((prev) => ({
      ...prev,
      deliverables: prev.deliverables.filter((_, idx) => idx !== index),
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'Your account has read-only access to services.');
      return;
    }
    if (!form.title.trim()) {
      notify('error', 'Service title is required.');
      return;
    }

    const finalSlug = (form.slug.trim() || slugify(form.title)).toLowerCase();
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        slug: finalSlug,
        category: form.category.trim() || null,
        standard_framework: form.standard_framework.trim() || null,
        target_audience: form.target_audience.trim() || null,
        icon_name: form.icon_name.trim() || null,
        cover_image_url: form.cover_image_url.trim() || null,
        summary: form.summary.trim() || null,
        description: form.description.trim() || null,
        deliverables: form.deliverables as unknown as Json,
        sort_order: Number(form.sort_order) || 0,
        is_featured: form.is_featured,
        is_published: form.is_published,
      };

      if (form.id) {
        const { error } = await supabase.from('services').update(payload).eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'service.update',
          entityType: 'services',
          entityId: form.id,
          summary: `Updated advisory service “${payload.title}”`,
        });
        notify('success', `Updated “${payload.title}”.`);
      } else {
        const { data, error } = await supabase
          .from('services')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'service.create',
          entityType: 'services',
          entityId: data.id,
          summary: `Created advisory service “${payload.title}”`,
        });
        notify('success', `Created service “${payload.title}”.`);
      }

      setModalOpen(false);
      await loadServices();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (row: ServiceRow, field: 'is_published' | 'is_featured') => {
    if (!canManage) return;
    const nextVal = !row[field];
    const patch =
      field === 'is_published' ? { is_published: nextVal } : { is_featured: nextVal };
    const { error } = await supabase.from('services').update(patch).eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `service.toggle_${field}`,
      entityType: 'services',
      entityId: row.id,
      summary: `Set ${field}=${String(nextVal)} on service “${row.title}”`,
    });
    notify(
      'success',
      field === 'is_published'
        ? `Service “${row.title}” ${nextVal ? 'published' : 'moved to draft'}.`
        : `Service “${row.title}” ${nextVal ? 'marked as featured' : 'removed from featured'}.`
    );
    await loadServices();
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      const { data: deletedRows, error } = await supabase
        .from('services')
        .delete()
        .eq('id', deleteTarget.id)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No service was deleted. Your account may lack permission to delete advisory services.'
        );
      }
      await logAudit(actor, {
        action: 'service.delete',
        entityType: 'services',
        entityId: deleteTarget.id,
        summary: `Deleted advisory service “${deleteTarget.title}”`,
      });
      notify('success', `Deleted “${deleteTarget.title}”.`);
      setDeleteTarget(null);
      await loadServices();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!bulkDeleteState || !canManage) return;
    setDeleting(true);
    try {
      const ids = bulkDeleteState.rows.map((r) => r.id);
      const { data: deletedRows, error } = await supabase
        .from('services')
        .delete()
        .in('id', ids)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No services were deleted. Your account may lack permission to delete advisory services.'
        );
      }
      const deletedIds = deletedRows.map((r) => r.id);
      await logAudit(actor, {
        action: 'service.bulk_delete',
        entityType: 'services',
        summary: `Deleted ${deletedIds.length} advisory service(s)`,
        metadata: { count: deletedIds.length, ids: deletedIds },
      });
      notify(
        'success',
        `Deleted ${deletedIds.length} advisory service${deletedIds.length === 1 ? '' : 's'}.`
      );
      bulkDeleteState.clear();
      setBulkDeleteState(null);
      await loadServices();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const stats = useMemo(() => {
    const published = rows.filter((r) => r.is_published).length;
    const featured = rows.filter((r) => r.is_featured).length;
    const frameworks = new Set(rows.map((r) => r.standard_framework).filter(Boolean)).size;
    const categories = Array.from(new Set(rows.map((r) => r.category).filter(Boolean) as string[]));
    return { published, featured, frameworks, categories };
  }, [rows]);

  const columns: TableColumn<ServiceRow>[] = [
    {
      key: 'title',
      label: 'Service',
      sortable: true,
      isRowHeader: true,
      render: (row) => (
        <div className="flex items-center gap-2.5 max-w-[215px] min-w-0">
          {row.cover_image_url && (
            <img
              src={row.cover_image_url}
              alt=""
              width={40}
              height={32}
              loading="lazy"
              className="w-10 h-8 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
            />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={row.title}>
              {row.title}
            </p>
            <p className="text-xs font-mono text-slate-600 truncate" translate="no">
              /{row.slug}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Practice & Framework',
      sortable: true,
      exportValue: (row) =>
        `${row.category || 'General'} | ${row.standard_framework || '—'} | ${asStringArray(row.deliverables).length} deliverables`,
      render: (row) => (
        <div className="max-w-[185px] min-w-0 space-y-1">
          <AdminStatusPill label={row.category || 'General'} tone="slate" />
          <p
            className="text-xs text-slate-600 truncate tabular-nums"
            title={row.standard_framework || undefined}
          >
            {row.standard_framework || 'General Advisory'} ·{' '}
            {formatNumber(asStringArray(row.deliverables).length)} items
          </p>
        </div>
      ),
    },
    {
      key: 'is_featured',
      label: 'Featured',
      sortable: true,
      align: 'center',
      exportValue: (row) => (row.is_featured ? 'Yes' : 'No'),
      render: (row) => (
        <button
          type="button"
          disabled={!canManage}
          onClick={() => void handleToggle(row, 'is_featured')}
          aria-label={row.is_featured ? `Remove featured from ${row.title}` : `Feature ${row.title}`}
          className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            row.is_featured
              ? 'text-[#B45309] bg-amber-50 hover:bg-amber-100'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Star
            className="w-4 h-4"
            strokeWidth={1.75}
            fill={row.is_featured ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      ),
    },
    {
      key: 'is_published',
      label: 'Status',
      sortable: true,
      exportValue: (row) => (row.is_published ? 'Published' : 'Draft'),
      render: (row) => (
        <button
          type="button"
          disabled={!canManage}
          onClick={() => void handleToggle(row, 'is_published')}
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            row.is_published
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
          }`}
        >
          {row.is_published ? (
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          {row.is_published ? 'Published' : 'Draft'}
        </button>
      ),
    },
    {
      key: 'updated_at',
      label: 'Updated',
      sortable: true,
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate-600 whitespace-nowrap">{formatDate(row.updated_at)}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setInspectRow(row)}
            aria-label={`Inspect service ${row.title}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openEdit(row)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`Delete service ${row.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const bulkActions: BulkAction<ServiceRow>[] = canManage
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((s) => s.id);
            const { error } = await supabase
              .from('services')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'service.bulk_publish',
              entityType: 'services',
              summary: `Published ${ids.length} advisory service(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Published ${ids.length} service${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadServices();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((s) => s.id);
            const { error } = await supabase
              .from('services')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'service.bulk_unpublish',
              entityType: 'services',
              summary: `Unpublished ${ids.length} advisory service(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Unpublished ${ids.length} service${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadServices();
          },
        },
        {
          label: 'Toggle Featured',
          variant: 'amber',
          icon: <Star className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((s) => s.id);
            const nextFeatured = !selected.every((s) => s.is_featured);
            const { error } = await supabase
              .from('services')
              .update({ is_featured: nextFeatured })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'service.bulk_toggle_featured',
              entityType: 'services',
              summary: `${nextFeatured ? 'Featured' : 'Unfeatured'} ${ids.length} advisory service(s)`,
              metadata: { count: ids.length, is_featured: nextFeatured, ids },
            });
            notify(
              'success',
              `${nextFeatured ? 'Marked' : 'Removed'} ${ids.length} service${ids.length === 1 ? '' : 's'} ${nextFeatured ? 'as featured' : 'from featured'}.`
            );
            clear();
            await loadServices();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) => {
            setBulkDeleteState({ rows: selected, clear });
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Services & Practice Areas"
        title="Advisory Services"
        description="Maintain ESG advisory, IFRS S1 and S2 readiness, GHG inventory preparation, and ISSA 5000 assurance engagements published on the site."
        breadcrumbs={[{ label: 'Overview', to: '/admin' }, { label: 'Advisory Services' }]}
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadServices()}
              disabled={loading}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New Service
              </button>
            )}
          </>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Advisory services metrics">
        <AdminKpiCard
          label="Total Services"
          value={formatNumber(rows.length)}
          hint={`${formatNumber(stats.categories.length)} practice categories`}
          icon={<Briefcase className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Published"
          value={formatNumber(stats.published)}
          hint={`${formatNumber(rows.length - stats.published)} in draft`}
          icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
        <AdminKpiCard
          label="Featured"
          value={formatNumber(stats.featured)}
          hint="Highlighted on homepage"
          icon={<Star className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="amber"
          loading={loading}
        />
        <AdminKpiCard
          label="Standards Covered"
          value={formatNumber(stats.frameworks)}
          hint="Distinct reporting frameworks"
          icon={<FileCheck2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
      </AdminKpiGrid>

      <AdminSectionCard
        title="Advisory Practice Catalogue"
        description="Inspect deliverables, update standards references, toggle featured visibility, or run bulk actions."
        icon={<Briefcase className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
      >
        <AdminDataTable
          caption="TSL Sustainability Advisory Services"
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          loading={loading}
          searchPlaceholder="Search title, framework, category, summary…"
          searchAccessor={(r) =>
            `${r.title} ${r.slug} ${r.category ?? ''} ${r.standard_framework ?? ''} ${r.summary ?? ''} ${r.target_audience ?? ''}`
          }
          filters={[
            {
              key: 'category',
              label: 'Category',
              options: stats.categories.map((c) => ({ value: c, label: c })),
              predicate: (r, v) => r.category === v,
            },
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'published', label: 'Published' },
                { value: 'draft', label: 'Draft' },
                { value: 'featured', label: 'Featured' },
              ],
              predicate: (r, v) =>
                v === 'published'
                  ? r.is_published
                  : v === 'draft'
                    ? !r.is_published
                    : r.is_featured,
            },
          ]}
          dateAccessor={(r) => r.updated_at}
          dateFilterLabel="Updated"
          defaultSortKey="title"
          defaultSortDir="asc"
          csvFilename="tsl-services.csv"
          bulkActions={bulkActions}
        />
      </AdminSectionCard>

      {/* SERVICE DETAIL INSPECTION DIALOG */}
      <AdminDialog
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        title={inspectRow?.title ?? 'Advisory Service Detail'}
        description={inspectRow ? `/${inspectRow.slug}` : undefined}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setInspectRow(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
            {inspectRow && canManage && (
              <button
                type="button"
                onClick={() => {
                  const target = inspectRow;
                  setInspectRow(null);
                  openEdit(target);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Edit Service
              </button>
            )}
          </>
        }
      >
        {inspectRow && (
          <div className="space-y-4 text-sm">
            {inspectRow.cover_image_url && (
              <img
                src={inspectRow.cover_image_url}
                alt={inspectRow.title}
                width={640}
                height={240}
                className="w-full h-44 object-cover rounded-xl border border-slate-200 bg-slate-100"
              />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <AdminStatusPill label={inspectRow.category || 'General'} tone="teal" />
              {inspectRow.standard_framework && (
                <AdminStatusPill label={inspectRow.standard_framework} tone="forest" />
              )}
              <AdminStatusPill
                label={inspectRow.is_published ? 'Published' : 'Draft'}
                tone={inspectRow.is_published ? 'emerald' : 'slate'}
                dot
              />
              {inspectRow.is_featured && <AdminStatusPill label="Featured" tone="amber" dot />}
            </div>

            {inspectRow.target_audience && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Target Audience
                </p>
                <p className="text-slate-900 mt-0.5">{inspectRow.target_audience}</p>
              </div>
            )}

            {inspectRow.summary && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">
                  Executive Summary
                </p>
                <p className="text-slate-800 leading-relaxed">{inspectRow.summary}</p>
              </div>
            )}

            {inspectRow.description && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">
                  Scope &amp; Methodology
                </p>
                <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                  {inspectRow.description}
                </p>
              </div>
            )}

            {asStringArray(inspectRow.deliverables).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Deliverables ({formatNumber(asStringArray(inspectRow.deliverables).length)})
                </p>
                <ul role="list" className="space-y-1.5">
                  {asStringArray(inspectRow.deliverables).map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="flex items-start gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                    >
                      <span className="font-mono text-xs font-semibold text-[#0C6460] tabular-nums pt-0.5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </AdminDialog>

      {/* CREATE / EDIT SERVICE DIALOG */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Service: ${form.title}` : 'Create Advisory Service'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            {canManage && (
              <button
                type="submit"
                form="service-form"
                disabled={saving}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {saving ? 'Saving…' : 'Save Service'}
              </button>
            )}
          </>
        }
      >
        <form id="service-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-title`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Service Title
              </label>
              <input
                id={`${fid}-title`}
                type="text"
                required
                value={form.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setForm((p) => ({
                    ...p,
                    title: nextTitle,
                    slug: slugTouched ? p.slug : slugify(nextTitle),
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
                URL Slug
              </label>
              <input
                id={`${fid}-slug`}
                type="text"
                required
                spellCheck={false}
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
                htmlFor={`${fid}-cat`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Category
              </label>
              <input
                id={`${fid}-cat`}
                type="text"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="ESG Advisory, Assurance, Carbon Accounting…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-fw`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Standards &amp; Frameworks
              </label>
              <input
                id={`${fid}-fw`}
                type="text"
                value={form.standard_framework}
                onChange={(e) => setForm((p) => ({ ...p, standard_framework: e.target.value }))}
                placeholder="IFRS S1 & S2, GHG Protocol, ISSA 5000, GRI…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-aud`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Target Audience
              </label>
              <input
                id={`${fid}-aud`}
                type="text"
                value={form.target_audience}
                onChange={(e) => setForm((p) => ({ ...p, target_audience: e.target.value }))}
                placeholder="Listed entities, SPIEs, financial institutions…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-order`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sort Order
              </label>
              <input
                id={`${fid}-order`}
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm((p) => ({ ...p, sort_order: Number(e.target.value) }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div className="sm:col-span-2">
              <AdminImageUploader
                label="Service Cover Image"
                value={form.cover_image_url}
                onChange={(url) => setForm((p) => ({ ...p, cover_image_url: url }))}
                folder="services"
                aspectHint="photo"
                disabled={!canManage}
                hint="Converted automatically to WebP and stored in Supabase Storage (tsl-media/services)."
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fid}-sum`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Executive Summary
            </label>
            <textarea
              id={`${fid}-sum`}
              rows={2}
              value={form.summary}
              onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <div>
            <label
              htmlFor={`${fid}-desc`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Full Service Description
            </label>
            <textarea
              id={`${fid}-desc`}
              rows={4}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {/* Deliverables List Editor */}
          <div>
            <label
              htmlFor={`${fid}-deliv`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Engagement Deliverables
            </label>
            <div className="flex gap-2">
              <input
                id={`${fid}-deliv`}
                type="text"
                value={deliverableDraft}
                onChange={(e) => setDeliverableDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDeliverable();
                  }
                }}
                placeholder="Add a deliverable and press Enter…"
                className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
              <button
                type="button"
                onClick={addDeliverable}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                Add Item
              </button>
            </div>
            {form.deliverables.length > 0 && (
              <ul role="list" className="mt-2.5 space-y-1.5">
                {form.deliverables.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <span className="truncate">{item}</span>
                    <button
                      type="button"
                      onClick={() => removeDeliverable(idx)}
                      aria-label={`Remove deliverable ${item}`}
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 hover:text-red-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-slate-200">
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Published on live website
            </label>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={(e) => setForm((p) => ({ ...p, is_featured: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Featured on homepage
            </label>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={deleting}
        title="Delete Service"
        message={`Delete advisory service “${deleteTarget?.title}”? This action cannot be undone.`}
        confirmLabel="Delete Service"
      />

      <ConfirmDialog
        open={Boolean(bulkDeleteState)}
        onClose={() => setBulkDeleteState(null)}
        onConfirm={handleBulkDelete}
        busy={deleting}
        title="Delete Selected Services"
        message={`Permanently delete ${bulkDeleteState?.rows.length ?? 0} selected advisory service(s)? This action cannot be undone.`}
        confirmLabel="Delete Selected"
      />
    </div>
  );
}

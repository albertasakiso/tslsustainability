import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { DeliveryMode, Json, TableRow } from '../../../lib/database.types';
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
  formatCurrency,
  formatDate,
  formatNumber,
  logAudit,
  slugify,
} from '../../../components/admin/adminUtils';

type ProgramRow = TableRow<'academy_programs'>;

interface CurriculumModule {
  title: string;
  duration: string;
  topics: string;
}

interface FacilitatorItem {
  name: string;
  role: string;
}

interface ProgramForm {
  id?: string;
  code: string;
  title: string;
  slug: string;
  subtitle: string;
  category: string;
  delivery_mode: DeliveryMode;
  duration_label: string;
  target_audience: string;
  standard_fee: string;
  currency: string;
  cpd_credits: string;
  brochure_url: string;
  cover_image_url: string;
  summary: string;
  overview: string;
  curriculum: CurriculumModule[];
  learning_outcomes: string[];
  facilitators: FacilitatorItem[];
  sort_order: number;
  is_featured: boolean;
  is_published: boolean;
}

const EMPTY_FORM: ProgramForm = {
  code: '',
  title: '',
  slug: '',
  subtitle: '',
  category: 'IFRS Sustainability Reporting',
  delivery_mode: 'hybrid',
  duration_label: '2 Days',
  target_audience: '',
  standard_fee: '',
  currency: 'GHS',
  cpd_credits: '',
  brochure_url: '',
  cover_image_url: '',
  summary: '',
  overview: '',
  curriculum: [],
  learning_outcomes: [],
  facilitators: [],
  sort_order: 10,
  is_featured: false,
  is_published: true,
};

function parseCurriculum(raw: Json): CurriculumModule[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const topics = Array.isArray(rec.topics)
        ? rec.topics.map(String).join(', ')
        : String(rec.topics ?? rec.description ?? '');
      return {
        title: String(rec.title ?? rec.module ?? ''),
        duration: String(rec.duration ?? ''),
        topics,
      };
    }
    return { title: String(item), duration: '', topics: '' };
  });
}

function parseFacilitators(raw: Json): FacilitatorItem[] {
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

const DELIVERY_LABELS: Record<DeliveryMode, string> = {
  in_person: 'In-Person',
  virtual: 'Virtual',
  hybrid: 'Hybrid',
};

export function AcademyManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const canManage = isSuperAdmin || hasPermission('academy.manage');
  const fid = useId();

  const [rows, setRows] = useState<ProgramRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [inspectRow, setInspectRow] = useState<ProgramRow | null>(null);
  const [form, setForm] = useState<ProgramForm>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [outcomeDraft, setOutcomeDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProgramRow | null>(null);
  const [bulkDeleteState, setBulkDeleteState] = useState<{
    rows: ProgramRow[];
    clear: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadPrograms = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('academy_programs')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('title', { ascending: true });
    if (error) notify('error', error.message);
    else setRows(data ?? []);
    setLoading(false);
  }, [notify]);

  useEffect(() => {
    void loadPrograms();
  }, [loadPrograms]);

  const openCreate = () => {
    if (!canManage) {
      notify('error', 'Your account has read-only access to TSL Academy programmes.');
      return;
    }
    setForm(EMPTY_FORM);
    setSlugTouched(false);
    setOutcomeDraft('');
    setModalOpen(true);
  };

  const openEdit = (row: ProgramRow) => {
    if (!canManage) {
      notify('error', 'Your account has read-only access to TSL Academy programmes.');
      return;
    }
    setForm({
      id: row.id,
      code: row.code ?? '',
      title: row.title,
      slug: row.slug,
      subtitle: row.subtitle ?? '',
      category: row.category ?? '',
      delivery_mode: row.delivery_mode,
      duration_label: row.duration_label ?? '',
      target_audience: row.target_audience ?? '',
      standard_fee:
        row.standard_fee !== null && row.standard_fee !== undefined ? String(row.standard_fee) : '',
      currency: row.currency || 'GHS',
      cpd_credits: row.cpd_credits ?? '',
      brochure_url: row.brochure_url ?? '',
      cover_image_url: row.cover_image_url ?? '',
      summary: row.summary ?? '',
      overview: row.overview ?? '',
      curriculum: parseCurriculum(row.curriculum),
      learning_outcomes: asStringArray(row.learning_outcomes),
      facilitators: parseFacilitators(row.facilitators),
      sort_order: row.sort_order ?? 0,
      is_featured: row.is_featured,
      is_published: row.is_published,
    });
    setSlugTouched(true);
    setOutcomeDraft('');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'Your account has read-only access to Academy programmes.');
      return;
    }
    if (!form.title.trim()) {
      notify('error', 'Program title is required.');
      return;
    }

    setSaving(true);
    try {
      const curriculumJson = form.curriculum
        .filter((m) => m.title.trim())
        .map((m) => ({
          title: m.title.trim(),
          duration: m.duration.trim(),
          topics: m.topics
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }));

      const facilitatorsJson = form.facilitators
        .filter((f) => f.name.trim())
        .map((f) => ({ name: f.name.trim(), role: f.role.trim() }));

      const feeNum = form.standard_fee.trim() ? Number(form.standard_fee) : null;
      const payload = {
        code: form.code.trim() || null,
        title: form.title.trim(),
        slug: (form.slug.trim() || slugify(form.title)).toLowerCase(),
        subtitle: form.subtitle.trim() || null,
        category: form.category.trim() || null,
        delivery_mode: form.delivery_mode,
        duration_label: form.duration_label.trim() || null,
        target_audience: form.target_audience.trim() || null,
        standard_fee: feeNum !== null && Number.isFinite(feeNum) ? feeNum : null,
        currency: form.currency.trim().toUpperCase() || 'GHS',
        cpd_credits: form.cpd_credits.trim() || null,
        brochure_url: form.brochure_url.trim() || null,
        cover_image_url: form.cover_image_url.trim() || null,
        summary: form.summary.trim() || null,
        overview: form.overview.trim() || null,
        curriculum: curriculumJson as unknown as Json,
        learning_outcomes: form.learning_outcomes as unknown as Json,
        facilitators: facilitatorsJson as unknown as Json,
        sort_order: Number(form.sort_order) || 0,
        is_featured: form.is_featured,
        is_published: form.is_published,
      };

      if (form.id) {
        const { error } = await supabase
          .from('academy_programs')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'academy_program.update',
          entityType: 'academy_programs',
          entityId: form.id,
          summary: `Updated TSL Academy program “${payload.title}”`,
        });
        notify('success', `Saved program “${payload.title}”.`);
      } else {
        const { data, error } = await supabase
          .from('academy_programs')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'academy_program.create',
          entityType: 'academy_programs',
          entityId: data.id,
          summary: `Created TSL Academy program “${payload.title}”`,
        });
        notify('success', `Created program “${payload.title}”.`);
      }

      setModalOpen(false);
      await loadPrograms();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save program.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (row: ProgramRow, field: 'is_published' | 'is_featured') => {
    if (!canManage) return;
    const nextVal = !row[field];
    const patch =
      field === 'is_published' ? { is_published: nextVal } : { is_featured: nextVal };
    const { error } = await supabase.from('academy_programs').update(patch).eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `academy_program.toggle_${field}`,
      entityType: 'academy_programs',
      entityId: row.id,
      summary: `Set ${field}=${String(nextVal)} on TSL Academy program “${row.title}”`,
    });
    notify(
      'success',
      field === 'is_published'
        ? `Program “${row.title}” ${nextVal ? 'published' : 'moved to draft'}.`
        : `Program “${row.title}” ${nextVal ? 'marked as featured' : 'removed from featured'}.`
    );
    await loadPrograms();
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      const { data: deletedRows, error } = await supabase
        .from('academy_programs')
        .delete()
        .eq('id', deleteTarget.id)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No programme was deleted. Your account may lack permission to delete Academy programmes.'
        );
      }
      await logAudit(actor, {
        action: 'academy_program.delete',
        entityType: 'academy_programs',
        entityId: deleteTarget.id,
        summary: `Deleted TSL Academy program “${deleteTarget.title}”`,
      });
      notify('success', `Deleted “${deleteTarget.title}”.`);
      setDeleteTarget(null);
      await loadPrograms();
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
        .from('academy_programs')
        .delete()
        .in('id', ids)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'No programmes were deleted. Your account may lack permission to delete Academy programmes.'
        );
      }
      const deletedIds = deletedRows.map((r) => r.id);
      await logAudit(actor, {
        action: 'academy_program.bulk_delete',
        entityType: 'academy_programs',
        summary: `Deleted ${deletedIds.length} TSL Academy program(s)`,
        metadata: { count: deletedIds.length, ids: deletedIds },
      });
      notify(
        'success',
        `Deleted ${deletedIds.length} Academy program${deletedIds.length === 1 ? '' : 's'}.`
      );
      bulkDeleteState.clear();
      setBulkDeleteState(null);
      await loadPrograms();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const stats = useMemo(() => {
    const published = rows.filter((r) => r.is_published).length;
    const featured = rows.filter((r) => r.is_featured).length;
    const hybrid = rows.filter((r) => r.delivery_mode === 'hybrid').length;
    const inPerson = rows.filter((r) => r.delivery_mode === 'in_person').length;
    const virtual = rows.filter((r) => r.delivery_mode === 'virtual').length;
    const categories = Array.from(new Set(rows.map((r) => r.category).filter(Boolean) as string[]));
    return { published, featured, hybrid, inPerson, virtual, categories };
  }, [rows]);

  const columns: TableColumn<ProgramRow>[] = [
    {
      key: 'title',
      label: 'Program',
      sortable: true,
      isRowHeader: true,
      exportValue: (row) => `${row.code ? `[${row.code}] ` : ''}${row.title}${row.cpd_credits ? ` (${row.cpd_credits})` : ''}`,
      render: (row) => (
        <div className="max-w-[200px] min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {row.code && (
              <span
                className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EFFDFC] text-[#0C6460] shrink-0"
                translate="no"
              >
                {row.code}
              </span>
            )}
            <p className="font-semibold text-slate-900 truncate" title={row.title}>
              {row.title}
            </p>
          </div>
          <p className="text-xs text-slate-600 mt-0.5 truncate">
            {row.duration_label || 'Flexible'}
            {row.cpd_credits ? ` · ${row.cpd_credits}` : row.category ? ` · ${row.category}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'delivery_mode',
      label: 'Delivery',
      sortable: true,
      className: 'px-2.5',
      exportValue: (row) => DELIVERY_LABELS[row.delivery_mode] ?? row.delivery_mode,
      render: (row) => (
        <AdminStatusPill
          label={DELIVERY_LABELS[row.delivery_mode] ?? row.delivery_mode}
          tone={row.delivery_mode === 'hybrid' ? 'teal' : row.delivery_mode === 'virtual' ? 'sky' : 'slate'}
        />
      ),
    },
    {
      key: 'standard_fee',
      label: 'Fee & Updated',
      sortable: true,
      numeric: true,
      align: 'right',
      className: 'px-2.5',
      exportValue: (row) =>
        `${row.standard_fee !== null ? `${row.currency} ${row.standard_fee}` : 'Custom Quote'} (Updated ${formatDate(row.updated_at)})`,
      render: (row) => (
        <div className="whitespace-nowrap">
          <p className="tabular-nums text-xs font-semibold text-slate-900">
            {row.standard_fee !== null
              ? formatCurrency(row.standard_fee, row.currency)
              : 'Custom Quote'}
          </p>
          <p className="text-[11px] text-slate-600 tabular-nums mt-0.5">
            {formatDate(row.updated_at)}
          </p>
        </div>
      ),
    },
    {
      key: 'is_featured',
      label: 'Featured',
      sortable: true,
      align: 'center',
      className: 'px-2',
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
      className: 'px-2.5',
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
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-2.5',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setInspectRow(row)}
            aria-label={`Inspect program ${row.title}`}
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
              aria-label={`Delete program ${row.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const bulkActions: BulkAction<ProgramRow>[] = canManage
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('academy_programs')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'academy_program.bulk_publish',
              entityType: 'academy_programs',
              summary: `Published ${ids.length} TSL Academy program(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Published ${ids.length} program${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadPrograms();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('academy_programs')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'academy_program.bulk_unpublish',
              entityType: 'academy_programs',
              summary: `Unpublished ${ids.length} TSL Academy program(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Unpublished ${ids.length} program${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadPrograms();
          },
        },
        {
          label: 'Toggle Featured',
          variant: 'amber',
          icon: <Star className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const nextFeatured = !selected.every((r) => r.is_featured);
            const { error } = await supabase
              .from('academy_programs')
              .update({ is_featured: nextFeatured })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'academy_program.bulk_toggle_featured',
              entityType: 'academy_programs',
              summary: `${nextFeatured ? 'Featured' : 'Unfeatured'} ${ids.length} TSL Academy program(s)`,
              metadata: { count: ids.length, is_featured: nextFeatured, ids },
            });
            notify(
              'success',
              `${nextFeatured ? 'Marked' : 'Removed'} ${ids.length} program${ids.length === 1 ? '' : 's'} ${nextFeatured ? 'as featured' : 'from featured'}.`
            );
            clear();
            await loadPrograms();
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
        eyebrow="Executive Education & ISSB Training"
        title="TSL Academy Programmes"
        description="Configure executive courses across In-Person, Virtual, and Hybrid delivery modes with structured curricula, CPD details, and faculty rosters."
        breadcrumbs={[{ label: 'Overview', to: '/admin' }, { label: 'TSL Academy' }]}
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadPrograms()}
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
                New Academy Program
              </button>
            )}
          </>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="TSL Academy programme metrics">
        <AdminKpiCard
          label="Total Programmes"
          value={formatNumber(rows.length)}
          hint={`${formatNumber(stats.categories.length)} curriculum tracks`}
          icon={<GraduationCap className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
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
          hint="Highlighted on Academy & Home"
          icon={<Star className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="amber"
          loading={loading}
        />
        <AdminKpiCard
          label="Hybrid Delivery"
          value={formatNumber(stats.hybrid)}
          hint={`${formatNumber(stats.inPerson)} In-Person · ${formatNumber(stats.virtual)} Virtual`}
          icon={<Layers className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
      </AdminKpiGrid>

      <AdminSectionCard
        title="Academy Course Catalogue"
        description="Review course syllabi, pricing, CPD credits, and run bulk publication or featured updates."
        icon={<GraduationCap className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
      >
        <AdminDataTable
          caption="TSL Academy Programs"
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          loading={loading}
          searchPlaceholder="Search code, title, category, summary…"
          searchAccessor={(r) =>
            `${r.code ?? ''} ${r.title} ${r.subtitle ?? ''} ${r.category ?? ''} ${r.summary ?? ''} ${r.cpd_credits ?? ''}`
          }
          filters={[
            {
              key: 'delivery',
              label: 'Delivery Mode',
              options: [
                { value: 'in_person', label: 'In-Person' },
                { value: 'virtual', label: 'Virtual' },
                { value: 'hybrid', label: 'Hybrid' },
              ],
              predicate: (r, v) => r.delivery_mode === v,
            },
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
          csvFilename="tsl-academy-programs.csv"
          bulkActions={bulkActions}
        />
      </AdminSectionCard>

      {/* PROGRAM DETAIL INSPECTION DIALOG */}
      <AdminDialog
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        title={inspectRow?.title ?? 'Program Details'}
        description={
          inspectRow
            ? `${inspectRow.code ? `${inspectRow.code} · ` : ''}${DELIVERY_LABELS[inspectRow.delivery_mode]} · ${inspectRow.duration_label || 'Flexible'}`
            : undefined
        }
        size="lg"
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
                Edit Program
              </button>
            )}
          </>
        }
      >
        {inspectRow && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Standard Fee
                </p>
                <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {inspectRow.standard_fee !== null
                    ? formatCurrency(inspectRow.standard_fee, inspectRow.currency)
                    : 'Custom Quote'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  CPD Accreditation
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {inspectRow.cpd_credits || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Brochure
                </p>
                {inspectRow.brochure_url ? (
                  <a
                    href={inspectRow.brochure_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] font-semibold text-[#0C6460] hover:underline"
                  >
                    Open PDF <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                ) : (
                  <p className="text-slate-600 mt-0.5">Not linked</p>
                )}
              </div>
            </div>

            {(inspectRow.summary || inspectRow.overview) && (
              <div className="space-y-2">
                {inspectRow.summary && <p className="font-medium text-slate-900">{inspectRow.summary}</p>}
                {inspectRow.overview && (
                  <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                    {inspectRow.overview}
                  </p>
                )}
              </div>
            )}

            {parseCurriculum(inspectRow.curriculum).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                  Curriculum Modules ({formatNumber(parseCurriculum(inspectRow.curriculum).length)})
                </p>
                <div className="space-y-2">
                  {parseCurriculum(inspectRow.curriculum).map((mod, i) => (
                    <div
                      key={`${mod.title}-${i}`}
                      className="p-3 bg-white border border-slate-200 rounded-lg"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{mod.title}</p>
                        {mod.duration && (
                          <span className="text-xs font-mono text-slate-600">{mod.duration}</span>
                        )}
                      </div>
                      {mod.topics && <p className="text-xs text-slate-600 mt-1">{mod.topics}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {asStringArray(inspectRow.learning_outcomes).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Learning Outcomes
                </p>
                <ul role="list" className="list-disc pl-5 space-y-1 text-slate-700">
                  {asStringArray(inspectRow.learning_outcomes).map((out, i) => (
                    <li key={`${out}-${i}`}>{out}</li>
                  ))}
                </ul>
              </div>
            )}

            {parseFacilitators(inspectRow.facilitators).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Lead Faculty
                </p>
                <div className="flex flex-wrap gap-2">
                  {parseFacilitators(inspectRow.facilitators).map((f, i) => (
                    <span
                      key={`${f.name}-${i}`}
                      className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                    >
                      <strong className="font-semibold">{f.name}</strong>
                      {f.role ? ` — ${f.role}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </AdminDialog>

      {/* CREATE / EDIT PROGRAM DIALOG */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Program: ${form.title}` : 'Create Academy Program'}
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
            {canManage && (
              <button
                type="submit"
                form="academy-program-form"
                disabled={saving}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {saving ? 'Saving…' : 'Save Program'}
              </button>
            )}
          </>
        }
      >
        <form id="academy-program-form" onSubmit={(e) => void handleSave(e)} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${fid}-code`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Program Code
              </label>
              <input
                id={`${fid}-code`}
                type="text"
                spellCheck={false}
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="TSL-IFRS-101"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor={`${fid}-title`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Program Title
              </label>
              <input
                id={`${fid}-title`}
                type="text"
                required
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
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-mode`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Delivery Mode
              </label>
              <select
                id={`${fid}-mode`}
                value={form.delivery_mode}
                onChange={(e) =>
                  setForm((p) => ({ ...p, delivery_mode: e.target.value as DeliveryMode }))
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
                htmlFor={`${fid}-dur`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Duration
              </label>
              <input
                id={`${fid}-dur`}
                type="text"
                value={form.duration_label}
                onChange={(e) => setForm((p) => ({ ...p, duration_label: e.target.value }))}
                placeholder="2 Days / 16 Hours…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-fee`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Standard Fee
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Currency"
                  value={form.currency}
                  onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                  className="w-24 min-h-[44px] px-2 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="GHS">GHS</option>
                  <option value="USD">USD</option>
                  <option value="GBP">GBP</option>
                  <option value="EUR">EUR</option>
                </select>
                <input
                  id={`${fid}-fee`}
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.standard_fee}
                  onChange={(e) => setForm((p) => ({ ...p, standard_fee: e.target.value }))}
                  placeholder="7500"
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`${fid}-cpd`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                CPD Credits / Accreditation
              </label>
              <input
                id={`${fid}-cpd`}
                type="text"
                value={form.cpd_credits}
                onChange={(e) => setForm((p) => ({ ...p, cpd_credits: e.target.value }))}
                placeholder="16 CPD Hours"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-brochure`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Brochure PDF URL
              </label>
              <input
                id={`${fid}-brochure`}
                type="url"
                spellCheck={false}
                value={form.brochure_url}
                onChange={(e) => setForm((p) => ({ ...p, brochure_url: e.target.value }))}
                placeholder="https://…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div className="sm:col-span-2">
              <AdminImageUploader
                label="Programme Cover Image"
                value={form.cover_image_url}
                onChange={(url) => setForm((p) => ({ ...p, cover_image_url: url }))}
                folder="academy"
                aspectHint="photo"
                disabled={!canManage}
                hint="Converted automatically to WebP and stored in Supabase Storage (tsl-media/academy)."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={`${fid}-sum`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Short Summary
              </label>
              <textarea
                id={`${fid}-sum`}
                rows={3}
                value={form.summary}
                onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
            <div>
              <label
                htmlFor={`${fid}-over`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Detailed Program Overview
              </label>
              <textarea
                id={`${fid}-over`}
                rows={3}
                value={form.overview}
                onChange={(e) => setForm((p) => ({ ...p, overview: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          {/* Curriculum Modules Editor */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Curriculum Modules</h2>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    curriculum: [...p.curriculum, { title: '', duration: '', topics: '' }],
                  }))
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Add Module
              </button>
            </div>
            {form.curriculum.map((mod, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg"
              >
                <input
                  type="text"
                  aria-label={`Module ${idx + 1} title`}
                  placeholder="Module Title…"
                  value={mod.title}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      curriculum: p.curriculum.map((m, i) =>
                        i === idx ? { ...m, title: e.target.value } : m
                      ),
                    }))
                  }
                  className="sm:col-span-4 min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  aria-label={`Module ${idx + 1} duration`}
                  placeholder="Duration (e.g. 3 hrs)…"
                  value={mod.duration}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      curriculum: p.curriculum.map((m, i) =>
                        i === idx ? { ...m, duration: e.target.value } : m
                      ),
                    }))
                  }
                  className="sm:col-span-2 min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  aria-label={`Module ${idx + 1} topics`}
                  placeholder="Comma-separated topics…"
                  value={mod.topics}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      curriculum: p.curriculum.map((m, i) =>
                        i === idx ? { ...m, topics: e.target.value } : m
                      ),
                    }))
                  }
                  className="sm:col-span-5 min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  aria-label={`Remove module ${idx + 1}`}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      curriculum: p.curriculum.filter((_, i) => i !== idx),
                    }))
                  }
                  className="sm:col-span-1 inline-flex items-center justify-center min-h-[44px] p-2 text-red-700 hover:bg-red-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {/* Learning Outcomes & Facilitators */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-slate-200 pt-4">
            <div className="space-y-2">
              <label htmlFor={`${fid}-out`} className="block text-sm font-semibold text-slate-900">
                Learning Outcomes
              </label>
              <div className="flex gap-2">
                <input
                  id={`${fid}-out`}
                  type="text"
                  value={outcomeDraft}
                  onChange={(e) => setOutcomeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (outcomeDraft.trim()) {
                        setForm((p) => ({
                          ...p,
                          learning_outcomes: [...p.learning_outcomes, outcomeDraft.trim()],
                        }));
                        setOutcomeDraft('');
                      }
                    }
                  }}
                  placeholder="Add learning outcome…"
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!outcomeDraft.trim()) return;
                    setForm((p) => ({
                      ...p,
                      learning_outcomes: [...p.learning_outcomes, outcomeDraft.trim()],
                    }));
                    setOutcomeDraft('');
                  }}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-lg"
                >
                  Add
                </button>
              </div>
              <ul role="list" className="space-y-1">
                {form.learning_outcomes.map((item, idx) => (
                  <li
                    key={`${item}-${idx}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <span className="truncate">{item}</span>
                    <button
                      type="button"
                      aria-label={`Remove outcome ${item}`}
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          learning_outcomes: p.learning_outcomes.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 hover:text-red-700 rounded"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Lead Facilitators</h2>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      facilitators: [...p.facilitators, { name: '', role: '' }],
                    }))
                  }
                  className="inline-flex items-center min-h-[44px] text-xs font-semibold text-[#0C6460] hover:underline px-2 rounded"
                >
                  + Add Facilitator
                </button>
              </div>
              {form.facilitators.map((fac, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    aria-label={`Facilitator ${idx + 1} name`}
                    placeholder="Full Name…"
                    value={fac.name}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        facilitators: p.facilitators.map((f, i) =>
                          i === idx ? { ...f, name: e.target.value } : f
                        ),
                      }))
                    }
                    className="flex-1 min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    aria-label={`Facilitator ${idx + 1} role`}
                    placeholder="Role / Credentials…"
                    value={fac.role}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        facilitators: p.facilitators.map((f, i) =>
                          i === idx ? { ...f, role: e.target.value } : f
                        ),
                      }))
                    }
                    className="flex-1 min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    aria-label={`Remove facilitator ${idx + 1}`}
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        facilitators: p.facilitators.filter((_, i) => i !== idx),
                      }))
                    }
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-slate-200">
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Published
            </label>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={(e) => setForm((p) => ({ ...p, is_featured: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460] rounded"
              />
              Featured Program
            </label>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={deleting}
        title="Delete Academy Program"
        message={`Delete “${deleteTarget?.title}” from TSL Academy? Linked events preserve their own records but lose this program reference.`}
        confirmLabel="Delete Program"
      />

      <ConfirmDialog
        open={Boolean(bulkDeleteState)}
        onClose={() => setBulkDeleteState(null)}
        onConfirm={handleBulkDelete}
        busy={deleting}
        title="Delete Selected Academy Programs"
        message={`Permanently delete ${bulkDeleteState?.rows.length ?? 0} selected TSL Academy program(s)? This action cannot be undone.`}
        confirmLabel="Delete Selected"
      />
    </div>
  );
}

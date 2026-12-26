import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  FolderLock,
  GraduationCap,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useCms } from '../../../context/CmsContext';
import type {
  CourseMaterialType,
  DeliveryMode,
  Json,
  TableRow,
} from '../../../lib/database.types';
import { safeCmsHref } from '../../../lib/cmsSafety';
import { formatFileSize } from '../../../lib/mediaUpload';
import {
  useAdmin,
  useAdminRealtimeSync,
  useAdminSearchParams,
} from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
import {
  RegistrationQrFlyerModal,
  type RegistrationQrFlyerTarget,
} from '../../../components/admin/RegistrationQrFlyerModal';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
  type AdminTone,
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
type CourseMaterialRow = TableRow<'course_materials'>;
type EventLookupRow = Pick<TableRow<'events'>, 'id' | 'title' | 'start_date'>;
type AcademyTab = 'programs' | 'materials';

const ACADEMY_TABS: readonly AcademyTab[] = ['programs', 'materials'] as const;
const COURSE_MATERIALS_BUCKET = 'tsl-course-materials';
const MAX_MATERIAL_BYTES = 25 * 1024 * 1024; // 25 MB matching private bucket limit

const ALLOWED_MATERIAL_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
  'text/csv',
  'image/webp',
  'image/png',
  'image/jpeg',
]);

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
  csv: 'text/csv',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

const MATERIAL_TYPE_OPTIONS: ReadonlyArray<{
  value: CourseMaterialType;
  label: string;
  tone: AdminTone;
}> = [
  { value: 'slides', label: 'Slide Deck', tone: 'teal' },
  { value: 'workbook', label: 'Workbook / Exercise', tone: 'forest' },
  { value: 'template', label: 'Spreadsheet / Template', tone: 'emerald' },
  { value: 'checklist', label: 'Compliance Checklist', tone: 'amber' },
  { value: 'recording_link', label: 'Session Recording', tone: 'sky' },
  { value: 'reference', label: 'Reference Guide', tone: 'slate' },
];

const MATERIAL_TYPE_META: Record<CourseMaterialType, { label: string; tone: AdminTone }> =
  Object.fromEntries(
    MATERIAL_TYPE_OPTIONS.map((o) => [o.value, { label: o.label, tone: o.tone }])
  ) as Record<CourseMaterialType, { label: string; tone: AdminTone }>;

interface MaterialFormState {
  id?: string;
  title: string;
  description: string;
  material_type: CourseMaterialType;
  program_id: string;
  event_id: string;
  storage_path: string;
  previous_storage_path: string;
  file_name: string;
  file_size_bytes: number | null;
  mime_type: string;
  external_url: string;
  sort_order: number;
  is_published: boolean;
}

const EMPTY_MATERIAL_FORM: MaterialFormState = {
  title: '',
  description: '',
  material_type: 'slides',
  program_id: '',
  event_id: '',
  storage_path: '',
  previous_storage_path: '',
  file_name: '',
  file_size_bytes: null,
  mime_type: '',
  external_url: '',
  sort_order: 100,
  is_published: true,
};

function resolveMaterialMime(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (file.type && ALLOWED_MATERIAL_MIMES.has(file.type.toLowerCase())) {
    return file.type.toLowerCase() === 'application/x-zip-compressed'
      ? 'application/zip'
      : file.type.toLowerCase();
  }
  return EXT_TO_MIME[ext] ?? null;
}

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
  const { settings } = useCms();
  const canManage = isSuperAdmin || hasPermission('academy.manage');
  const canManageMaterials =
    canManage || hasPermission('events.manage') || hasPermission('cms.edit');
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const activeTab: AcademyTab = searchParams.get('tab') === 'materials' ? 'materials' : 'programs';
  const fid = useId();
  const tabRefs = useRef<Partial<Record<AcademyTab, HTMLButtonElement | null>>>({});
  const materialFileInputRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] = useState<ProgramRow[]>([]);
  const [materials, setMaterials] = useState<CourseMaterialRow[]>([]);
  const [eventsLookup, setEventsLookup] = useState<EventLookupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailRow, setDetailRow] = useState<ProgramRow | null>(null);
  const [flyerQrTarget, setFlyerQrTarget] = useState<RegistrationQrFlyerTarget | null>(null);

  const buildProgramQrTarget = (row: ProgramRow): RegistrationQrFlyerTarget => ({
    targetType: 'academy_program',
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    deliveryMode: row.delivery_mode,
    isPublished: row.is_published,
  });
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

  // Course Materials Vault state
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [materialForm, setMaterialForm] = useState<MaterialFormState>(EMPTY_MATERIAL_FORM);
  const [uploadingMaterial, setUploadingMaterial] = useState(false);
  const [savingMaterial, setSavingMaterial] = useState(false);
  const [downloadingMaterialId, setDownloadingMaterialId] = useState<string | null>(null);
  const [deleteMaterialTarget, setDeleteMaterialTarget] = useState<{
    rows: CourseMaterialRow[];
    clear?: () => void;
  } | null>(null);
  const [deletingMaterial, setDeletingMaterial] = useState(false);

  const loadPrograms = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      if (!silent) setLoading(true);
      try {
        const [progRes, matRes, evRes] = await Promise.all([
          supabase
            .from('academy_programs')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('title', { ascending: true }),
          supabase
            .from('course_materials')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: false }),
          supabase
            .from('events')
            .select('id, title, start_date')
            .order('start_date', { ascending: false }),
        ]);
        if (progRes.error) {
          if (!silent) notify('error', progRes.error.message);
        } else setRows(progRes.data ?? []);

        if (matRes.error) {
          if (!silent && !matRes.error.message.toLowerCase().includes('permission')) {
            notify('error', matRes.error.message);
          }
        } else {
          setMaterials(matRes.data ?? []);
        }

        if (!evRes.error && evRes.data) {
          setEventsLookup(evRes.data);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadPrograms();
  }, [loadPrograms]);

  useAdminRealtimeSync(
    'admin-academy-live',
    ['academy_programs', 'inquiries', 'course_materials', 'events'],
    () => loadPrograms({ silent: true }),
    { debounceMs: 400 }
  );

  const setTab = (tab: AcademyTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % ACADEMY_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (currentIdx - 1 + ACADEMY_TABS.length) % ACADEMY_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = ACADEMY_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const target = ACADEMY_TABS[nextIdx];
      setTab(target);
      tabRefs.current[target]?.focus();
    }
  };

  const programMap = useMemo(() => new Map(rows.map((p) => [p.id, p])), [rows]);
  const eventMap = useMemo(() => new Map(eventsLookup.map((e) => [e.id, e])), [eventsLookup]);

  const openCreateMaterial = () => {
    if (!canManageMaterials) {
      notify('error', 'You do not have permission to upload course materials.');
      return;
    }
    const maxOrder = materials.reduce((acc, m) => Math.max(acc, m.sort_order || 0), 0);
    setMaterialForm({
      ...EMPTY_MATERIAL_FORM,
      sort_order: maxOrder + 10,
    });
    setMaterialModalOpen(true);
  };

  const openEditMaterial = (row: CourseMaterialRow) => {
    if (!canManageMaterials) {
      notify('error', 'You do not have permission to edit course materials.');
      return;
    }
    setMaterialForm({
      id: row.id,
      title: row.title,
      description: row.description ?? '',
      material_type: row.material_type,
      program_id: row.program_id ?? '',
      event_id: row.event_id ?? '',
      storage_path: row.storage_path ?? '',
      previous_storage_path: row.storage_path ?? '',
      file_name: row.file_name ?? '',
      file_size_bytes: row.file_size_bytes ?? null,
      mime_type: row.mime_type ?? '',
      external_url: row.external_url ?? '',
      sort_order: row.sort_order ?? 100,
      is_published: row.is_published,
    });
    setMaterialModalOpen(true);
  };

  const handleMaterialFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (materialFileInputRef.current) materialFileInputRef.current.value = '';

    const resolvedMime = resolveMaterialMime(file);
    if (!resolvedMime) {
      notify(
        'error',
        'Unsupported file type. Allowed formats: PDF, PPTX, XLSX, DOCX, ZIP, CSV, WebP, PNG, JPG.'
      );
      return;
    }
    if (file.size > MAX_MATERIAL_BYTES) {
      notify(
        'error',
        `File "${file.name}" (${formatFileSize(file.size)}) exceeds the 25 MB Vault limit.`
      );
      return;
    }

    setUploadingMaterial(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
      const baseSlug = slugify(file.name.replace(/\.[^/.]+$/, '')) || 'material';
      const scopeFolder = materialForm.program_id
        ? `programs/${materialForm.program_id}`
        : materialForm.event_id
          ? `events/${materialForm.event_id}`
          : 'general';
      const storagePath = `${scopeFolder}/${Date.now()}-${baseSlug}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(COURSE_MATERIALS_BUCKET)
        .upload(storagePath, file, {
          contentType: resolvedMime,
          cacheControl: '3600',
          upsert: false,
        });
      if (uploadErr) throw uploadErr;

      // If an earlier unsaved temp upload exists in this draft session, clean it up
      if (
        materialForm.storage_path &&
        materialForm.storage_path !== materialForm.previous_storage_path
      ) {
        await supabase.storage
          .from(COURSE_MATERIALS_BUCKET)
          .remove([materialForm.storage_path]);
      }

      setMaterialForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : file.name.replace(/\.[^/.]+$/, ''),
        storage_path: storagePath,
        file_name: file.name,
        file_size_bytes: file.size,
        mime_type: resolvedMime,
      }));
      notify(
        'success',
        `Uploaded "${file.name}" (${formatFileSize(file.size)}) to private Vault bucket.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to upload course material.');
    } finally {
      setUploadingMaterial(false);
    }
  };

  const handlePreviewPrivateMaterial = async (row: {
    id?: string;
    storage_bucket?: string;
    storage_path?: string | null;
    external_url?: string | null;
  }) => {
    if (row.storage_path) {
      setDownloadingMaterialId(row.id ?? 'draft');
      try {
        const bucket = row.storage_bucket || COURSE_MATERIALS_BUCKET;
        const { data, error } = await supabase.storage
          .from(bucket)
          .createSignedUrl(row.storage_path, 300);
        if (error || !data?.signedUrl) {
          throw new Error(error?.message || 'Unable to generate temporary signed download link.');
        }
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Signed download failed.');
      } finally {
        setDownloadingMaterialId(null);
      }
      return;
    }
    if (row.external_url) {
      const safe = safeCmsHref(row.external_url, null);
      if (safe) {
        window.open(safe, '_blank', 'noopener,noreferrer');
      } else {
        notify('error', 'External resource URL is not a valid HTTP(S) link.');
      }
    }
  };

  const handleSaveMaterial = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMaterials) return;
    if (!materialForm.title.trim()) {
      notify('error', 'Material title is required.');
      return;
    }
    const safeExternal = materialForm.external_url.trim()
      ? safeCmsHref(materialForm.external_url.trim(), null)
      : null;
    if (materialForm.external_url.trim() && !safeExternal) {
      notify('error', 'External URL must begin with https:// or http://.');
      return;
    }
    if (!materialForm.storage_path && !safeExternal) {
      notify('error', 'Upload a protected file to the Vault or provide an external resource URL.');
      return;
    }

    setSavingMaterial(true);
    try {
      const payload = {
        title: materialForm.title.trim(),
        description: materialForm.description.trim() || null,
        material_type: materialForm.material_type,
        program_id: materialForm.program_id || null,
        event_id: materialForm.event_id || null,
        storage_bucket: COURSE_MATERIALS_BUCKET,
        storage_path: materialForm.storage_path || null,
        external_url: safeExternal,
        file_name: materialForm.file_name || null,
        file_size_bytes: materialForm.file_size_bytes,
        mime_type: materialForm.mime_type || null,
        sort_order: Number(materialForm.sort_order) || 100,
        is_published: materialForm.is_published,
      };

      if (materialForm.id) {
        const { error } = await supabase
          .from('course_materials')
          .update(payload)
          .eq('id', materialForm.id);
        if (error) throw error;

        // Clean up replaced storage object when file was swapped or cleared
        if (
          materialForm.previous_storage_path &&
          materialForm.previous_storage_path !== materialForm.storage_path
        ) {
          await supabase.storage
            .from(COURSE_MATERIALS_BUCKET)
            .remove([materialForm.previous_storage_path]);
        }

        await logAudit(actor, {
          action: 'course_material.update',
          entityType: 'course_materials',
          entityId: materialForm.id,
          summary: `Updated private course material "${payload.title}"`,
        });
        notify('success', `Saved material "${payload.title}".`);
      } else {
        const { data, error } = await supabase
          .from('course_materials')
          .insert({
            ...payload,
            created_by: actor?.id ?? null,
          })
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'course_material.create',
          entityType: 'course_materials',
          entityId: data.id,
          summary: `Added private course material "${payload.title}"`,
        });
        notify('success', `Added "${payload.title}" to the Course Materials Vault.`);
      }

      setMaterialModalOpen(false);
      await loadPrograms();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save course material.');
    } finally {
      setSavingMaterial(false);
    }
  };

  const handleToggleMaterialPublished = async (row: CourseMaterialRow) => {
    if (!canManageMaterials) return;
    const nextVal = !row.is_published;
    const { error } = await supabase
      .from('course_materials')
      .update({ is_published: nextVal })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'course_material.toggle_published',
      entityType: 'course_materials',
      entityId: row.id,
      summary: `${nextVal ? 'Published' : 'Hidden'} course material "${row.title}"`,
    });
    notify(
      'success',
      nextVal
        ? `"${row.title}" is now available to authenticated alumni.`
        : `"${row.title}" hidden from the Alumni Vault.`
    );
    await loadPrograms();
  };

  const handleConfirmDeleteMaterials = async () => {
    if (!deleteMaterialTarget || !canManageMaterials || deleteMaterialTarget.rows.length === 0) {
      return;
    }
    setDeletingMaterial(true);
    try {
      const targetRows = deleteMaterialTarget.rows;
      const ids = targetRows.map((r) => r.id);
      const { error } = await supabase.from('course_materials').delete().in('id', ids);
      if (error) throw error;

      // Remove associated protected objects from private Storage bucket
      const pathsByBucket = new Map<string, string[]>();
      for (const r of targetRows) {
        if (r.storage_path) {
          const bucket = r.storage_bucket || COURSE_MATERIALS_BUCKET;
          const list = pathsByBucket.get(bucket) ?? [];
          list.push(r.storage_path);
          pathsByBucket.set(bucket, list);
        }
      }
      for (const [bucket, paths] of pathsByBucket.entries()) {
        if (paths.length > 0) {
          await supabase.storage.from(bucket).remove(paths);
        }
      }

      await logAudit(actor, {
        action: 'course_material.delete',
        entityType: 'course_materials',
        entityId: targetRows.length === 1 ? targetRows[0].id : null,
        summary:
          targetRows.length === 1
            ? `Deleted course material "${targetRows[0].title}" and private storage object`
            : `Deleted ${targetRows.length} private course material(s)`,
      });
      notify(
        'success',
        targetRows.length === 1
          ? `Deleted "${targetRows[0].title}" from Vault and Storage.`
          : `Deleted ${formatNumber(targetRows.length)} materials from Vault and Storage.`
      );
      deleteMaterialTarget.clear?.();
      setDeleteMaterialTarget(null);
      await loadPrograms();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete course material.');
    } finally {
      setDeletingMaterial(false);
    }
  };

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
            onClick={() => setFlyerQrTarget(buildProgramQrTarget(row))}
            aria-label={`Open Flyer QR Studio for ${row.title}`}
            title="Generate or download 300 DPI Enrolment Flyer QR PNG"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <QrCode className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Flyer QR</span>
          </button>
          <button
            type="button"
            onClick={() => setDetailRow(row)}
            aria-label={`View program ${row.title}`}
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

  const materialStats = useMemo(() => {
    const published = materials.filter((m) => m.is_published).length;
    const storedFiles = materials.filter((m) => Boolean(m.storage_path)).length;
    const totalBytes = materials.reduce((sum, m) => sum + Number(m.file_size_bytes ?? 0), 0);
    return { published, storedFiles, totalBytes };
  }, [materials]);

  const materialColumns: TableColumn<CourseMaterialRow>[] = [
    {
      key: 'title',
      label: 'Material & File',
      sortable: true,
      isRowHeader: true,
      exportValue: (r) => `${r.title} (${r.file_name || r.external_url || 'No file'})`,
      render: (r) => (
        <div className="max-w-[290px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={r.title}>
            {r.title}
          </p>
          {r.description && (
            <p className="text-xs text-slate-600 truncate mt-0.5" title={r.description}>
              {r.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {r.storage_path ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EFFDFC] border border-[#0C6460]/25 text-[11px] font-medium text-[#024526]">
                <Lock className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate max-w-[160px]">{r.file_name || 'Protected File'}</span>
                {r.file_size_bytes ? (
                  <span className="text-slate-500 tabular-nums">
                    · {formatFileSize(r.file_size_bytes)}
                  </span>
                ) : null}
              </span>
            ) : r.external_url ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[11px] font-medium text-sky-900">
                <Link2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                External Resource Link
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-medium text-[#92400E]">
                Metadata Only · Upload File
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'material_type',
      label: 'Type',
      sortable: true,
      render: (r) => {
        const meta = MATERIAL_TYPE_META[r.material_type] ?? {
          label: r.material_type,
          tone: 'slate' as AdminTone,
        };
        return <AdminStatusPill label={meta.label} tone={meta.tone} />;
      },
    },
    {
      key: 'program_id',
      label: 'Programme / Event Scope',
      sortable: true,
      sortValue: (r) =>
        `${r.program_id ? programMap.get(r.program_id)?.title ?? '' : ''} ${r.event_id ? eventMap.get(r.event_id)?.title ?? '' : ''}`,
      exportValue: (r) =>
        [
          r.program_id ? programMap.get(r.program_id)?.title : null,
          r.event_id ? eventMap.get(r.event_id)?.title : null,
        ]
          .filter(Boolean)
          .join(' / ') || 'All Paid Alumni',
      render: (r) => {
        const prog = r.program_id ? programMap.get(r.program_id) : undefined;
        const ev = r.event_id ? eventMap.get(r.event_id) : undefined;
        return (
          <div className="max-w-[230px] text-xs space-y-0.5">
            {prog && (
              <p className="font-semibold text-slate-900 truncate" title={prog.title}>
                {prog.code ? `[${prog.code}] ` : ''}
                {prog.title}
              </p>
            )}
            {ev && (
              <p className="text-slate-600 truncate" title={ev.title}>
                Cohort: {ev.title}
              </p>
            )}
            {!prog && !ev && <AdminStatusPill label="General Alumni Library" tone="slate" />}
          </div>
        );
      },
    },
    {
      key: 'sort_order',
      label: 'Order',
      sortable: true,
      numeric: true,
      align: 'center',
      render: (r) => <span className="font-mono text-xs text-slate-700">{r.sort_order}</span>,
    },
    {
      key: 'is_published',
      label: 'Alumni Access',
      sortable: true,
      exportValue: (r) => (r.is_published ? 'Published' : 'Hidden'),
      render: (r) => (
        <button
          type="button"
          disabled={!canManageMaterials}
          aria-pressed={r.is_published}
          onClick={() => void handleToggleMaterialPublished(r)}
          className="inline-flex items-center min-h-[44px] px-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] disabled:cursor-default"
        >
          <AdminStatusPill
            label={r.is_published ? 'Published' : 'Hidden'}
            tone={r.is_published ? 'emerald' : 'slate'}
            dot={r.is_published}
          />
        </button>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
          {(r.storage_path || r.external_url) && (
            <button
              type="button"
              disabled={downloadingMaterialId === r.id}
              onClick={() => void handlePreviewPrivateMaterial(r)}
              aria-label={`Open ${r.title}`}
              title={r.storage_path ? 'Open signed private download (5 min)' : 'Open external URL'}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {downloadingMaterialId === r.id ? (
                <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          )}
          {canManageMaterials && (
            <>
              <button
                type="button"
                onClick={() => openEditMaterial(r)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDeleteMaterialTarget({ rows: [r] })}
                aria-label={`Delete course material ${r.title}`}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const materialBulkActions: BulkAction<CourseMaterialRow>[] = canManageMaterials
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('course_materials')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            notify('success', `Published ${formatNumber(ids.length)} course material(s).`);
            clear();
            await loadPrograms();
          },
        },
        {
          label: 'Hide Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('course_materials')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            notify('success', `Hidden ${formatNumber(ids.length)} course material(s).`);
            clear();
            await loadPrograms();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) => setDeleteMaterialTarget({ rows: selected, clear }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Executive Education, ISSB Training & Alumni Vault"
        title="TSL Academy & Private Course Materials"
        description="Configure executive courses across In-Person, Virtual, and Hybrid delivery modes, and manage protected course workbooks, slides, and templates in the Alumni Materials Vault."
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
            {activeTab === 'materials'
              ? canManageMaterials && (
                  <button
                    type="button"
                    onClick={openCreateMaterial}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Upload Course Material
                  </button>
                )
              : canManage && (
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

      <AdminKpiGrid columns={4} ariaLabel="TSL Academy programme and vault metrics">
        <AdminKpiCard
          label="Total Programmes"
          value={formatNumber(rows.length)}
          hint={`${formatNumber(stats.published)} published · ${formatNumber(stats.featured)} featured`}
          icon={<GraduationCap className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Delivery Mix"
          value={`${formatNumber(stats.hybrid)} Hybrid`}
          hint={`${formatNumber(stats.inPerson)} In-Person · ${formatNumber(stats.virtual)} Virtual`}
          icon={<Layers className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Private Vault Assets"
          value={formatNumber(materials.length)}
          hint={`${formatNumber(materialStats.published)} published to paid alumni`}
          icon={<FolderLock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Protected Storage Files"
          value={formatNumber(materialStats.storedFiles)}
          hint={
            materialStats.totalBytes > 0
              ? `${formatFileSize(materialStats.totalBytes)} in private bucket`
              : 'Private tsl-course-materials bucket'
          }
          icon={<FileArchive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Accessible 2-Tab Navigation */}
      <div
        role="tablist"
        aria-label="TSL Academy sections"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2"
      >
        {(
          [
            {
              key: 'programs',
              label: `Academy Programmes (${formatNumber(rows.length)})`,
              icon: GraduationCap,
            },
            {
              key: 'materials',
              label: `Course Materials Vault (${formatNumber(materials.length)})`,
              icon: FolderLock,
            },
          ] as const
        ).map((tab, idx) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              id={`${fid}-tab-${tab.key}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`${fid}-panel-${tab.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                active
                  ? 'bg-[#024526] text-white border-[#024526]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'programs' ? (
        <div
          id={`${fid}-panel-programs`}
          role="tabpanel"
          aria-labelledby={`${fid}-tab-programs`}
        >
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
        </div>
      ) : (
        <div
          id={`${fid}-panel-materials`}
          role="tabpanel"
          aria-labelledby={`${fid}-tab-materials`}
          className="space-y-4"
        >
          <div className="rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/70 p-4 flex flex-wrap items-start gap-3 text-xs text-[#024526]">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Private Alumni Storage Protection (Bucket: <code className="font-mono">tsl-course-materials</code>)
              </p>
              <p className="text-slate-700">
                Uploaded decks, Excel workbooks, IFRS templates, and checklists stay strictly private
                (zero public bucket reads). Eligible delegates authenticate via one-time email passcodes
                on <code className="font-mono">/my-pass?tab=alumni</code> and receive fresh 5-minute
                signed download URLs.
              </p>
            </div>
          </div>

          <AdminSectionCard
            title="Private Course Materials Vault"
            description="Upload protected PDF, PPTX, XLSX, DOCX, ZIP, or CSV files (up to 25 MB) and link them to Academy programmes or specific event cohorts."
            icon={<FolderLock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="TSL Private Course Materials Vault"
              data={materials}
              columns={materialColumns}
              getRowId={(r) => r.id}
              loading={loading}
              defaultPageSize={10}
              defaultSortKey="sort_order"
              defaultSortDir="asc"
              searchPlaceholder="Search title, description, filename, programme, or event…"
              searchAccessor={(r) =>
                `${r.title} ${r.description ?? ''} ${r.file_name ?? ''} ${r.material_type} ${r.program_id ? programMap.get(r.program_id)?.title ?? '' : ''} ${r.event_id ? eventMap.get(r.event_id)?.title ?? '' : ''}`
              }
              filters={[
                {
                  key: 'material_type',
                  label: 'Material Type',
                  options: MATERIAL_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                  predicate: (r, v) => r.material_type === v,
                },
                {
                  key: 'program',
                  label: 'Programme',
                  options: [
                    { value: '__none__', label: 'No Specific Programme' },
                    ...rows.map((p) => ({
                      value: p.id,
                      label: p.code ? `[${p.code}] ${p.title}` : p.title,
                    })),
                  ],
                  predicate: (r, v) => (v === '__none__' ? !r.program_id : r.program_id === v),
                },
                {
                  key: 'event',
                  label: 'Event Cohort',
                  options: [
                    { value: '__none__', label: 'All Cohorts (Global)' },
                    ...eventsLookup.map((ev) => ({ value: ev.id, label: ev.title })),
                  ],
                  predicate: (r, v) => (v === '__none__' ? !r.event_id : r.event_id === v),
                },
                {
                  key: 'published',
                  label: 'Status',
                  options: [
                    { value: 'published', label: 'Published to Alumni' },
                    { value: 'hidden', label: 'Hidden / Draft' },
                  ],
                  predicate: (r, v) => (v === 'published' ? r.is_published : !r.is_published),
                },
              ]}
              dateAccessor={(r) => r.updated_at}
              dateFilterLabel="Updated"
              csvFilename="tsl-course-materials-vault.csv"
              enableSelection={canManageMaterials}
              bulkActions={materialBulkActions}
              emptyTitle="No course materials uploaded yet"
              emptyDescription="Upload slide decks, IFRS workbooks, Excel templates, or session links for authenticated paid alumni."
            />
          </AdminSectionCard>
        </div>
      )}

      {/* PROGRAM DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={detailRow?.title ?? 'Program Details'}
        description={
          detailRow
            ? `${detailRow.code ? `${detailRow.code} · ` : ''}${DELIVERY_LABELS[detailRow.delivery_mode]} · ${detailRow.duration_label || 'Flexible'}`
            : undefined
        }
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div>
              {detailRow && (
                <button
                  type="button"
                  onClick={() => setFlyerQrTarget(buildProgramQrTarget(detailRow))}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <QrCode className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Flyer QR Studio
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                Close
              </button>
              {detailRow && canManage && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailRow;
                    setDetailRow(null);
                    openEdit(target);
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Edit Program
                </button>
              )}
            </div>
          </div>
        }
      >
        {detailRow && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Standard Fee
                </p>
                <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {detailRow.standard_fee !== null
                    ? formatCurrency(detailRow.standard_fee, detailRow.currency)
                    : 'Custom Quote'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  CPD Accreditation
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailRow.cpd_credits || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Brochure
                </p>
                {detailRow.brochure_url ? (
                  <a
                    href={detailRow.brochure_url}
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

            {(detailRow.summary || detailRow.overview) && (
              <div className="space-y-2">
                {detailRow.summary && <p className="font-medium text-slate-900">{detailRow.summary}</p>}
                {detailRow.overview && (
                  <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                    {detailRow.overview}
                  </p>
                )}
              </div>
            )}

            {parseCurriculum(detailRow.curriculum).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                  Curriculum Modules ({formatNumber(parseCurriculum(detailRow.curriculum).length)})
                </p>
                <div className="space-y-2">
                  {parseCurriculum(detailRow.curriculum).map((mod, i) => (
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

            {asStringArray(detailRow.learning_outcomes).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Learning Outcomes
                </p>
                <ul role="list" className="list-disc pl-5 space-y-1 text-slate-700">
                  {asStringArray(detailRow.learning_outcomes).map((out, i) => (
                    <li key={`${out}-${i}`}>{out}</li>
                  ))}
                </ul>
              </div>
            )}

            {parseFacilitators(detailRow.facilitators).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Lead Faculty
                </p>
                <div className="flex flex-wrap gap-2">
                  {parseFacilitators(detailRow.facilitators).map((f, i) => (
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
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div>
              {form.id && (
                <button
                  type="button"
                  onClick={() => {
                    const matched = rows.find((item) => item.id === form.id);
                    if (matched) {
                      setFlyerQrTarget(buildProgramQrTarget(matched));
                    } else {
                      setFlyerQrTarget({
                        targetType: 'academy_program',
                        id: form.id!,
                        slug: form.slug || slugify(form.title),
                        title: form.title,
                        subtitle: form.subtitle || null,
                        deliveryMode: form.delivery_mode,
                        isPublished: form.is_published,
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <QrCode className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Generate / Download Flyer QR
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
            </div>
          </div>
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

      {/* CREATE / EDIT COURSE MATERIAL MODAL */}
      <AdminDialog
        open={materialModalOpen}
        onClose={() => {
          if (!savingMaterial && !uploadingMaterial) setMaterialModalOpen(false);
        }}
        lightDismiss={!savingMaterial && !uploadingMaterial}
        title={materialForm.id ? `Edit Material: ${materialForm.title}` : 'Upload Private Course Material'}
        description="Store slide decks, Excel workbooks, checklists, and templates privately for paid alumni access via signed 5-minute links."
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={savingMaterial || uploadingMaterial}
              onClick={() => setMaterialModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="course-material-form"
              disabled={savingMaterial || uploadingMaterial}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {savingMaterial ? (
                <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {savingMaterial ? 'Saving…' : materialForm.id ? 'Save Material' : 'Add to Vault'}
            </button>
          </>
        }
      >
        <form
          id="course-material-form"
          onSubmit={(e) => void handleSaveMaterial(e)}
          className="space-y-5"
        >
          <input
            ref={materialFileInputRef}
            type="file"
            accept=".pdf,.pptx,.xlsx,.docx,.zip,.csv,.webp,.png,.jpg,.jpeg"
            disabled={uploadingMaterial || savingMaterial}
            onChange={(e) => void handleMaterialFileUpload(e)}
            aria-label="Upload protected course material file"
            className="sr-only"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor={`${fid}-mat-title`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Material Title <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-mat-title`}
                type="text"
                required
                value={materialForm.title}
                onChange={(e) => setMaterialForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="IFRS S1 & S2 Executive Slide Deck (2026 Edition)"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-mat-type`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Material Type
              </label>
              <select
                id={`${fid}-mat-type`}
                value={materialForm.material_type}
                onChange={(e) =>
                  setMaterialForm((p) => ({
                    ...p,
                    material_type: e.target.value as CourseMaterialType,
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {MATERIAL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-mat-order`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sort Order
              </label>
              <input
                id={`${fid}-mat-order`}
                type="number"
                min={0}
                value={materialForm.sort_order}
                onChange={(e) =>
                  setMaterialForm((p) => ({ ...p, sort_order: Number(e.target.value) || 0 }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label
                htmlFor={`${fid}-mat-prog`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Linked Academy Programme
              </label>
              <select
                id={`${fid}-mat-prog`}
                value={materialForm.program_id}
                onChange={(e) => setMaterialForm((p) => ({ ...p, program_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">General / Not tied to one programme</option>
                {rows.map((prog) => (
                  <option key={prog.id} value={prog.id}>
                    {prog.code ? `[${prog.code}] ` : ''}
                    {prog.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${fid}-mat-event`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Linked Event / Cohort (Optional)
              </label>
              <select
                id={`${fid}-mat-event`}
                value={materialForm.event_id}
                onChange={(e) => setMaterialForm((p) => ({ ...p, event_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">All cohorts of linked programme</option>
                {eventsLookup.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fid}-mat-desc`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Description / Usage Guidance
            </label>
            <textarea
              id={`${fid}-mat-desc`}
              rows={2}
              value={materialForm.description}
              onChange={(e) => setMaterialForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Summary of topics covered, spreadsheets included, or recommended reading order…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {/* Protected File Upload Panel */}
          <div className="rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/45 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#024526]">
                  Protected File Upload (Private Bucket: tsl-course-materials)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Accepts PDF, PPTX, XLSX, DOCX, ZIP, CSV, WebP, PNG, JPG up to 25 MB.
                </p>
              </div>
              {materialForm.storage_path && (
                <AdminStatusPill label="Protected File Attached" tone="emerald" dot />
              )}
            </div>

            {materialForm.storage_path ? (
              <div className="rounded-lg border border-emerald-200 bg-white p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText
                    className="w-5 h-5 text-[#0C6460] shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {materialForm.file_name || materialForm.storage_path}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {materialForm.file_size_bytes
                        ? formatFileSize(materialForm.file_size_bytes)
                        : 'Stored privately'}
                      {materialForm.mime_type ? ` · ${materialForm.mime_type}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingMaterialId === 'draft'}
                    onClick={() =>
                      void handlePreviewPrivateMaterial({
                        storage_bucket: COURSE_MATERIALS_BUCKET,
                        storage_path: materialForm.storage_path,
                      })
                    }
                    className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Test Signed Link
                  </button>
                  <button
                    type="button"
                    disabled={uploadingMaterial}
                    onClick={() => materialFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={uploadingMaterial}
                    onClick={() =>
                      setMaterialForm((p) => ({
                        ...p,
                        storage_path: '',
                        file_name: '',
                        file_size_bytes: null,
                        mime_type: '',
                      }))
                    }
                    aria-label="Detach private file"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingMaterial || savingMaterial}
                onClick={() => materialFileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-3 text-xs font-semibold text-[#0C6460] bg-white border border-dashed border-[#0C6460]/50 hover:bg-[#EFFDFC] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {uploadingMaterial ? (
                  <>
                    <Loader2
                      className="w-4 h-4 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Uploading to Private Vault…
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Choose Protected File (PDF, PPTX, XLSX, DOCX, ZIP, CSV — max 25 MB)
                  </>
                )}
              </button>
            )}
          </div>

          <div>
            <label
              htmlFor={`${fid}-mat-ext`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              External Resource / Recording URL (Optional)
            </label>
            <input
              id={`${fid}-mat-ext`}
              type="url"
              spellCheck={false}
              value={materialForm.external_url}
              onChange={(e) => setMaterialForm((p) => ({ ...p, external_url: e.target.value }))}
              placeholder="https://… (e.g., Zoom / Teams recording link or external IFRS standard)"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={materialForm.is_published}
              onChange={(e) => setMaterialForm((p) => ({ ...p, is_published: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460] rounded"
            />
            Publish to authenticated paid alumni on /my-pass
          </label>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteMaterialTarget)}
        onClose={() => {
          if (!deletingMaterial) setDeleteMaterialTarget(null);
        }}
        onConfirm={() => void handleConfirmDeleteMaterials()}
        busy={deletingMaterial}
        title="Delete Private Course Material"
        message={
          deleteMaterialTarget
            ? deleteMaterialTarget.rows.length === 1
              ? `Permanently delete "${deleteMaterialTarget.rows[0].title}" and remove its protected file from the private tsl-course-materials bucket?`
              : `Permanently delete ${formatNumber(deleteMaterialTarget.rows.length)} selected course materials and remove their private files from Storage?`
            : ''
        }
        confirmLabel="Delete Permanently"
        variant="danger"
      />

      {/* EXPIRING ENROLMENT FLYER QR STUDIO MODAL */}
      <RegistrationQrFlyerModal
        open={Boolean(flyerQrTarget)}
        onClose={() => setFlyerQrTarget(null)}
        target={flyerQrTarget}
        orgName={settings.org_name || 'TSL Sustainability & TSL Academy'}
        orgLogoUrl={settings.logo_url}
        canManage={canManage || canManageMaterials}
      />
    </div>
  );
}

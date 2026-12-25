import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Building2,
  CheckCircle2,
  CheckSquare,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  Globe,
  Handshake,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Moon,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { PartnerSponsorCategory, TableRow } from '../../../lib/database.types';
import { safeCmsHref } from '../../../lib/cmsSafety';
import { formatFileSize, uploadImageAsWebp } from '../../../lib/mediaUpload';
import { useAdmin } from '../../../components/admin/AdminContext';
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
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import { formatNumber, logAudit, slugify } from '../../../components/admin/adminUtils';

type PartnerRow = TableRow<'partners_sponsors'>;
type EventSummary = Pick<TableRow<'events'>, 'id' | 'title' | 'start_date'>;
type LogoFilter = 'all' | 'missing' | 'has_logo';
type ViewMode = 'grid' | 'table';

const ACCEPTED_LOGO_TYPES = 'image/webp,image/jpeg,image/png,image/avif,image/gif,image/svg+xml';

const PARTNER_TIERS: ReadonlyArray<{
  value: PartnerSponsorCategory;
  label: string;
  shortLabel: string;
  tone: AdminTone;
}> = [
  { value: 'strategic_partner', label: 'Strategic Partner', shortLabel: 'Strategic Partner', tone: 'forest' },
  { value: 'regulatory_partner', label: 'Regulatory Partner', shortLabel: 'Regulatory Partner', tone: 'teal' },
  { value: 'training_partner', label: 'Training Partner', shortLabel: 'Training Partner', tone: 'emerald' },
  { value: 'client', label: 'Corporate / Institutional Client', shortLabel: 'Client', tone: 'emerald' },
  { value: 'platinum_sponsor', label: 'Platinum Sponsor', shortLabel: 'Platinum Sponsor', tone: 'sky' },
  { value: 'gold_sponsor', label: 'Gold Sponsor', shortLabel: 'Gold Sponsor', tone: 'amber' },
  { value: 'silver_sponsor', label: 'Silver Sponsor', shortLabel: 'Silver Sponsor', tone: 'slate' },
  { value: 'institutional_sponsor', label: 'Institutional Sponsor', shortLabel: 'Institutional Sponsor', tone: 'teal' },
  { value: 'media_partner', label: 'Media Partner', shortLabel: 'Media Partner', tone: 'sky' },
];

const TIER_META: Record<PartnerSponsorCategory, { label: string; shortLabel: string; tone: AdminTone }> =
  Object.fromEntries(
    PARTNER_TIERS.map((t) => [t.value, { label: t.label, shortLabel: t.shortLabel, tone: t.tone }])
  ) as Record<PartnerSponsorCategory, { label: string; shortLabel: string; tone: AdminTone }>;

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
  show_on_event_badges: boolean;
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
  show_on_event_badges: false,
  is_published: true,
  display_order: 60,
};

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length === 0) return 'TSL';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function isMissingBadgeColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: string; message?: string };
  const msg = String(rec.message ?? '');
  return (
    msg.includes('show_on_event_badges') &&
    (rec.code === 'PGRST204' || rec.code === '42703' || msg.toLowerCase().includes('column'))
  );
}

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
  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const quickUploadTargetRef = useRef<PartnerRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);

  // Layout & quick logo-readiness controls
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [logoFilter, setLogoFilter] = useState<LogoFilter>('all');

  // Card Grid view filters & selection
  const [gridSearch, setGridSearch] = useState('');
  const [gridCategory, setGridCategory] = useState('all');
  const [gridEvent, setGridEvent] = useState('all');
  const [gridStatus, setGridStatus] = useState('all');
  const [gridSelectedIds, setGridSelectedIds] = useState<Set<string>>(() => new Set());
  const [gridBulkBusy, setGridBulkBusy] = useState(false);

  // Quick inline / drag-drop logo upload states
  const [uploadingPartnerId, setUploadingPartnerId] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [brokenLogoUrls, setBrokenLogoUrls] = useState<Set<string>>(() => new Set());

  const markLogoBroken = useCallback((url: string) => {
    setBrokenLogoUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  // Modal & confirmation states
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PartnerFormState>(EMPTY_FORM);
  const [previewImgError, setPreviewImgError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    rows: PartnerRow[];
    clearSelection?: () => void;
  } | null>(null);
  const [removeLogoConfirm, setRemoveLogoConfirm] = useState<PartnerRow | null>(null);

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

  useEffect(() => {
    setPreviewImgError(false);
  }, [form.logo_url]);

  const eventTitleMap = useMemo(
    () => new Map(events.map((ev) => [ev.id, ev.title])),
    [events]
  );

  const kpis = useMemo(() => {
    const published = partners.filter((p) => p.is_published).length;
    const featured = partners.filter((p) => p.featured_on_home && p.is_published).length;
    const withLogo = partners.filter((p) => Boolean(p.logo_url && p.logo_url.trim())).length;
    const missingLogo = partners.length - withLogo;
    const clients = partners.filter((p) => p.category === 'client').length;
    const eventLinked = partners.filter((p) => Boolean(p.event_id)).length;
    const onBadges = partners.filter((p) => Boolean(p.show_on_event_badges)).length;
    return { published, featured, withLogo, missingLogo, clients, eventLinked, onBadges };
  }, [partners]);

  const partnersFilteredByLogo = useMemo(() => {
    if (logoFilter === 'missing') {
      return partners.filter((p) => !p.logo_url || !p.logo_url.trim());
    }
    if (logoFilter === 'has_logo') {
      return partners.filter((p) => Boolean(p.logo_url && p.logo_url.trim()));
    }
    return partners;
  }, [partners, logoFilter]);

  const gridFilteredPartners = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    return partnersFilteredByLogo.filter((row) => {
      if (q) {
        const hay = `${row.name} ${row.slug} ${row.category} ${row.website_url ?? ''} ${row.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (gridCategory !== 'all' && row.category !== gridCategory) return false;
      if (gridEvent === '__global__' && row.event_id) return false;
      if (gridEvent !== 'all' && gridEvent !== '__global__' && row.event_id !== gridEvent) return false;
      if (gridStatus === 'published' && !row.is_published) return false;
      if (gridStatus === 'hidden' && row.is_published) return false;
      if (gridStatus === 'home' && !row.featured_on_home) return false;
      if (gridStatus === 'badges' && !row.show_on_event_badges) return false;
      return true;
    });
  }, [partnersFilteredByLogo, gridSearch, gridCategory, gridEvent, gridStatus]);

  const gridSelectedRows = useMemo(
    () => gridFilteredPartners.filter((row) => gridSelectedIds.has(row.id)),
    [gridFilteredPartners, gridSelectedIds]
  );

  const gridActiveFilterCount = useMemo(() => {
    let count = 0;
    if (gridSearch.trim()) count += 1;
    if (gridCategory !== 'all') count += 1;
    if (gridEvent !== 'all') count += 1;
    if (gridStatus !== 'all') count += 1;
    return count;
  }, [gridSearch, gridCategory, gridEvent, gridStatus]);

  const urlCheck = useMemo(() => validateWebsiteUrl(form.website_url), [form.website_url]);

  const openCreateModal = () => {
    if (!canManage) {
      notify('error', 'You do not have permission to add partners, clients, or sponsors.');
      return;
    }
    const maxOrder = partners.reduce((acc, p) => Math.max(acc, p.display_order || 0), 0);
    setForm({
      ...EMPTY_FORM,
      display_order: maxOrder + 10,
    });
    setPreviewImgError(false);
    setModalOpen(true);
  };

  const openEditModal = (row: PartnerRow) => {
    if (!canManage) {
      notify('error', 'You do not have permission to edit partners, clients, or sponsors.');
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
      show_on_event_badges: Boolean(row.show_on_event_badges),
      is_published: row.is_published,
      display_order: row.display_order ?? 0,
    });
    setPreviewImgError(false);
    setModalOpen(true);
  };

  const processQuickLogoUpload = useCallback(
    async (row: PartnerRow, file: File | undefined | null) => {
      if (!file || !canManage || uploadingPartnerId) return;
      setUploadingPartnerId(row.id);
      try {
        const uploaded = await uploadImageAsWebp(file, 'partners', {
          maxWidth: 1200,
          maxHeight: 1200,
          quality: 0.88,
        });
        const { error } = await supabase
          .from('partners_sponsors')
          .update({ logo_url: uploaded.url })
          .eq('id', row.id);
        if (error) throw error;

        await logAudit(actor, {
          action: 'partner_sponsor.logo_upload',
          entityType: 'partners_sponsors',
          entityId: row.id,
          summary: `Uploaded logo for "${row.name}" (${uploaded.contentType === 'image/svg+xml' ? 'SVG' : 'WebP'}, ${formatFileSize(uploaded.webpBytes)})`,
        });
        const formatLabel = uploaded.contentType === 'image/svg+xml' ? 'SVG' : 'WebP';
        notify(
          'success',
          `Logo uploaded for "${row.name}" (${formatFileSize(uploaded.webpBytes)} ${formatLabel}) — now live on the website.`
        );
        await loadAll();
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : `Unable to upload logo for "${row.name}".`
        );
      } finally {
        setUploadingPartnerId(null);
        quickUploadTargetRef.current = null;
        if (quickFileInputRef.current) {
          quickFileInputRef.current.value = '';
        }
      }
    },
    [actor, canManage, loadAll, notify, uploadingPartnerId]
  );

  const triggerQuickLogoUpload = (row: PartnerRow) => {
    if (!canManage || uploadingPartnerId) return;
    quickUploadTargetRef.current = row;
    quickFileInputRef.current?.click();
  };

  const handleQuickFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = quickUploadTargetRef.current;
    if (target && file) {
      void processQuickLogoUpload(target, file);
    } else if (quickFileInputRef.current) {
      quickFileInputRef.current.value = '';
    }
  };

  const handleCardDragOver = (e: DragEvent<HTMLElement>, rowId: string) => {
    if (!canManage || uploadingPartnerId) return;
    e.preventDefault();
    if (dragOverCardId !== rowId) setDragOverCardId(rowId);
  };

  const handleCardDragLeave = (e: DragEvent<HTMLElement>, rowId: string) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (dragOverCardId === rowId) setDragOverCardId(null);
  };

  const handleCardDrop = (e: DragEvent<HTMLElement>, row: PartnerRow) => {
    e.preventDefault();
    setDragOverCardId(null);
    if (!canManage || uploadingPartnerId) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processQuickLogoUpload(row, file);
    }
  };

  const handleConfirmRemoveLogo = async () => {
    if (!canManage || !removeLogoConfirm) return;
    setSaving(true);
    try {
      const target = removeLogoConfirm;
      const { error } = await supabase
        .from('partners_sponsors')
        .update({ logo_url: null })
        .eq('id', target.id);
      if (error) throw error;
      await logAudit(actor, {
        action: 'partner_sponsor.logo_remove',
        entityType: 'partners_sponsors',
        entityId: target.id,
        summary: `Removed logo from "${target.name}"`,
      });
      notify('success', `Removed logo from "${target.name}". It now displays an institutional crest.`);
      setRemoveLogoConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to remove logo.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('error', 'You do not have permission to save partner records.');
      return;
    }
    if (!form.name.trim()) {
      notify('error', 'Organization name is required.');
      return;
    }
    if (!urlCheck.valid) {
      notify('error', urlCheck.reason || 'Please enter a valid website URL.');
      return;
    }

    setSaving(true);
    try {
      const normalizedSlug = slugify(form.slug.trim() || form.name) || slugify(form.name) || 'partner';
      const basePayload = {
        name: form.name.trim(),
        slug: normalizedSlug,
        category: form.category,
        logo_url: form.logo_url.trim() || null,
        website_url: urlCheck.normalized,
        description: form.description.trim() || null,
        event_id: form.event_id || null,
        featured_on_home: form.featured_on_home,
        is_published: form.is_published,
        display_order: Number(form.display_order) || 0,
      };
      const fullPayload = {
        ...basePayload,
        show_on_event_badges: form.show_on_event_badges,
      };

      if (form.id) {
        let { error } = await supabase
          .from('partners_sponsors')
          .update(fullPayload)
          .eq('id', form.id);

        let badgeColumnFallback = false;
        if (error && isMissingBadgeColumnError(error)) {
          badgeColumnFallback = true;
          const retry = await supabase
            .from('partners_sponsors')
            .update(basePayload)
            .eq('id', form.id);
          error = retry.error;
        }
        if (error) throw error;

        await logAudit(actor, {
          action: 'partner_sponsor.update',
          entityType: 'partners_sponsors',
          entityId: form.id,
          summary: `Updated partner/client/sponsor "${basePayload.name}" (${basePayload.category})`,
        });
        notify(
          badgeColumnFallback ? 'info' : 'success',
          badgeColumnFallback
            ? `Saved "${basePayload.name}", but apply Migration 013 to persist the Event Badges toggle.`
            : `Saved "${basePayload.name}".`
        );
      } else {
        let { data, error } = await supabase
          .from('partners_sponsors')
          .insert(fullPayload)
          .select('id')
          .single();

        let badgeColumnFallback = false;
        if (error && isMissingBadgeColumnError(error)) {
          badgeColumnFallback = true;
          const retry = await supabase
            .from('partners_sponsors')
            .insert(basePayload)
            .select('id')
            .single();
          data = retry.data;
          error = retry.error;
        }
        if (error) throw error;

        await logAudit(actor, {
          action: 'partner_sponsor.create',
          entityType: 'partners_sponsors',
          entityId: data?.id ?? null,
          summary: `Added partner/client/sponsor "${basePayload.name}" (${basePayload.category})`,
        });
        notify(
          badgeColumnFallback ? 'info' : 'success',
          badgeColumnFallback
            ? `Added "${basePayload.name}", but apply Migration 013 to persist the Event Badges toggle.`
            : `Added "${basePayload.name}" to Partners, Clients & Sponsors.`
        );
      }

      setModalOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save record.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleField = async (
    row: PartnerRow,
    field: 'is_published' | 'featured_on_home' | 'show_on_event_badges'
  ) => {
    if (!canManage) {
      notify('error', 'You do not have permission to update partners, clients, or sponsors.');
      return;
    }
    const currentValue = Boolean(row[field]);
    const nextValue = !currentValue;
    const patch =
      field === 'is_published'
        ? { is_published: nextValue }
        : field === 'featured_on_home'
          ? { featured_on_home: nextValue }
          : { show_on_event_badges: nextValue };

    const { error } = await supabase
      .from('partners_sponsors')
      .update(patch)
      .eq('id', row.id);
    if (error) {
      notify(
        'error',
        isMissingBadgeColumnError(error)
          ? 'Apply Migration 013 (013_partner_client_tier.sql) to enable the Show on Event Badges flag.'
          : error.message
      );
      return;
    }
    const summaryLabel =
      field === 'is_published'
        ? nextValue
          ? 'Published'
          : 'Hidden'
        : field === 'featured_on_home'
          ? nextValue
            ? 'Featured on Home'
            : 'Removed from Home'
          : nextValue
            ? 'Enabled on Event Badges'
            : 'Removed from Event Badges';

    await logAudit(actor, {
      action: `partner_sponsor.${field}`,
      entityType: 'partners_sponsors',
      entityId: row.id,
      summary: `${summaryLabel}: "${row.name}"`,
    });
    notify('success', `${summaryLabel}: "${row.name}".`);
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

  const handleBulkPublishToggle = async (
    rows: PartnerRow[],
    publish: boolean,
    clearSelection: () => void
  ) => {
    if (!canManage || rows.length === 0) return;
    setGridBulkBusy(true);
    try {
      const ids = rows.map((r) => r.id);
      const { error } = await supabase
        .from('partners_sponsors')
        .update({ is_published: publish })
        .in('id', ids);
      if (error) {
        notify('error', error.message);
        return;
      }
      await logAudit(actor, {
        action: publish ? 'partners_sponsors.bulk_publish' : 'partners_sponsors.bulk_hide',
        entityType: 'partners_sponsors',
        summary: `${publish ? 'Published' : 'Hidden'} ${ids.length} partner/client/sponsor record(s)`,
      });
      notify(
        'success',
        `${publish ? 'Published' : 'Hidden'} ${ids.length} partner/client/sponsor record(s).`
      );
      clearSelection();
      await loadAll();
    } finally {
      setGridBulkBusy(false);
    }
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
        throw new Error('Record could not be deleted.');
      }
      const isBulk = deleted.length > 1;
      await logAudit(actor, {
        action: isBulk ? 'partners_sponsors.bulk_delete' : 'partner_sponsor.delete',
        entityType: 'partners_sponsors',
        entityId: isBulk ? null : deleted[0].id,
        summary: isBulk
          ? `Deleted ${deleted.length} partner/client/sponsor record(s)`
          : `Deleted partner/client/sponsor "${deleted[0].name}"`,
      });
      notify(
        'success',
        isBulk
          ? `Deleted ${deleted.length} partner/client/sponsor record(s).`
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

  const toggleGridSelectRow = (id: string) => {
    setGridSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGridSelectAllVisible = () => {
    const visibleIds = gridFilteredPartners.map((r) => r.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => gridSelectedIds.has(id));
    if (allSelected) {
      setGridSelectedIds(new Set());
    } else {
      setGridSelectedIds(new Set(visibleIds));
    }
  };

  const clearGridSelection = () => setGridSelectedIds(new Set());

  const columns: TableColumn<PartnerRow>[] = [
    {
      key: 'name',
      label: 'Organization & Logo',
      sortable: true,
      isRowHeader: true,
      render: (row) => {
        const isUploadingThis = uploadingPartnerId === row.id;
        const safeUrl = row.website_url ? safeCmsHref(row.website_url, null) : null;
        const logoUrl = row.logo_url?.trim() || null;
        const hasRenderableLogo = Boolean(logoUrl && !brokenLogoUrls.has(logoUrl));
        return (
          <div className="flex items-center gap-3 min-w-0 max-w-[300px]">
            {hasRenderableLogo && logoUrl ? (
              <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-1.5 shrink-0">
                <img
                  src={logoUrl}
                  alt={`${row.name} logo`}
                  width={44}
                  height={44}
                  onError={() => markLogoBroken(logoUrl)}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            ) : (
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-amber-50 border border-dashed border-amber-300 text-[#92400E] font-bold text-xs shrink-0">
                {getInitials(row.name)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900 truncate" title={row.name}>
                {row.name}
              </p>
              {hasRenderableLogo ? (
                safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] -my-2 text-xs text-[#0C6460] hover:underline truncate max-w-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                  >
                    <span className="truncate">{safeUrl.replace(/^https?:\/\//i, '')}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-800 font-medium">
                    <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    Logo uploaded
                  </span>
                )
              ) : canManage ? (
                <button
                  type="button"
                  disabled={Boolean(uploadingPartnerId)}
                  onClick={() => triggerQuickLogoUpload(row)}
                  className="-ml-2 inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[#0C6460] hover:text-[#024526] underline underline-offset-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                >
                  {isUploadingThis ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" strokeWidth={2} aria-hidden="true" />
                      Uploading logo…
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      {logoUrl ? 'Logo broken · Re-upload' : 'Missing logo · Upload now'}
                    </>
                  )}
                </button>
              ) : (
                <p className="text-[11px] text-amber-800">
                  {logoUrl ? 'Logo failed to load (emblem fallback)' : 'Missing logo (emblem fallback)'}
                </p>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'category',
      label: 'Tier / Category',
      sortable: true,
      render: (row) => {
        const meta = TIER_META[row.category] ?? { label: row.category, shortLabel: row.category, tone: 'slate' as AdminTone };
        return <AdminStatusPill label={meta.shortLabel} tone={meta.tone} />;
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
          <AdminStatusPill label="Global · Home & About" tone="slate" />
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
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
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
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
    {
      key: 'is_published',
      label: 'Visibility & Placement',
      sortable: true,
      exportValue: (row) =>
        `${row.is_published ? 'Published' : 'Hidden'} | ${row.featured_on_home ? 'Home Featured' : 'Directory Only'} | ${row.show_on_event_badges ? 'Event Badges' : 'No Badges'}`,
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!canManage}
            aria-pressed={Boolean(row.is_published)}
            onClick={() => void handleToggleField(row, 'is_published')}
            aria-label={row.is_published ? `Hide ${row.name} from live site` : `Publish ${row.name} on live site`}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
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
            aria-pressed={Boolean(row.featured_on_home)}
            onClick={() => void handleToggleField(row, 'featured_on_home')}
            aria-label={
              row.featured_on_home
                ? `Remove ${row.name} from Home showcase`
                : `Feature ${row.name} on Home showcase`
            }
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
          >
            <AdminStatusPill
              label={row.featured_on_home ? 'Home' : 'Subpage'}
              tone={row.featured_on_home ? 'amber' : 'slate'}
            />
          </button>
          <button
            type="button"
            disabled={!canManage}
            aria-pressed={Boolean(row.show_on_event_badges)}
            onClick={() => void handleToggleField(row, 'show_on_event_badges')}
            aria-label={
              row.show_on_event_badges
                ? `Disable ${row.name} on event badges`
                : `Show ${row.name} on event badges`
            }
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
          >
            <AdminStatusPill
              label={row.show_on_event_badges ? 'Badges' : 'No Badge'}
              tone={row.show_on_event_badges ? 'teal' : 'slate'}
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
              disabled={Boolean(uploadingPartnerId)}
              onClick={() => triggerQuickLogoUpload(row)}
              className={`inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                row.logo_url
                  ? 'text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5]'
                  : 'text-white bg-[#0C6460] hover:bg-[#094F4C]'
              }`}
            >
              {uploadingPartnerId === row.id ? (
                <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              {row.logo_url ? 'Replace' : 'Upload Logo'}
            </button>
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
      onClick: (rows, clear) => handleBulkPublishToggle(rows, true, clear),
    },
    {
      label: 'Hide Selected',
      variant: 'default',
      icon: <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => handleBulkPublishToggle(rows, false, clear),
    },
    {
      label: 'Delete Selected',
      variant: 'danger',
      icon: <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />,
      onClick: (rows, clear) => setDeleteConfirm({ rows, clearSelection: clear }),
    },
  ];

  const formTierMeta = TIER_META[form.category] ?? {
    label: form.category,
    shortLabel: form.category,
    tone: 'slate' as AdminTone,
  };
  const showPreviewLogo = Boolean(form.logo_url.trim() && !previewImgError);

  return (
    <div className="space-y-6">
      {/* Shared hidden file picker for 1-click inline logo uploads */}
      <input
        ref={quickFileInputRef}
        type="file"
        accept={ACCEPTED_LOGO_TYPES}
        onChange={handleQuickFileChange}
        aria-label="Upload partner, client, or sponsor logo"
        className="sr-only"
      />

      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Partners, Clients & Sponsors' },
        ]}
        eyebrow="Ecosystem, Clients & Event Sponsorships"
        title="Partners, Clients & Sponsors Directory"
        description="Upload crisp organization logos, classify partners, corporate clients, and event sponsors, and synchronize changes live to the Homepage, About page, Event pages, and delegate badge sponsor strips."
        badge={!canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Add Partner, Client or Sponsor
            </button>
          ) : undefined
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Partners, clients, and sponsors summary metrics">
        <AdminKpiCard
          label="Total Directory Entries"
          value={formatNumber(partners.length)}
          hint={`${formatNumber(kpis.published)} live · ${formatNumber(kpis.clients)} client${kpis.clients === 1 ? '' : 's'}`}
          icon={<Handshake className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Logos Uploaded"
          value={`${formatNumber(kpis.withLogo)} / ${formatNumber(partners.length)}`}
          hint={
            kpis.missingLogo > 0
              ? `${formatNumber(kpis.missingLogo)} missing logo — click filter below`
              : 'All directory entries have uploaded logos'
          }
          icon={<ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpis.missingLogo > 0 ? 'amber' : 'emerald'}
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
          label="Events & Badge Strips"
          value={formatNumber(kpis.eventLinked)}
          hint={`${formatNumber(kpis.onBadges)} enabled on event badges`}
          icon={<BadgeCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Logo Status Filter Pills + Visual Card Grid / Table View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div
          role="group"
          aria-label="Filter entries by logo upload status"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-semibold text-slate-600 mr-1">Logo Status:</span>
          {(
            [
              { key: 'all', label: 'All Entries', count: partners.length },
              { key: 'missing', label: 'Missing Logo', count: kpis.missingLogo },
              { key: 'has_logo', label: 'Has Logo', count: kpis.withLogo },
            ] as const
          ).map((pill) => {
            const active = logoFilter === pill.key;
            const isAmberMissing = pill.key === 'missing' && pill.count > 0 && !active;
            return (
              <button
                key={pill.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setLogoFilter(pill.key);
                  clearGridSelection();
                }}
                className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  active
                    ? 'bg-[#024526] text-white border-[#024526]'
                    : isAmberMissing
                      ? 'bg-amber-50 text-[#92400E] border-amber-300 hover:bg-amber-100'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : isAmberMissing
                        ? 'bg-amber-200/70 text-[#78350F]'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {formatNumber(pill.count)}
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Switch between Card Grid and Table View"
          className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-1"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
              viewMode === 'grid'
                ? 'bg-white text-[#024526] shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Card Grid
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
              viewMode === 'table'
                ? 'bg-white text-[#024526] shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Table View
          </button>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="space-y-4">
          {/* Card Grid Search & Filter Bar */}
          <search
            aria-label="Search and filter partners, clients, and sponsors"
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label htmlFor={`${fid}-gsearch`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Search Directory
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id={`${fid}-gsearch`}
                    type="search"
                    value={gridSearch}
                    onChange={(e) => setGridSearch(e.target.value)}
                    placeholder="Search organization name, slug, website, summary…"
                    className="w-full min-h-[44px] pl-9 pr-11 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  {gridSearch && (
                    <button
                      type="button"
                      onClick={() => setGridSearch('')}
                      aria-label="Clear search"
                      className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-400 hover:text-slate-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="min-w-[175px]">
                <label htmlFor={`${fid}-gcat`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Tier
                </label>
                <select
                  id={`${fid}-gcat`}
                  value={gridCategory}
                  onChange={(e) => setGridCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Tiers</option>
                  {PARTNER_TIERS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-[175px]">
                <label htmlFor={`${fid}-gevt`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Scope / Event
                </label>
                <select
                  id={`${fid}-gevt`}
                  value={gridEvent}
                  onChange={(e) => setGridEvent(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Scopes</option>
                  <option value="__global__">Global (Homepage &amp; About)</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-[155px]">
                <label htmlFor={`${fid}-gstatus`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Placement
                </label>
                <select
                  id={`${fid}-gstatus`}
                  value={gridStatus}
                  onChange={(e) => setGridStatus(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="hidden">Hidden</option>
                  <option value="home">Featured on Home</option>
                  <option value="badges">Shown on Event Badges</option>
                </select>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {gridActiveFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setGridSearch('');
                      setGridCategory('all');
                      setGridEvent('all');
                      setGridStatus('all');
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Filter className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Reset ({gridActiveFilterCount})
                  </button>
                )}
                {canManage && gridFilteredPartners.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleGridSelectAllVisible}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <CheckSquare className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    {gridFilteredPartners.every((r) => gridSelectedIds.has(r.id))
                      ? 'Clear Selection'
                      : `Select All (${formatNumber(gridFilteredPartners.length)})`}
                  </button>
                )}
              </div>
            </div>

            {canManage && (
              <p className="mt-3 text-xs text-slate-600 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Tip: Drag and drop a PNG, SVG, WebP, or JPG logo directly onto any card below—or click{' '}
                  <strong className="text-slate-800">Upload Logo</strong>—to optimize to WebP and publish immediately.
                </span>
              </p>
            )}
          </search>

          {/* Sticky Bulk Action Bar for Card Grid */}
          {canManage && gridSelectedRows.length > 0 && (
            <div
              role="region"
              aria-label="Bulk selection actions"
              className="sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#0C6460]/40 bg-[#024526] text-white shadow-md"
            >
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold tabular-nums">
                  <CheckSquare className="w-4 h-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {formatNumber(gridSelectedRows.length)} of {formatNumber(gridFilteredPartners.length)} selected
                  </span>
                </span>
                <button
                  type="button"
                  onClick={clearGridSelection}
                  className="inline-flex items-center text-emerald-100/90 hover:text-white font-medium min-h-[44px] px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  Clear selection
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={gridBulkBusy}
                  onClick={() => void handleBulkPublishToggle(gridSelectedRows, true, clearGridSelection)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#024526] bg-white hover:bg-emerald-50 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Publish Selected
                </button>
                <button
                  type="button"
                  disabled={gridBulkBusy}
                  onClick={() => void handleBulkPublishToggle(gridSelectedRows, false, clearGridSelection)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Hide Selected
                </button>
                <button
                  type="button"
                  disabled={gridBulkBusy}
                  onClick={() =>
                    setDeleteConfirm({
                      rows: gridSelectedRows,
                      clearSelection: clearGridSelection,
                    })
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Delete Selected
                </button>
              </div>
            </div>
          )}

          {/* Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 motion-safe:animate-pulse"
                >
                  <div className="h-24 rounded-lg bg-slate-100" />
                  <div className="h-4 w-3/4 rounded bg-slate-100" />
                  <div className="h-3 w-1/2 rounded bg-slate-100" />
                  <div className="h-10 rounded-lg bg-slate-100" />
                </div>
              ))}
            </div>
          ) : gridFilteredPartners.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs">
              <AdminEmptyState
                icon={<Building2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No matching partners, clients, or sponsors"
                description={
                  logoFilter === 'missing'
                    ? 'Every organization matching your filters already has an uploaded logo.'
                    : 'Adjust your filters or add a new partner, client, or sponsor organization.'
                }
                action={
                  canManage ? (
                    <button
                      type="button"
                      onClick={openCreateModal}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                    >
                      <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Add Partner, Client or Sponsor
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {gridFilteredPartners.map((row) => {
                const meta = TIER_META[row.category] ?? {
                  label: row.category,
                  shortLabel: row.category,
                  tone: 'slate' as AdminTone,
                };
                const isSelected = gridSelectedIds.has(row.id);
                const isUploading = uploadingPartnerId === row.id;
                const isDragOver = dragOverCardId === row.id;
                const safeUrl = row.website_url ? safeCmsHref(row.website_url, null) : null;
                const logoUrl = row.logo_url?.trim() || null;
                const hasRenderableLogo = Boolean(logoUrl && !brokenLogoUrls.has(logoUrl));

                return (
                  <article
                    key={row.id}
                    onDragOver={(e) => handleCardDragOver(e, row.id)}
                    onDragLeave={(e) => handleCardDragLeave(e, row.id)}
                    onDrop={(e) => handleCardDrop(e, row)}
                    className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-xs transition-colors ${
                      isDragOver
                        ? 'border-2 border-[#0C6460] bg-[#EFFDFC]/70'
                        : isSelected
                          ? 'border-[#0C6460] ring-1 ring-[#0C6460]/30'
                          : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Card Top Bar: Selection Checkbox + Display Order */}
                      <div className="flex items-center justify-between gap-2">
                        {canManage ? (
                          <label className="inline-flex items-center gap-2 min-h-[44px] min-w-[44px] px-1 cursor-pointer text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleGridSelectRow(row.id)}
                              aria-label={`Select ${row.name}`}
                              className="w-4 h-4 accent-[#0C6460] rounded"
                            />
                            <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                              #{row.display_order}
                            </span>
                          </label>
                        ) : (
                          <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                            #{row.display_order}
                          </span>
                        )}

                        {canManage && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleAdjustOrder(row, -10)}
                              aria-label={`Move ${row.name} earlier`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowUp className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdjustOrder(row, 10)}
                              aria-label={`Move ${row.name} later`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowDown className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Uniform Crisp White Logo Stage (with Dropzone & Upload Feedback) */}
                      <div
                        className={`relative h-24 w-full rounded-xl flex items-center justify-center p-3 overflow-hidden transition-colors ${
                          hasRenderableLogo
                            ? 'bg-white border border-slate-200'
                            : 'bg-slate-50 border-2 border-dashed border-amber-300/90'
                        }`}
                      >
                        {isUploading ? (
                          <div className="flex flex-col items-center justify-center gap-1.5 text-[#0C6460]">
                            <Loader2
                              className="w-5 h-5 motion-safe:animate-spin"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="text-[11px] font-semibold">Optimizing &amp; uploading…</span>
                          </div>
                        ) : hasRenderableLogo && logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={`${row.name} logo`}
                            loading="lazy"
                            decoding="async"
                            onError={() => markLogoBroken(logoUrl)}
                            className="max-h-full max-w-full w-auto h-auto object-contain"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-center gap-1 px-2">
                            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-[#92400E] font-bold text-xs">
                              {getInitials(row.name)}
                            </span>
                            <span className="text-[11px] font-medium text-amber-900">
                              {isDragOver
                                ? 'Drop logo to upload'
                                : logoUrl
                                  ? 'Logo failed to load · Drop to replace'
                                  : 'No logo · Drop or upload'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Identity & Tier */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AdminStatusPill label={meta.shortLabel} tone={meta.tone} />
                          {row.event_id ? (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 max-w-full truncate"
                              title={eventTitleMap.get(row.event_id) ?? 'Linked Event'}
                            >
                              {eventTitleMap.get(row.event_id) ?? 'Linked Event'}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-500">Global</span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2" title={row.name}>
                          {row.name}
                        </h3>

                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 min-h-[44px] -my-2 text-xs text-[#0C6460] hover:underline max-w-full truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                          >
                            <span className="truncate">{safeUrl.replace(/^https?:\/\//i, '')}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>

                      {/* Quick 1-Click Visibility & Placement Toggles */}
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={Boolean(row.is_published)}
                          onClick={() => void handleToggleField(row, 'is_published')}
                          aria-label={row.is_published ? `Hide ${row.name}` : `Publish ${row.name}`}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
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
                          aria-pressed={Boolean(row.featured_on_home)}
                          onClick={() => void handleToggleField(row, 'featured_on_home')}
                          aria-label={
                            row.featured_on_home
                              ? `Remove ${row.name} from Home showcase`
                              : `Feature ${row.name} on Home showcase`
                          }
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
                        >
                          <AdminStatusPill
                            label={row.featured_on_home ? 'Home' : 'Subpage'}
                            tone={row.featured_on_home ? 'amber' : 'slate'}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={Boolean(row.show_on_event_badges)}
                          onClick={() => void handleToggleField(row, 'show_on_event_badges')}
                          aria-label={
                            row.show_on_event_badges
                              ? `Disable ${row.name} on event badges`
                              : `Show ${row.name} on event badges`
                          }
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
                        >
                          <AdminStatusPill
                            label={row.show_on_event_badges ? 'Badges' : 'No Badge'}
                            tone={row.show_on_event_badges ? 'teal' : 'slate'}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Action Footer */}
                    {canManage ? (
                      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(uploadingPartnerId)}
                          onClick={() => triggerQuickLogoUpload(row)}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                            row.logo_url
                              ? 'text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5]'
                              : 'text-white bg-[#0C6460] hover:bg-[#094F4C]'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>{row.logo_url ? 'Replace Logo' : 'Upload Logo'}</span>
                        </button>
                        {row.logo_url && (
                          <button
                            type="button"
                            onClick={() => setRemoveLogoConfirm(row)}
                            aria-label={`Remove logo from ${row.name}`}
                            title="Remove logo"
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-red-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          aria-label={`Edit ${row.name}`}
                          title="Edit details"
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <Edit3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirm({ rows: [row] })}
                          aria-label={`Delete ${row.name}`}
                          title="Delete entry"
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <AdminDataTable
          caption="TSL Partners, Clients and Sponsors Registry"
          data={partnersFilteredByLogo}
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
              label: 'Scope / Event',
              options: [
                { value: '__global__', label: 'Global (Homepage & About)' },
                ...events.map((ev) => ({ value: ev.id, label: ev.title })),
              ],
              predicate: (row, val) =>
                val === '__global__' ? !row.event_id : row.event_id === val,
            },
            {
              key: 'published',
              label: 'Placement',
              options: [
                { value: 'published', label: 'Published' },
                { value: 'hidden', label: 'Hidden' },
                { value: 'home', label: 'Featured on Home' },
                { value: 'badges', label: 'Shown on Event Badges' },
              ],
              predicate: (row, val) =>
                val === 'published'
                  ? row.is_published
                  : val === 'hidden'
                    ? !row.is_published
                    : val === 'home'
                      ? row.featured_on_home
                      : Boolean(row.show_on_event_badges),
            },
          ]}
          enableSelection={canManage}
          bulkActions={canManage ? bulkActions : undefined}
          csvFilename="tsl-partners-clients-sponsors.csv"
        />
      )}

      {/* CREATE / EDIT MODAL — Logo Upload & Live Light/Dark Previews Front-and-Center */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit: ${form.name}` : 'Add Partner, Client or Sponsor'}
        description="Upload an official logo, preview it on light and dark backgrounds, and publish immediately via Supabase Realtime."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="partner-sponsor-form"
              disabled={saving || !urlCheck.valid}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Add to Directory'}
            </button>
          </>
        }
      >
        <form id="partner-sponsor-form" onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* 1. PROMINENT LOGO UPLOAD & LIVE LIGHT / DARK BACKGROUND PREVIEW */}
          <section
            aria-label="Organization logo upload and live contrast preview"
            className="rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/45 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#024526]">
                  Official Organization Logo &amp; Live Preview
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload PNG, SVG, WebP, or JPG — transparent PNG/SVG recommended; auto-optimized to WebP in{' '}
                  <code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                    tsl-media/partners/
                  </code>
                  .
                </p>
              </div>
              {form.logo_url.trim() ? (
                <AdminStatusPill label="Logo Ready" tone="emerald" dot />
              ) : (
                <AdminStatusPill label="No Logo Uploaded Yet" tone="amber" />
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7">
                <AdminImageUploader
                  label="Upload Logo (Auto WebP · Preserves SVG & Transparency)"
                  value={form.logo_url}
                  onChange={(url) => setForm((p) => ({ ...p, logo_url: url }))}
                  folder="partners"
                  aspectHint="logo"
                  maxWidth={1200}
                  hint="Recommended: horizontal or square transparent PNG/SVG (at least 320px wide). Rendered uncropped (object-contain) on the public website."
                  disabled={saving}
                />
              </div>

              {/* Live Light & Dark Background Logo Preview Cards */}
              <div className="lg:col-span-5 space-y-3">
                <p className="text-xs font-semibold text-slate-700">
                  Live Surface Previews
                </p>

                {/* Light Background Card Preview */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <Sun className="w-3.5 h-3.5 text-amber-600" strokeWidth={1.75} aria-hidden="true" />
                      Light Website Card
                    </span>
                    <AdminStatusPill label={formTierMeta.shortLabel} tone={formTierMeta.tone} />
                  </div>
                  <div className="h-20 rounded-lg border border-slate-200/80 bg-white flex items-center justify-center p-2.5">
                    {showPreviewLogo ? (
                      <img
                        src={form.logo_url}
                        alt="Light surface logo preview"
                        onError={() => setPreviewImgError(true)}
                        className="max-h-full max-w-full w-auto h-auto object-contain"
                      />
                    ) : (
                      <span className="inline-flex items-center justify-center h-11 min-w-11 px-3 rounded-lg border border-[#0C6460]/20 bg-[#EFFDFC] font-bold text-xs text-[#024526]">
                        {getInitials(form.name || 'TSL')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {form.name.trim() || 'Organization Name Preview'}
                  </p>
                </div>

                {/* Dark Header & Badge Strip Preview */}
                <div className="rounded-xl border border-emerald-950/60 bg-[#024526] p-3 shadow-xs space-y-2 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-100">
                      <Moon className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
                      Dark Header &amp; Badge Preview
                    </span>
                    {form.show_on_event_badges && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-100 border border-emerald-300/30">
                        Badge Strip On
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-16 rounded-lg border border-white/15 bg-white/5 flex flex-col items-center justify-center p-2">
                      {showPreviewLogo ? (
                        <img
                          src={form.logo_url}
                          alt="Dark surface direct logo preview"
                          onError={() => setPreviewImgError(true)}
                          className="max-h-10 max-w-full w-auto h-auto object-contain"
                        />
                      ) : (
                        <span className="text-xs font-bold tracking-wider text-emerald-100">
                          {getInitials(form.name || 'TSL')}
                        </span>
                      )}
                      <span className="mt-0.5 text-[9px] text-emerald-200/80">On Dark</span>
                    </div>

                    <div className="h-16 rounded-lg border border-white/20 bg-white flex flex-col items-center justify-center p-2">
                      {showPreviewLogo ? (
                        <img
                          src={form.logo_url}
                          alt="Event badge white pill logo preview"
                          onError={() => setPreviewImgError(true)}
                          className="max-h-10 max-w-full w-auto h-auto object-contain"
                        />
                      ) : (
                        <span className="text-xs font-bold tracking-wider text-[#024526]">
                          {getInitials(form.name || 'TSL')}
                        </span>
                      )}
                      <span className="mt-0.5 text-[9px] text-slate-500">Badge Chip</span>
                    </div>
                  </div>
                </div>

                {previewImgError && form.logo_url.trim() && (
                  <p role="alert" className="flex items-start gap-1.5 text-[11px] text-red-700">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Preview could not load from the current logo URL. Upload a new file to fix.</span>
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 2. IDENTITY, TIER & SCOPE */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-pname`} className="block text-xs font-semibold text-slate-700 mb-1">
                Organization Name <span className="text-red-700">*</span>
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
                placeholder="Ghana Standards Authority (GSA)"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-pslug`} className="block text-xs font-semibold text-slate-700 mb-1">
                URL Slug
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
                Partner / Client / Sponsor Tier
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
                Visibility Scope
              </label>
              <select
                id={`${fid}-pevent`}
                value={form.event_id}
                onChange={(e) => setForm((p) => ({ ...p, event_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="">Global / Homepage &amp; About</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    Specific Event: {ev.title}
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

          <div>
            <label htmlFor={`${fid}-pdesc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Partnership, Client Engagement, or Sponsorship Summary
            </label>
            <textarea
              id={`${fid}-pdesc`}
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Concise institutional relationship, advisory engagement, or sponsorship scope…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {/* 3. PUBLISHING & PLACEMENT TOGGLES */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="block text-slate-900">Published Live</strong>
                <span className="text-slate-600">Visible on public pages</span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured_on_home}
                onChange={(e) => setForm((p) => ({ ...p, featured_on_home: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="block text-slate-900">Feature on Homepage</strong>
                <span className="text-slate-600">Show in top ecosystem band</span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_on_event_badges}
                onChange={(e) => setForm((p) => ({ ...p, show_on_event_badges: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="block text-slate-900">Show on Event Badges</strong>
                <span className="text-slate-600">Include on badge sponsor strip</span>
              </span>
            </label>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(removeLogoConfirm)}
        onClose={() => setRemoveLogoConfirm(null)}
        onConfirm={handleConfirmRemoveLogo}
        busy={saving}
        variant="warning"
        title="Remove Organization Logo"
        message={
          removeLogoConfirm
            ? `Remove the uploaded logo from "${removeLogoConfirm.name}"? The card will fall back to an institutional initials crest until a new logo is uploaded.`
            : ''
        }
        confirmLabel="Remove Logo"
      />

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleConfirmDelete}
        busy={saving}
        title={
          deleteConfirm && deleteConfirm.rows.length > 1
            ? `Delete ${deleteConfirm.rows.length} Directory Entries`
            : 'Delete Directory Entry'
        }
        message={
          deleteConfirm
            ? deleteConfirm.rows.length > 1
              ? `Permanently delete ${deleteConfirm.rows.length} selected partner, client, or sponsor entries? They will be removed immediately from the public website.`
              : `Permanently delete "${deleteConfirm.rows[0].name}" from Partners, Clients & Sponsors?`
            : ''
        }
        confirmLabel={
          deleteConfirm && deleteConfirm.rows.length > 1 ? 'Delete Selected' : 'Delete Entry'
        }
      />
    </div>
  );
}

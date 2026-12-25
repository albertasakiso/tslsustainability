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
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Filter,
  GraduationCap,
  LayoutGrid,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { Json, TableRow } from '../../../lib/database.types';
import { safeCmsHref } from '../../../lib/cmsSafety';
import { formatFileSize, uploadImageAsWebp } from '../../../lib/mediaUpload';
import { useAdmin } from '../../../components/admin/AdminContext';
import { AdminDataTable, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import { AdminImageUploader } from '../../../components/admin/AdminImageUploader';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminPaginationBar,
  AdminStatusPill,
  paginateItems,
} from '../../../components/admin/AdminPrimitives';
import { formatNumber, logAudit, slugify } from '../../../components/admin/adminUtils';

type TeamMemberRow = TableRow<'team_members'>;
type ViewMode = 'grid' | 'table';
type RoleFilter = 'all' | 'executive' | 'faculty' | 'signatory';
type StatusFilter = 'all' | 'published' | 'hidden';
type PortraitFilter = 'all' | 'has_portrait' | 'missing_portrait';
type TeamSortKey =
  | 'order_asc'
  | 'order_desc'
  | 'name_asc'
  | 'name_desc'
  | 'role_asc'
  | 'department_asc';

interface TeamFormState {
  id?: string;
  full_name: string;
  slug: string;
  role_title: string;
  department: string;
  credentials: string;
  linkedin_url: string;
  email: string;
  bio: string;
  photo_url: string;
  is_executive: boolean;
  is_faculty: boolean;
  is_signatory: boolean;
  is_published: boolean;
  display_order: number;
}

interface BatchPortraitItem {
  id: string;
  file: File;
  previewUrl: string;
  matchedMemberId: string;
  matchConfidence: 'exact' | 'fuzzy' | 'unmatched';
}

const EMPTY_FORM: TeamFormState = {
  full_name: '',
  slug: '',
  role_title: '',
  department: 'ESG Advisory & Leadership',
  credentials: '',
  linkedin_url: '',
  email: '',
  bio: '',
  photo_url: '',
  is_executive: true,
  is_faculty: false,
  is_signatory: false,
  is_published: true,
  display_order: 90,
};

const ACCEPTED_PORTRAIT_TYPES = 'image/webp,image/jpeg,image/png,image/avif,image/gif';

function getInitials(name: string): string {
  const tokens = name
    .replace(/\b(dr|mr|mrs|ms|prof|ing|rev|hon)\.?\b/gi, '')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return 'TSL';
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

function normalizeMatchTokens(raw: string): string[] {
  return slugify(raw.replace(/\.[^/.]+$/, ''))
    .split('-')
    .filter((tok) => tok.length > 1 && !['dr', 'mr', 'mrs', 'ms', 'ing', 'prof', 'photo', 'portrait', 'headshot'].includes(tok));
}

function matchFilenameToMember(
  filename: string,
  members: TeamMemberRow[]
): { memberId: string; confidence: 'exact' | 'fuzzy' | 'unmatched' } {
  const baseSlug = slugify(filename.replace(/\.[^/.]+$/, ''));
  if (!baseSlug) return { memberId: '', confidence: 'unmatched' };

  // 1. Exact slug or full-name slug match
  const exact = members.find(
    (m) => m.slug.toLowerCase() === baseSlug || slugify(m.full_name) === baseSlug
  );
  if (exact) return { memberId: exact.id, confidence: 'exact' };

  // 2. Partial slug inclusion (e.g. "henry-lotsu" matching "mr-henry-lotsu" or "lotsu-henry")
  const fileTokens = normalizeMatchTokens(filename);
  if (fileTokens.length === 0) return { memberId: '', confidence: 'unmatched' };

  let bestScore = 0;
  let bestMember: TeamMemberRow | null = null;

  for (const m of members) {
    const memberTokens = normalizeMatchTokens(`${m.slug} ${m.full_name}`);
    const uniqueMember = new Set(memberTokens);
    let overlap = 0;
    for (const ft of fileTokens) {
      if (uniqueMember.has(ft)) overlap += 2;
      else if (memberTokens.some((mt) => mt.includes(ft) || ft.includes(mt))) overlap += 1;
    }
    // Tie-breaker: prefer members currently missing a portrait
    const pendingBonus = !m.photo_url ? 0.25 : 0;
    const score = overlap + pendingBonus;
    if (overlap >= 2 && score > bestScore) {
      bestScore = score;
      bestMember = m;
    }
  }

  if (bestMember) {
    return { memberId: bestMember.id, confidence: 'fuzzy' };
  }
  return { memberId: '', confidence: 'unmatched' };
}

export function TeamFacultyManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const canManage = isSuperAdmin || hasPermission('cms.edit');
  const fid = useId();
  const batchInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<TeamMemberRow[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [portraitFilter, setPortraitFilter] = useState<PortraitFilter>('all');
  const [sortBy, setSortBy] = useState<TeamSortKey>('order_asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [gridPage, setGridPage] = useState(1);
  const [gridPageSize, setGridPageSize] = useState(8);
  const [syncingCms, setSyncingCms] = useState(false);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<TeamFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<TeamMemberRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Batch Portrait Dropzone Modal
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchDragging, setBatchDragging] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchPortraitItem[]>([]);
  const [batchUploading, setBatchUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; name: string } | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('team_members')
        .select('*')
        .order('display_order', { ascending: true })
        .order('full_name', { ascending: true });
      if (error) {
        notify('error', error.message);
        return;
      }
      setMembers(data ?? []);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  // Revoke object URLs on batch cleanup
  const clearBatchItems = useCallback(() => {
    setBatchItems((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  }, []);

  useEffect(() => {
    return () => {
      batchItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Automatically syncs published `team_members` back to `cms_sections (about/team)`
   * so AboutPage, /llms.txt, and /api/mcp stay 100% consistent.
   */
  const syncAboutTeamCmsSection = useCallback(
    async (opts?: { silent?: boolean }) => {
      setSyncingCms(true);
      try {
        const { data: latest, error: fetchErr } = await supabase
          .from('team_members')
          .select('*')
          .eq('is_published', true)
          .order('display_order', { ascending: true })
          .order('full_name', { ascending: true });

        if (fetchErr) throw fetchErr;

        const itemsPayload = (latest ?? []).map((m) => ({
          name: m.full_name,
          role: m.role_title,
          photo_url: m.photo_url || null,
          bio: m.bio || '',
          ...(m.email ? { email: m.email } : {}),
          ...(m.department ? { department: m.department } : {}),
          ...(m.credentials ? { credentials: m.credentials } : {}),
          ...(m.linkedin_url ? { linkedin_url: m.linkedin_url } : {}),
          slug: m.slug,
          is_executive: m.is_executive,
          is_faculty: m.is_faculty,
        })) as unknown as Json;

        const { data: existing } = await supabase
          .from('cms_sections')
          .select('id')
          .eq('page_slug', 'about')
          .eq('section_key', 'team')
          .maybeSingle();

        if (existing?.id) {
          const { error: updErr } = await supabase
            .from('cms_sections')
            .update({ items: itemsPayload, is_published: true })
            .eq('id', existing.id);
          if (updErr) throw updErr;
        } else {
          const { error: insErr } = await supabase.from('cms_sections').insert({
            page_slug: 'about',
            section_key: 'team',
            eyebrow: 'Leadership & Faculty',
            title: 'Leadership & Technical Practice Team',
            subtitle:
              'Experienced sustainability executives, compliance leaders, and ISSB technical faculty.',
            items: itemsPayload,
            sort_order: 50,
            is_published: true,
          });
          if (insErr) throw insErr;
        }

        if (!opts?.silent) {
          notify(
            'success',
            `Synced ${formatNumber((latest ?? []).length)} published profiles to About CMS, /llms.txt, and /api/mcp.`
          );
        }
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `About CMS sync warning: ${err.message}`
            : 'Unable to sync about/team CMS section.'
        );
      } finally {
        setSyncingCms(false);
      }
    },
    [notify]
  );

  const kpis = useMemo(() => {
    const published = members.filter((m) => m.is_published).length;
    const executives = members.filter((m) => m.is_executive).length;
    const faculty = members.filter((m) => m.is_faculty).length;
    const withPhoto = members.filter((m) => Boolean(m.photo_url && m.photo_url.trim())).length;
    const missingPhoto = members.length - withPhoto;
    const signatories = members.filter((m) => m.is_signatory).length;
    return { published, executives, faculty, withPhoto, missingPhoto, signatories };
  }, [members]);

  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set(members.map((m) => (m.department ?? '').trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [members]
  );

  const activeGridFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count += 1;
    if (roleFilter !== 'all') count += 1;
    if (departmentFilter !== 'all') count += 1;
    if (statusFilter !== 'all') count += 1;
    if (portraitFilter !== 'all') count += 1;
    return count;
  }, [searchQuery, roleFilter, departmentFilter, statusFilter, portraitFilter]);

  const resetGridFilters = () => {
    setSearchQuery('');
    setRoleFilter('all');
    setDepartmentFilter('all');
    setStatusFilter('all');
    setPortraitFilter('all');
    setGridPage(1);
  };

  useEffect(() => {
    setGridPage(1);
  }, [searchQuery, roleFilter, departmentFilter, statusFilter, portraitFilter, sortBy]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter === 'executive' && !m.is_executive) return false;
      if (roleFilter === 'faculty' && !m.is_faculty) return false;
      if (roleFilter === 'signatory' && !m.is_signatory) return false;
      if (departmentFilter !== 'all' && (m.department ?? '').trim() !== departmentFilter) {
        return false;
      }
      if (statusFilter === 'published' && !m.is_published) return false;
      if (statusFilter === 'hidden' && m.is_published) return false;
      const hasPortrait = Boolean(m.photo_url && m.photo_url.trim());
      if (portraitFilter === 'has_portrait' && !hasPortrait) return false;
      if (portraitFilter === 'missing_portrait' && hasPortrait) return false;
      if (!q) return true;
      return `${m.full_name} ${m.slug} ${m.role_title} ${m.department ?? ''} ${m.credentials ?? ''} ${m.email ?? ''} ${m.bio ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [members, roleFilter, departmentFilter, statusFilter, portraitFilter, searchQuery]);

  const sortedMembers = useMemo(() => {
    const copy = [...filteredMembers];
    copy.sort((a, b) => {
      switch (sortBy) {
        case 'order_desc':
          return (b.display_order ?? 0) - (a.display_order ?? 0) || a.full_name.localeCompare(b.full_name);
        case 'name_asc':
          return a.full_name.localeCompare(b.full_name);
        case 'name_desc':
          return b.full_name.localeCompare(a.full_name);
        case 'role_asc':
          return a.role_title.localeCompare(b.role_title) || a.full_name.localeCompare(b.full_name);
        case 'department_asc':
          return (
            (a.department ?? 'zzz').localeCompare(b.department ?? 'zzz') ||
            a.full_name.localeCompare(b.full_name)
          );
        case 'order_asc':
        default:
          return (a.display_order ?? 0) - (b.display_order ?? 0) || a.full_name.localeCompare(b.full_name);
      }
    });
    return copy;
  }, [filteredMembers, sortBy]);

  const gridSlice = useMemo(
    () => paginateItems(sortedMembers, gridPage, gridPageSize),
    [sortedMembers, gridPage, gridPageSize]
  );

  const openCreateModal = () => {
    if (!canManage) return;
    const maxOrder = members.reduce((max, m) => Math.max(max, m.display_order || 0), 0);
    setForm({ ...EMPTY_FORM, display_order: maxOrder + 10 });
    setModalOpen(true);
  };

  const openEditModal = (m: TeamMemberRow) => {
    if (!canManage) return;
    setForm({
      id: m.id,
      full_name: m.full_name,
      slug: m.slug,
      role_title: m.role_title,
      department: m.department ?? '',
      credentials: m.credentials ?? '',
      linkedin_url: m.linkedin_url ?? '',
      email: m.email ?? '',
      bio: m.bio ?? '',
      photo_url: m.photo_url ?? '',
      is_executive: m.is_executive,
      is_faculty: m.is_faculty,
      is_signatory: m.is_signatory,
      is_published: m.is_published,
      display_order: m.display_order,
    });
    setModalOpen(true);
  };

  const handleSaveMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!form.full_name.trim() || !form.role_title.trim()) {
      notify('error', 'Full name and role title are required.');
      return;
    }

    const linkedinTrimmed = form.linkedin_url.trim();
    const safeLinkedin = linkedinTrimmed ? safeCmsHref(linkedinTrimmed, null) : null;
    if (linkedinTrimmed && (!safeLinkedin || !/^https?:\/\//i.test(safeLinkedin))) {
      notify('error', 'LinkedIn URL must be a valid https:// link.');
      return;
    }

    setSaving(true);
    try {
      const normalizedSlug = slugify(form.slug.trim() || form.full_name) || 'team-member';
      const payload = {
        full_name: form.full_name.trim(),
        slug: normalizedSlug,
        role_title: form.role_title.trim(),
        department: form.department.trim() || null,
        credentials: form.credentials.trim() || null,
        linkedin_url: safeLinkedin,
        email: form.email.trim().toLowerCase() || null,
        bio: form.bio.trim() || null,
        photo_url: form.photo_url.trim() || null,
        is_executive: form.is_executive,
        is_faculty: form.is_faculty,
        is_signatory: form.is_signatory,
        is_published: form.is_published,
        display_order: Number(form.display_order) || 0,
      };

      if (form.id) {
        const { error } = await supabase
          .from('team_members')
          .update(payload)
          .eq('id', form.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'team_member.update',
          entityType: 'team_members',
          entityId: form.id,
          summary: `Updated team member "${payload.full_name}" (${payload.role_title})`,
        });
        notify('success', `Saved "${payload.full_name}" and synced live About/AI directory.`);
      } else {
        const { data, error } = await supabase
          .from('team_members')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'team_member.create',
          entityType: 'team_members',
          entityId: data?.id ?? null,
          summary: `Added team member "${payload.full_name}" (${payload.role_title})`,
        });
        notify('success', `Added "${payload.full_name}" and synced live About/AI directory.`);
      }

      setModalOpen(false);
      await loadMembers();
      await syncAboutTeamCmsSection({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save team member.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFlag = async (
    m: TeamMemberRow,
    field: 'is_published' | 'is_executive' | 'is_faculty' | 'is_signatory'
  ) => {
    if (!canManage) return;
    const nextVal = !m[field];
    const patch =
      field === 'is_published'
        ? { is_published: nextVal }
        : field === 'is_executive'
          ? { is_executive: nextVal }
          : field === 'is_faculty'
            ? { is_faculty: nextVal }
            : { is_signatory: nextVal };
    const { error } = await supabase
      .from('team_members')
      .update(patch)
      .eq('id', m.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `team_member.${field}`,
      entityType: 'team_members',
      entityId: m.id,
      summary: `Set ${field}=${nextVal} for "${m.full_name}"`,
    });
    await loadMembers();
    await syncAboutTeamCmsSection({ silent: true });
  };

  const handleAdjustOrder = async (m: TeamMemberRow, delta: number) => {
    if (!canManage) return;
    const nextOrder = Math.max(0, (m.display_order ?? 0) + delta);
    const { error } = await supabase
      .from('team_members')
      .update({ display_order: nextOrder })
      .eq('id', m.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await loadMembers();
    await syncAboutTeamCmsSection({ silent: true });
  };

  const handleConfirmDelete = async () => {
    if (!canManage || !deleteTarget) return;
    setDeleting(true);
    try {
      const target = deleteTarget;
      const { error } = await supabase.from('team_members').delete().eq('id', target.id);
      if (error) throw error;
      await logAudit(actor, {
        action: 'team_member.delete',
        entityType: 'team_members',
        entityId: target.id,
        summary: `Deleted team member "${target.full_name}"`,
      });
      notify('success', `Removed "${target.full_name}" and updated About/AI directory.`);
      setDeleteTarget(null);
      await loadMembers();
      await syncAboutTeamCmsSection({ silent: true });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete team member.');
    } finally {
      setDeleting(false);
    }
  };

  // Batch Portrait Dropzone handlers
  const addBatchFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      notify('error', 'Select valid image files (JPEG, PNG, WebP, AVIF, or GIF).');
      return;
    }
    const prepared: BatchPortraitItem[] = incoming.map((file, idx) => {
      const match = matchFilenameToMember(file.name, members);
      return {
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
        matchedMemberId: match.memberId,
        matchConfidence: match.confidence,
      };
    });
    setBatchItems((prev) => [...prev, ...prepared]);
  };

  const handleBatchDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setBatchDragging(false);
    if (batchUploading) return;
    if (e.dataTransfer.files?.length) {
      addBatchFiles(e.dataTransfer.files);
    }
  };

  const handleBatchFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      addBatchFiles(e.target.files);
    }
    if (batchInputRef.current) batchInputRef.current.value = '';
  };

  const handleConfirmBatchPortraits = async () => {
    if (!canManage || batchUploading) return;
    const matched = batchItems.filter((item) => Boolean(item.matchedMemberId));
    if (matched.length === 0) {
      notify('error', 'Match at least one portrait file to a team member before uploading.');
      return;
    }

    setBatchUploading(true);
    let succeeded = 0;
    const failures: string[] = [];

    try {
      for (let i = 0; i < matched.length; i += 1) {
        const item = matched[i];
        const target = members.find((m) => m.id === item.matchedMemberId);
        if (!target) continue;
        setBatchProgress({ current: i + 1, total: matched.length, name: target.full_name });

        try {
          const uploaded = await uploadImageAsWebp(item.file, 'team', {
            maxWidth: 900,
            maxHeight: 900,
            quality: 0.88,
          });
          const { error } = await supabase
            .from('team_members')
            .update({ photo_url: uploaded.url })
            .eq('id', target.id);
          if (error) throw error;
          succeeded += 1;
        } catch (err) {
          failures.push(
            `${target.full_name} (${item.file.name}): ${err instanceof Error ? err.message : 'Upload failed'}`
          );
        }
      }

      if (succeeded > 0) {
        await logAudit(actor, {
          action: 'team_members.batch_portrait_upload',
          entityType: 'team_members',
          summary: `Batch uploaded ${succeeded} executive/faculty portrait(s) as WebP`,
          metadata: { succeeded, failed: failures.length },
        });
        await loadMembers();
        await syncAboutTeamCmsSection({ silent: true });
      }

      if (failures.length > 0) {
        notify(
          'error',
          `Uploaded ${succeeded} portrait(s), but ${failures.length} failed: ${failures[0]}`
        );
      } else {
        notify(
          'success',
          `Uploaded ${succeeded} portrait${succeeded === 1 ? '' : 's'} as WebP and synced About CMS.`
        );
        clearBatchItems();
        setBatchOpen(false);
      }
    } finally {
      setBatchProgress(null);
      setBatchUploading(false);
    }
  };

  const columns: TableColumn<TeamMemberRow>[] = [
    {
      key: 'full_name',
      label: 'Leader / Faculty',
      sortable: true,
      isRowHeader: true,
      render: (m) => (
        <div className="flex items-center gap-3 min-w-0 max-w-[280px]">
          {m.photo_url ? (
            <img
              src={m.photo_url}
              alt={m.full_name}
              width={44}
              height={44}
              className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-amber-50 border border-dashed border-amber-300 text-[#92400E] font-bold text-xs shrink-0">
              {getInitials(m.full_name)}
            </span>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate">{m.full_name}</p>
            <p className="text-xs text-slate-600 truncate">{m.role_title}</p>
            {m.department && (
              <p className="text-[11px] text-slate-500 truncate">{m.department}</p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'slug',
      label: 'Roles & Badges',
      exportValue: (m) =>
        [
          m.is_executive ? 'Executive' : null,
          m.is_faculty ? 'Faculty' : null,
          m.is_signatory ? 'Signatory' : null,
        ]
          .filter(Boolean)
          .join(', ') || 'Team',
      render: (m) => (
        <div className="flex flex-wrap gap-1">
          {m.is_executive && <AdminStatusPill label="Executive" tone="forest" />}
          {m.is_faculty && <AdminStatusPill label="Faculty" tone="teal" />}
          {m.is_signatory && <AdminStatusPill label="Signatory" tone="amber" />}
        </div>
      ),
    },
    {
      key: 'photo_url',
      label: 'Portrait',
      sortable: true,
      sortValue: (m) => (m.photo_url && m.photo_url.trim() ? 1 : 0),
      exportValue: (m) => (m.photo_url && m.photo_url.trim() ? 'Portrait Ready' : 'Missing Portrait'),
      render: (m) => (
        <AdminStatusPill
          label={m.photo_url ? 'Portrait Ready' : 'Pending Portrait'}
          tone={m.photo_url ? 'emerald' : 'amber'}
          dot
        />
      ),
    },
    {
      key: 'is_published',
      label: 'Visibility',
      sortable: true,
      exportValue: (m) => (m.is_published ? 'Published' : 'Hidden'),
      render: (m) => (
        <AdminStatusPill
          label={m.is_published ? 'Published' : 'Hidden'}
          tone={m.is_published ? 'emerald' : 'slate'}
          dot={m.is_published}
        />
      ),
    },
    {
      key: 'display_order',
      label: 'Order',
      sortable: true,
      align: 'right',
      render: (m) => <span className="font-mono text-xs tabular-nums">#{m.display_order}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (m) =>
        canManage ? (
          <div className="inline-flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => openEditModal(m)}
              aria-label={`Edit ${m.full_name}`}
              className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(m)}
              aria-label={`Delete ${m.full_name}`}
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

  const matchedBatchCount = useMemo(
    () => batchItems.filter((item) => Boolean(item.matchedMemberId)).length,
    [batchItems]
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Team & Faculty' },
        ]}
        eyebrow="Leadership & TSL Academy Faculty"
        title="Executive Leadership & Faculty Directory"
        description="Manage TSL Sustainability's official leadership profiles, ISSB faculty, and certificate signatories. Every update syncs live to About, /llms.txt, and /api/mcp."
        badge={
          !canManage ? <AdminStatusPill label="Read-Only Access" tone="slate" /> : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <>
                <button
                  type="button"
                  disabled={syncingCms}
                  onClick={() => void syncAboutTeamCmsSection()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${syncingCms ? 'motion-safe:animate-spin' : ''}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Sync to About &amp; AI Feeds
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearBatchItems();
                    setBatchOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg"
                >
                  <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Batch Upload Portraits
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Add Team Member
                </button>
              </>
            )}
          </div>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Team and faculty summary metrics">
        <AdminKpiCard
          label="Total Profiles"
          value={formatNumber(members.length)}
          hint={`${formatNumber(kpis.published)} published live`}
          icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Executive Leadership"
          value={formatNumber(kpis.executives)}
          hint={`${formatNumber(kpis.signatories)} certificate signatories`}
          icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Academy Faculty"
          value={formatNumber(kpis.faculty)}
          hint="Facilitators & technical leads"
          icon={<GraduationCap className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Portrait Readiness"
          value={`${formatNumber(kpis.withPhoto)} / ${formatNumber(members.length)}`}
          hint={
            kpis.missingPhoto > 0
              ? `${formatNumber(kpis.missingPhoto)} awaiting portrait photo`
              : 'All profiles have WebP portraits'
          }
          icon={<UserCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpis.missingPhoto > 0 ? 'amber' : 'emerald'}
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Filter & View Switch Toolbar */}
      {viewMode === 'grid' ? (
        <search className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Filter team roles" className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: 'all', label: `All (${formatNumber(members.length)})` },
                  { key: 'executive', label: `Executive (${formatNumber(kpis.executives)})` },
                  { key: 'faculty', label: `Faculty (${formatNumber(kpis.faculty)})` },
                  { key: 'signatory', label: `Signatories (${formatNumber(kpis.signatories)})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  aria-pressed={roleFilter === pill.key}
                  onClick={() => {
                    setRoleFilter(pill.key);
                    setGridPage(1);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    roleFilter === pill.key
                      ? 'bg-[#0C6460] text-white border-[#0C6460]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Layout view mode"
              className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                aria-pressed={true}
                onClick={() => setViewMode('grid')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold rounded-md transition-colors bg-white text-[#0C6460] shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Cards
              </button>
              <button
                type="button"
                aria-pressed={false}
                onClick={() => setViewMode('table')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold rounded-md transition-colors text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Table2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Table
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
            <div className="flex-1 min-w-[220px]">
              <label htmlFor={`${fid}-search`} className="block text-xs font-semibold text-slate-600 mb-1">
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
                    setGridPage(1);
                  }}
                  placeholder="Search name, role, department, credentials, email…"
                  autoComplete="off"
                  className="w-full min-h-[44px] pl-9 pr-11 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setGridPage(1);
                    }}
                    aria-label="Clear search query"
                    className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 text-slate-500 hover:text-slate-800 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-[165px]">
              <label htmlFor={`${fid}-dept-filter`} className="block text-xs font-semibold text-slate-600 mb-1">
                Department
              </label>
              <select
                id={`${fid}-dept-filter`}
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setGridPage(1);
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="all">All Departments</option>
                {departmentOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[140px]">
              <label htmlFor={`${fid}-status-filter`} className="block text-xs font-semibold text-slate-600 mb-1">
                Status
              </label>
              <select
                id={`${fid}-status-filter`}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setGridPage(1);
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="hidden">Hidden</option>
              </select>
            </div>

            <div className="min-w-[155px]">
              <label htmlFor={`${fid}-portrait-filter`} className="block text-xs font-semibold text-slate-600 mb-1">
                Portrait
              </label>
              <select
                id={`${fid}-portrait-filter`}
                value={portraitFilter}
                onChange={(e) => {
                  setPortraitFilter(e.target.value as PortraitFilter);
                  setGridPage(1);
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="all">All Portraits</option>
                <option value="has_portrait">Has Portrait ({formatNumber(kpis.withPhoto)})</option>
                <option value="missing_portrait">Missing Portrait ({formatNumber(kpis.missingPhoto)})</option>
              </select>
            </div>

            <div className="min-w-[175px]">
              <label htmlFor={`${fid}-sort`} className="block text-xs font-semibold text-slate-600 mb-1">
                Sort By
              </label>
              <select
                id={`${fid}-sort`}
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as TeamSortKey);
                  setGridPage(1);
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="order_asc">Display Order (Low–High)</option>
                <option value="order_desc">Display Order (High–Low)</option>
                <option value="name_asc">Name (A–Z)</option>
                <option value="name_desc">Name (Z–A)</option>
                <option value="role_asc">Role Title (A–Z)</option>
                <option value="department_asc">Department (A–Z)</option>
              </select>
            </div>

            {activeGridFilterCount > 0 && (
              <button
                type="button"
                onClick={resetGridFilters}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Filter className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Reset ({activeGridFilterCount})
              </button>
            )}
          </div>
        </search>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600 tabular-nums">
            Showing table directory ({formatNumber(members.length)} total profiles)
          </p>
          <div
            role="group"
            aria-label="Layout view mode"
            className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              aria-pressed={false}
              onClick={() => setViewMode('grid')}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold rounded-md transition-colors text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Cards
            </button>
            <button
              type="button"
              aria-pressed={true}
              onClick={() => setViewMode('table')}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 text-xs font-semibold rounded-md transition-colors bg-white text-[#0C6460] shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Table2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Table
            </button>
          </div>
        </div>
      )}

      {/* CARD GRID VIEW */}
      {viewMode === 'grid' ? (
        sortedMembers.length === 0 && !loading ? (
          <div className="bg-white border border-slate-200 rounded-xl">
            <AdminEmptyState
              icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              title="No matching team or faculty profiles"
              description="Adjust your filters or add a new executive or TSL Academy faculty profile."
              action={
                activeGridFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={resetGridFilters}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Reset Filters
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {gridSlice.items.map((m) => {
                const safeLinkedin = m.linkedin_url ? safeCmsHref(m.linkedin_url, null) : null;
                return (
                  <article
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {m.photo_url ? (
                            <img
                              src={m.photo_url}
                              alt={m.full_name}
                              width={60}
                              height={60}
                              loading="lazy"
                              className="w-15 h-15 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <span className="inline-flex items-center justify-center w-15 h-15 rounded-xl bg-amber-50 border-2 border-dashed border-amber-300 text-[#92400E] font-bold text-base shrink-0">
                              {getInitials(m.full_name)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                              #{m.display_order} · {m.slug}
                            </span>
                            <h3 className="text-sm font-bold text-slate-900 leading-snug">
                              {m.full_name}
                            </h3>
                            <p className="text-xs font-medium text-[#0C6460]">{m.role_title}</p>
                          </div>
                        </div>

                        {canManage && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleAdjustOrder(m, -10)}
                              aria-label={`Move ${m.full_name} earlier`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdjustOrder(m, 10)}
                              aria-label={`Move ${m.full_name} later`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {(m.department || m.credentials) && (
                        <div className="text-xs text-slate-600 space-y-0.5">
                          {m.department && <p className="font-medium text-slate-700">{m.department}</p>}
                          {m.credentials && (
                            <p className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                              <Award className="w-3.5 h-3.5 text-[#B45309] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>{m.credentials}</span>
                            </p>
                          )}
                        </div>
                      )}

                      {m.bio && (
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{m.bio}</p>
                      )}

                      {(m.email || safeLinkedin) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {m.email && (
                            <span className="inline-flex items-center gap-1 text-slate-600 truncate">
                              <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                              {m.email}
                            </span>
                          )}
                          {safeLinkedin && (
                            <a
                              href={safeLinkedin}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#0C6460] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              LinkedIn
                              <ExternalLink className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      )}

                      {/* Quick Role & Publish Toggle Pills */}
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={m.is_published}
                          onClick={() => void handleToggleFlag(m, 'is_published')}
                          className="inline-flex items-center justify-center min-h-[44px] px-0.5 rounded-lg disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <AdminStatusPill
                            label={m.is_published ? 'Published' : 'Hidden'}
                            tone={m.is_published ? 'emerald' : 'slate'}
                            dot={m.is_published}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={m.is_executive}
                          onClick={() => void handleToggleFlag(m, 'is_executive')}
                          className="inline-flex items-center justify-center min-h-[44px] px-0.5 rounded-lg disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <AdminStatusPill
                            label={m.is_executive ? 'Executive' : 'Non-Exec'}
                            tone={m.is_executive ? 'forest' : 'slate'}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={m.is_faculty}
                          onClick={() => void handleToggleFlag(m, 'is_faculty')}
                          className="inline-flex items-center justify-center min-h-[44px] px-0.5 rounded-lg disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <AdminStatusPill
                            label={m.is_faculty ? 'Academy Faculty' : 'No Faculty Tag'}
                            tone={m.is_faculty ? 'teal' : 'slate'}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={!canManage}
                          aria-pressed={m.is_signatory}
                          onClick={() => void handleToggleFlag(m, 'is_signatory')}
                          className="inline-flex items-center justify-center min-h-[44px] px-0.5 rounded-lg disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <AdminStatusPill
                            label={m.is_signatory ? 'Signatory' : 'Non-Signatory'}
                            tone={m.is_signatory ? 'amber' : 'slate'}
                          />
                        </button>
                      </div>
                    </div>

                    {canManage && (
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Edit Profile &amp; Portrait
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          aria-label={`Delete ${m.full_name}`}
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <AdminPaginationBar
              totalItems={sortedMembers.length}
              page={gridSlice.page}
              pageSize={gridPageSize}
              onPageChange={setGridPage}
              onPageSizeChange={setGridPageSize}
              pageSizeOptions={[8, 16, 32]}
              itemLabel="profiles"
              sizeLabel="Profiles per page"
              ariaLabel="Team and faculty card grid pagination"
            />
          </div>
        )
      ) : (
        <AdminDataTable
          caption="TSL Leadership and Faculty Directory"
          data={members}
          columns={columns}
          getRowId={(m) => m.id}
          loading={loading}
          searchPlaceholder="Search name, role, department, credentials, email…"
          searchAccessor={(m) =>
            `${m.full_name} ${m.slug} ${m.role_title} ${m.department ?? ''} ${m.credentials ?? ''} ${m.email ?? ''} ${m.bio ?? ''}`
          }
          filters={[
            {
              key: 'role',
              label: 'Role',
              options: [
                { value: 'executive', label: 'Executive' },
                { value: 'faculty', label: 'Academy Faculty' },
                { value: 'signatory', label: 'Certificate Signatory' },
              ],
              predicate: (m, v) =>
                v === 'executive'
                  ? m.is_executive
                  : v === 'faculty'
                    ? m.is_faculty
                    : m.is_signatory,
            },
            {
              key: 'department',
              label: 'Department',
              options: departmentOptions.map((dept) => ({ value: dept, label: dept })),
              predicate: (m, v) => (m.department ?? '').trim() === v,
            },
            {
              key: 'status',
              label: 'Status',
              options: [
                { value: 'published', label: 'Published' },
                { value: 'hidden', label: 'Hidden' },
              ],
              predicate: (m, v) => (v === 'published' ? m.is_published : !m.is_published),
            },
            {
              key: 'portrait',
              label: 'Portrait',
              options: [
                { value: 'has_portrait', label: 'Has Portrait' },
                { value: 'missing_portrait', label: 'Missing Portrait' },
              ],
              predicate: (m, v) => {
                const hasPortrait = Boolean(m.photo_url && m.photo_url.trim());
                return v === 'has_portrait' ? hasPortrait : !hasPortrait;
              },
            },
          ]}
          defaultSortKey="display_order"
          defaultSortDir="asc"
          defaultPageSize={10}
          enableSelection={false}
          csvFilename="tsl-team-faculty.csv"
        />
      )}

      {/* ADD / EDIT TEAM MEMBER MODAL */}
      <AdminDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? `Edit Profile — ${form.full_name}` : 'Add Team Member or Academy Faculty'}
        description="Updates save to public.team_members and automatically refresh the live About page and AI discovery endpoints."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="team-member-form"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {saving ? 'Saving & Syncing…' : 'Save Profile'}
            </button>
          </>
        }
      >
        <form id="team-member-form" onSubmit={(e) => void handleSaveMember(e)} className="space-y-5">
          <AdminImageUploader
            label="Official Executive / Faculty Portrait"
            value={form.photo_url}
            onChange={(url) => setForm((p) => ({ ...p, photo_url: url }))}
            folder="team"
            aspectHint="square"
            maxWidth={900}
            disabled={saving}
            hint="Auto-converted to WebP in tsl-media/team/. Leave empty to render an institutional monogram crest."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-tm-name`} className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-tm-name`}
                type="text"
                required
                value={form.full_name}
                onChange={(e) => {
                  const next = e.target.value;
                  setForm((p) => ({
                    ...p,
                    full_name: next,
                    slug: p.id ? p.slug : slugify(next),
                  }));
                }}
                placeholder="Mr. Henry Lotsu"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-slug`} className="block text-xs font-semibold text-slate-700 mb-1">
                Profile Slug (Used for Batch Portrait Matching)
              </label>
              <input
                id={`${fid}-tm-slug`}
                type="text"
                required
                spellCheck={false}
                value={form.slug}
                onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                placeholder="henry-lotsu"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-role`} className="block text-xs font-semibold text-slate-700 mb-1">
                Role Title <span className="text-red-700">*</span>
              </label>
              <input
                id={`${fid}-tm-role`}
                type="text"
                required
                value={form.role_title}
                onChange={(e) => setForm((p) => ({ ...p, role_title: e.target.value }))}
                placeholder="Chief Financial Officer"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-dept`} className="block text-xs font-semibold text-slate-700 mb-1">
                Department / Practice Area
              </label>
              <input
                id={`${fid}-tm-dept`}
                type="text"
                value={form.department}
                onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                placeholder="Finance & Corporate Governance"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-cred`} className="block text-xs font-semibold text-slate-700 mb-1">
                Credentials / Accreditations
              </label>
              <input
                id={`${fid}-tm-cred`}
                type="text"
                value={form.credentials}
                onChange={(e) => setForm((p) => ({ ...p, credentials: e.target.value }))}
                placeholder="CA (GH), ISSB FSA Credential…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-email`} className="block text-xs font-semibold text-slate-700 mb-1">
                Public Contact Email (Optional)
              </label>
              <input
                id={`${fid}-tm-email`}
                type="email"
                spellCheck={false}
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Leave blank unless publicly listed"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-li`} className="block text-xs font-semibold text-slate-700 mb-1">
                LinkedIn Profile URL (Optional)
              </label>
              <input
                id={`${fid}-tm-li`}
                type="url"
                spellCheck={false}
                value={form.linkedin_url}
                onChange={(e) => setForm((p) => ({ ...p, linkedin_url: e.target.value }))}
                placeholder="https://www.linkedin.com/in/…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-tm-ord`} className="block text-xs font-semibold text-slate-700 mb-1">
                Display Order (lower appears first)
              </label>
              <input
                id={`${fid}-tm-ord`}
                type="number"
                min={0}
                value={form.display_order}
                onChange={(e) =>
                  setForm((p) => ({ ...p, display_order: Number(e.target.value) || 0 }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${fid}-tm-bio`} className="block text-xs font-semibold text-slate-700 mb-1">
              Executive Biography
            </label>
            <textarea
              id={`${fid}-tm-bio`}
              rows={4}
              value={form.bio}
              onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
              placeholder="Factual biography covering ESG expertise, advisory mandates, and institutional leadership…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_executive}
                onChange={(e) => setForm((p) => ({ ...p, is_executive: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460]"
              />
              <span className="text-xs">
                <strong className="block text-slate-900">Executive</strong>
                <span className="text-slate-600">Leadership roster</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_faculty}
                onChange={(e) => setForm((p) => ({ ...p, is_faculty: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460]"
              />
              <span className="text-xs">
                <strong className="block text-slate-900">Academy Faculty</strong>
                <span className="text-slate-600">Course facilitator</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_signatory}
                onChange={(e) => setForm((p) => ({ ...p, is_signatory: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460]"
              />
              <span className="text-xs">
                <strong className="block text-slate-900">Certificate Signatory</strong>
                <span className="text-slate-600">Authorized signer</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460]"
              />
              <span className="text-xs">
                <strong className="block text-slate-900">Published Live</strong>
                <span className="text-slate-600">Show on /about</span>
              </span>
            </label>
          </div>
        </form>
      </AdminDialog>

      {/* BATCH PORTRAIT DROPZONE MODAL */}
      <AdminDialog
        open={batchOpen}
        onClose={() => {
          if (!batchUploading) {
            clearBatchItems();
            setBatchOpen(false);
          }
        }}
        title="Batch Portrait Dropzone (Auto-Matches Team Slugs)"
        description="Drop portrait images named after team members (e.g. henry-lotsu.jpg, dyson-jumpah.png) to auto-match, convert to WebP, and sync live."
        size="lg"
        lightDismiss={!batchUploading}
        footer={
          <>
            <button
              type="button"
              disabled={batchUploading}
              onClick={() => {
                clearBatchItems();
                setBatchOpen(false);
              }}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={batchUploading || matchedBatchCount === 0}
              onClick={() => void handleConfirmBatchPortraits()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50"
            >
              {batchUploading ? (
                <>
                  <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  {batchProgress
                    ? `Uploading ${batchProgress.current} of ${batchProgress.total}…`
                    : 'Uploading…'}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  Confirm &amp; Upload {formatNumber(matchedBatchCount)} Matched Portrait
                  {matchedBatchCount === 1 ? '' : 's'}
                </>
              )}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <input
            ref={batchInputRef}
            type="file"
            multiple
            accept={ACCEPTED_PORTRAIT_TYPES}
            onChange={handleBatchFileChange}
            className="sr-only"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!batchUploading) setBatchDragging(true);
            }}
            onDragLeave={() => setBatchDragging(false)}
            onDrop={handleBatchDrop}
            className={`rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
              batchDragging
                ? 'border-[#0C6460] bg-[#EFFDFC]'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
            }`}
          >
            <Upload className="w-6 h-6 text-[#0C6460] mx-auto mb-2" strokeWidth={1.75} aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900">
              Drop portrait files here or browse from your computer
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Filenames like <code className="font-mono">henry-lotsu.jpg</code> or{' '}
              <code className="font-mono">emmanuel-zinsu.png</code> automatically match member slugs.
            </p>
            <button
              type="button"
              disabled={batchUploading}
              onClick={() => batchInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Select Portrait Images
            </button>
          </div>

          {batchItems.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-600">
                    <th scope="col" className="px-3 py-2.5">Preview &amp; File</th>
                    <th scope="col" className="px-3 py-2.5">Matched Team Member</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {batchItems.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[180px]">
                              {item.file.name}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {formatFileSize(item.file.size)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          aria-label={`Assign portrait ${item.file.name} to team member`}
                          disabled={batchUploading}
                          value={item.matchedMemberId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setBatchItems((prev) =>
                              prev.map((row) =>
                                row.id === item.id
                                  ? {
                                      ...row,
                                      matchedMemberId: nextId,
                                      matchConfidence: nextId ? 'exact' : 'unmatched',
                                    }
                                  : row
                              )
                            );
                          }}
                          className="w-full min-h-[44px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="">— Skip this file —</option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name} ({m.slug}){!m.photo_url ? ' [Pending]' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <AdminStatusPill
                          label={
                            item.matchedMemberId
                              ? item.matchConfidence === 'exact'
                                ? 'Matched'
                                : 'Auto-Matched'
                              : 'Skipped'
                          }
                          tone={item.matchedMemberId ? 'emerald' : 'slate'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Team Member Profile"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.full_name}" from Team & Faculty? They will also be removed from the live About page directory.`
            : ''
        }
        confirmLabel="Delete Profile"
      />
    </div>
  );
}

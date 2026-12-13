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
import {
  Archive,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  EyeOff,
  FolderInput,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  List,
  Mail,
  Newspaper,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { InquiryStatus, Json, TableRow } from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminImageUploader,
  AdminMultiImageUploader,
  type UploadedMediaItem,
} from '../../../components/admin/AdminImageUploader';
import {
  AdminEmptyState,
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
  fromLocalDateTimeInput,
  logAudit,
  slugify,
  toLocalDateTimeInput,
} from '../../../components/admin/adminUtils';

type NewsRow = TableRow<'news_articles'>;
type AlbumRow = TableRow<'gallery_albums'>;
type MediaRow = TableRow<'gallery_media'>;
type CareerRow = TableRow<'career_openings'>;
type ApplicationRow = TableRow<'career_applications'>;
type InquiryRow = TableRow<'inquiries'>;
type StaffRow = Pick<TableRow<'user_profiles'>, 'id' | 'full_name' | 'email' | 'role'>;

type ContentTab = 'news' | 'gallery' | 'careers' | 'inquiries';
type DeletableTable =
  | 'news_articles'
  | 'gallery_albums'
  | 'gallery_media'
  | 'career_openings'
  | 'career_applications'
  | 'inquiries';

function isFlyerMedia(photo: Pick<MediaRow, 'image_url' | 'tags'>): boolean {
  const tags = (photo.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('flyer') || tags.includes('poster')) return true;
  const lower = (photo.image_url ?? '').toLowerCase();
  return lower.includes('flyer') || lower.includes('poster') || lower.includes('roundtable');
}

function humanizeImageFileName(originalName: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
  if (!base) return 'Gallery Photo';
  return base.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function ContentMediaManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: ContentTab =
    rawTab === 'gallery' || rawTab === 'careers' || rawTab === 'inquiries' ? rawTab : 'news';

  const canManageMedia = isSuperAdmin || hasPermission('media.manage');
  const canManageCareers = isSuperAdmin || hasPermission('careers.manage');
  const canManageInquiries = isSuperAdmin || hasPermission('inquiries.manage');
  // PostgreSQL RLS restricts DELETE on career_applications and inquiries to super_admin & admin
  const canDeleteAdminRecords = isSuperAdmin || actor.role === 'admin';

  const fid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [loading, setLoading] = useState(true);
  const [mediaViewMode, setMediaViewMode] = useState<'table' | 'grid'>('table');
  const [mediaAlbumFilter, setMediaAlbumFilter] = useState<string>('all');

  const [articles, setArticles] = useState<NewsRow[]>([]);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRow[]>([]);
  const [careers, setCareers] = useState<CareerRow[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [inquiries, setInquiries] = useState<InquiryRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);

  // News Modal
  const [newsOpen, setNewsOpen] = useState(false);
  const [newsForm, setNewsForm] = useState({
    id: '' as string,
    title: '',
    slug: '',
    category: 'Technical Memo',
    author_name: '',
    author_role: '',
    excerpt: '',
    body: '',
    cover_image_url: '',
    cover_image_alt: '',
    tags: '',
    published_at: '',
    seo_title: '',
    seo_description: '',
    is_featured: false,
    is_published: true,
  });

  // Album & Photos Modal
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumForm, setAlbumForm] = useState({
    id: '' as string,
    title: '',
    slug: '',
    category: 'Events',
    location: '',
    event_date: '',
    cover_image_url: '',
    description: '',
    sort_order: 10,
    is_published: true,
  });
  const [photosAlbum, setPhotosAlbum] = useState<AlbumRow | null>(null);
  const [photoDraft, setPhotoDraft] = useState({
    title: '',
    caption: '',
    image_url: '',
    alt_text: '',
    tags: '',
    is_featured: false,
  });

  // Career Modal
  const [careerOpen, setCareerOpen] = useState(false);
  const [careerForm, setCareerForm] = useState({
    id: '' as string,
    title: '',
    slug: '',
    department: 'ESG Advisory',
    location: 'Accra, Ghana (Hybrid)',
    employment_type: 'Full-time',
    summary: '',
    description: '',
    requirements: [] as string[],
    deadline: '',
    is_published: true,
  });
  const [reqDraft, setReqDraft] = useState('');
  const [selectedApplication, setSelectedApplication] = useState<ApplicationRow | null>(null);

  // Inquiry Modal
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRow | null>(null);

  // Bulk Move to Album modal (gallery_media)
  const [bulkMoveState, setBulkMoveState] = useState<{
    rows: MediaRow[];
    clear: () => void;
  } | null>(null);
  const [moveTargetAlbumId, setMoveTargetAlbumId] = useState<string>('');

  // Quick Batch Upload modal from Media Library
  const [batchUploadOpen, setBatchUploadOpen] = useState(false);
  const [batchUploadAlbumId, setBatchUploadAlbumId] = useState<string>('');

  // Single & Bulk Delete Confirm
  const [deleteConfirm, setDeleteConfirm] = useState<{
    table: DeletableTable;
    id: string;
    label: string;
  } | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState<{
    table: DeletableTable;
    ids: string[];
    entityLabel: string;
    clear: () => void;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [newsRes, albRes, medRes, carRes, appRes, inqRes, staffRes] = await Promise.all([
      supabase.from('news_articles').select('*').order('created_at', { ascending: false }),
      supabase.from('gallery_albums').select('*').order('sort_order', { ascending: true }),
      supabase.from('gallery_media').select('*').order('sort_order', { ascending: true }),
      supabase.from('career_openings').select('*').order('created_at', { ascending: false }),
      supabase.from('career_applications').select('*').order('created_at', { ascending: false }),
      supabase.from('inquiries').select('*').order('created_at', { ascending: false }),
      supabase
        .from('user_profiles')
        .select('id, full_name, email, role')
        .neq('role', 'member')
        .eq('is_active', true),
    ]);

    setArticles(newsRes.data ?? []);
    setAlbums(albRes.data ?? []);
    setMediaItems(medRes.data ?? []);
    setCareers(carRes.data ?? []);
    setApplications(appRes.data ?? []);
    setInquiries(inqRes.data ?? []);
    setStaff(staffRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const setTab = (tab: ContentTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const tabs: { key: ContentTab; label: string; count: number; icon: typeof Newspaper }[] = [
    { key: 'news', label: 'News & Insights', count: articles.length, icon: Newspaper },
    { key: 'gallery', label: 'Image Galleries', count: mediaItems.length, icon: ImageIcon },
    {
      key: 'careers',
      label: 'Careers & Applications',
      count: careers.length + applications.length,
      icon: Briefcase,
    },
    { key: 'inquiries', label: 'Inquiries & RFPs', count: inquiries.length, icon: Inbox },
  ];

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    else return;
    e.preventDefault();
    tabRefs.current[nextIdx]?.focus();
    setTab(tabs[nextIdx].key);
  };

  // --- News CRUD & Inline Toggles ---
  const openCreateNews = () => {
    setNewsForm({
      id: '',
      title: '',
      slug: '',
      category: 'Technical Memo',
      author_name: actor.full_name,
      author_role: 'TSL Sustainability Advisory',
      excerpt: '',
      body: '',
      cover_image_url: '',
      cover_image_alt: '',
      tags: '',
      published_at: '',
      seo_title: '',
      seo_description: '',
      is_featured: false,
      is_published: true,
    });
    setNewsOpen(true);
  };

  const saveNews = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMedia || !newsForm.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        title: newsForm.title.trim(),
        slug: (newsForm.slug.trim() || slugify(newsForm.title)).toLowerCase(),
        category: newsForm.category.trim() || 'Insights',
        author_name: newsForm.author_name.trim() || null,
        author_role: newsForm.author_role.trim() || null,
        excerpt: newsForm.excerpt.trim() || null,
        body: newsForm.body.trim() || null,
        cover_image_url: newsForm.cover_image_url.trim() || null,
        cover_image_alt: newsForm.cover_image_alt.trim() || null,
        tags: newsForm.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        published_at:
          fromLocalDateTimeInput(newsForm.published_at) ||
          (newsForm.is_published ? new Date().toISOString() : null),
        seo_title: newsForm.seo_title.trim() || null,
        seo_description: newsForm.seo_description.trim() || null,
        is_featured: newsForm.is_featured,
        is_published: newsForm.is_published,
      };
      if (newsForm.id) {
        const { error } = await supabase.from('news_articles').update(payload).eq('id', newsForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'news_article.update',
          entityType: 'news_articles',
          entityId: newsForm.id,
          summary: `Updated article “${payload.title}”`,
        });
      } else {
        const { data, error } = await supabase
          .from('news_articles')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'news_article.create',
          entityType: 'news_articles',
          entityId: data.id,
          summary: `Published article “${payload.title}”`,
        });
      }
      notify('success', `Saved article “${payload.title}”.`);
      setNewsOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save article.');
    } finally {
      setBusy(false);
    }
  };

  const toggleNewsField = async (row: NewsRow, field: 'is_published' | 'is_featured') => {
    if (!canManageMedia) return;
    const nextVal = !row[field];
    const { error } = await supabase
      .from('news_articles')
      .update(field === 'is_published' ? { is_published: nextVal } : { is_featured: nextVal })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: `news_article.toggle_${field}`,
      entityType: 'news_articles',
      entityId: row.id,
      summary: `Set ${field}=${String(nextVal)} on article “${row.title}”`,
    });
    notify('success', `Updated article “${row.title}”.`);
    await loadAll();
  };

  // --- Gallery CRUD ---
  const openCreateAlbum = () => {
    setAlbumForm({
      id: '',
      title: '',
      slug: '',
      category: 'Events',
      location: 'Accra, Ghana',
      event_date: '',
      cover_image_url: '',
      description: '',
      sort_order: 10,
      is_published: true,
    });
    setAlbumOpen(true);
  };

  const saveAlbum = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMedia || !albumForm.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        title: albumForm.title.trim(),
        slug: (albumForm.slug.trim() || slugify(albumForm.title)).toLowerCase(),
        category: albumForm.category.trim() || 'Events',
        location: albumForm.location.trim() || null,
        event_date: albumForm.event_date || null,
        cover_image_url: albumForm.cover_image_url.trim() || null,
        description: albumForm.description.trim() || null,
        sort_order: Number(albumForm.sort_order) || 0,
        is_published: albumForm.is_published,
      };
      if (albumForm.id) {
        const { error } = await supabase
          .from('gallery_albums')
          .update(payload)
          .eq('id', albumForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'gallery_album.update',
          entityType: 'gallery_albums',
          entityId: albumForm.id,
          summary: `Updated gallery album “${payload.title}”`,
        });
      } else {
        const { data, error } = await supabase
          .from('gallery_albums')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'gallery_album.create',
          entityType: 'gallery_albums',
          entityId: data.id,
          summary: `Created gallery album “${payload.title}”`,
        });
      }
      notify('success', `Saved album “${payload.title}”.`);
      setAlbumOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save album.');
    } finally {
      setBusy(false);
    }
  };

  const addPhotoToAlbum = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageMedia || !photosAlbum || !photoDraft.image_url.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await supabase
        .from('gallery_media')
        .insert({
          album_id: photosAlbum.id,
          title: photoDraft.title.trim() || null,
          caption: photoDraft.caption.trim() || null,
          image_url: photoDraft.image_url.trim(),
          alt_text: photoDraft.alt_text.trim() || photoDraft.title.trim() || photosAlbum.title,
          tags: photoDraft.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          is_featured: photoDraft.is_featured,
          sort_order: mediaItems.filter((m) => m.album_id === photosAlbum.id).length + 1,
        })
        .select('id')
        .single();
      if (error) throw error;
      await logAudit(actor, {
        action: 'gallery_media.create',
        entityType: 'gallery_media',
        entityId: data.id,
        summary: `Added photo to album “${photosAlbum.title}”`,
      });
      setPhotoDraft({
        title: '',
        caption: '',
        image_url: '',
        alt_text: '',
        tags: '',
        is_featured: false,
      });
      notify('success', 'Photo added to album.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to add photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchUploadPhotosForAlbum = async (
    targetAlbum: AlbumRow | undefined,
    uploadedItems: UploadedMediaItem[]
  ) => {
    if (!canManageMedia || !targetAlbum || uploadedItems.length === 0) return;
    setBusy(true);
    try {
      const baseSort = mediaItems.filter((m) => m.album_id === targetAlbum.id).length;
      const rowsToInsert = uploadedItems.map((item, idx) => {
        const readableTitle = humanizeImageFileName(item.originalName);
        return {
          album_id: targetAlbum.id,
          title: readableTitle,
          caption: null,
          image_url: item.url,
          alt_text: `${readableTitle} — ${targetAlbum.title}`,
          tags: [] as string[],
          is_featured: false,
          sort_order: baseSort + idx + 1,
        };
      });
      const { error } = await supabase.from('gallery_media').insert(rowsToInsert);
      if (error) throw error;
      await logAudit(actor, {
        action: 'gallery_media.bulk_upload',
        entityType: 'gallery_media',
        entityId: targetAlbum.id,
        summary: `Batch uploaded ${rowsToInsert.length} WebP photo(s) into album “${targetAlbum.title}”`,
        metadata: {
          album_id: targetAlbum.id,
          album_title: targetAlbum.title,
          count: rowsToInsert.length,
          paths: uploadedItems.map((i) => i.path),
        },
      });
      notify(
        'success',
        `Added ${rowsToInsert.length} WebP photo${rowsToInsert.length === 1 ? '' : 's'} to “${targetAlbum.title}”.`
      );
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save batch uploaded photos.');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchUploadPhotos = (uploadedItems: UploadedMediaItem[]) =>
    handleBatchUploadPhotosForAlbum(photosAlbum ?? undefined, uploadedItems);

  const toggleMediaFeatured = async (photo: MediaRow) => {
    if (!canManageMedia) return;
    const nextVal = !photo.is_featured;
    const { error } = await supabase
      .from('gallery_media')
      .update({ is_featured: nextVal })
      .eq('id', photo.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'gallery_media.toggle_featured',
      entityType: 'gallery_media',
      entityId: photo.id,
      summary: `Set featured=${String(nextVal)} on media item “${photo.title || photo.id}”`,
    });
    notify('success', `Media item ${nextVal ? 'marked as featured' : 'removed from featured'}.`);
    await loadAll();
  };

  // --- Careers CRUD ---
  const openCreateCareer = () => {
    setCareerForm({
      id: '',
      title: '',
      slug: '',
      department: 'ESG Advisory',
      location: 'Accra, Ghana (Hybrid)',
      employment_type: 'Full-time',
      summary: '',
      description: '',
      requirements: [],
      deadline: '',
      is_published: true,
    });
    setReqDraft('');
    setCareerOpen(true);
  };

  const saveCareer = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManageCareers || !careerForm.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        title: careerForm.title.trim(),
        slug: (careerForm.slug.trim() || slugify(careerForm.title)).toLowerCase(),
        department: careerForm.department.trim() || null,
        location: careerForm.location.trim() || null,
        employment_type: careerForm.employment_type.trim() || 'Full-time',
        summary: careerForm.summary.trim() || null,
        description: careerForm.description.trim() || null,
        requirements: careerForm.requirements as unknown as Json,
        deadline: careerForm.deadline || null,
        is_published: careerForm.is_published,
      };
      if (careerForm.id) {
        const { error } = await supabase
          .from('career_openings')
          .update(payload)
          .eq('id', careerForm.id);
        if (error) throw error;
        await logAudit(actor, {
          action: 'career_opening.update',
          entityType: 'career_openings',
          entityId: careerForm.id,
          summary: `Updated career opening “${payload.title}”`,
        });
      } else {
        const { data, error } = await supabase
          .from('career_openings')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        await logAudit(actor, {
          action: 'career_opening.create',
          entityType: 'career_openings',
          entityId: data.id,
          summary: `Posted career opening “${payload.title}”`,
        });
      }
      notify('success', `Saved career opening “${payload.title}”.`);
      setCareerOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save opening.');
    } finally {
      setBusy(false);
    }
  };

  const updateApplicationStatus = async (
    app: ApplicationRow,
    status: ApplicationRow['status']
  ) => {
    if (!canManageCareers) return;
    const { error } = await supabase
      .from('career_applications')
      .update({ status })
      .eq('id', app.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'career_application.status',
      entityType: 'career_applications',
      entityId: app.id,
      summary: `Moved applicant ${app.full_name} to “${status}”`,
    });
    notify('success', `${app.full_name} marked as ${status}.`);
    if (selectedApplication?.id === app.id) {
      setSelectedApplication({ ...app, status });
    }
    await loadAll();
  };

  const bulkUpdateApplicationStatus = async (
    rows: ApplicationRow[],
    status: ApplicationRow['status'],
    clear: () => void
  ) => {
    if (!canManageCareers) return;
    const ids = rows.map((r) => r.id);
    const { error } = await supabase
      .from('career_applications')
      .update({ status })
      .in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'career_application.bulk_status',
      entityType: 'career_applications',
      summary: `Updated ${ids.length} applicant(s) to “${status}”`,
      metadata: { count: ids.length, status, ids },
    });
    notify('success', `Marked ${ids.length} applicant${ids.length === 1 ? '' : 's'} as ${status}.`);
    clear();
    await loadAll();
  };

  // --- Inquiries triage ---
  const updateInquiry = async (
    inq: InquiryRow,
    patch: { status?: InquiryStatus; assigned_to?: string | null }
  ) => {
    if (!canManageInquiries) return;
    const { error } = await supabase.from('inquiries').update(patch).eq('id', inq.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'inquiry.update',
      entityType: 'inquiries',
      entityId: inq.id,
      summary: `Updated inquiry from ${inq.full_name} (${patch.status ?? inq.status})`,
    });
    notify('success', 'Inquiry updated.');
    if (selectedInquiry?.id === inq.id) {
      setSelectedInquiry({ ...inq, ...patch });
    }
    await loadAll();
  };

  const bulkUpdateInquiryStatus = async (
    rows: InquiryRow[],
    status: InquiryStatus,
    clear: () => void
  ) => {
    if (!canManageInquiries) return;
    const ids = rows.map((r) => r.id);
    const { error } = await supabase.from('inquiries').update({ status }).in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'inquiry.bulk_status',
      entityType: 'inquiries',
      summary: `Marked ${ids.length} inquiry record(s) as “${status}”`,
      metadata: { count: ids.length, status, ids },
    });
    notify(
      'success',
      `Updated ${ids.length} inquiry record${ids.length === 1 ? '' : 's'} to ${status.replace('_', ' ')}.`
    );
    clear();
    await loadAll();
  };

  // --- Single & Bulk Deletes ---
  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from(deleteConfirm.table)
        .delete()
        .eq('id', deleteConfirm.id);
      if (error) throw error;
      await logAudit(actor, {
        action: `${deleteConfirm.table}.delete`,
        entityType: deleteConfirm.table,
        entityId: deleteConfirm.id,
        summary: `Deleted ${deleteConfirm.label}`,
      });
      notify('success', `Deleted “${deleteConfirm.label}”.`);
      if (
        deleteConfirm.table === 'career_applications' &&
        selectedApplication?.id === deleteConfirm.id
      ) {
        setSelectedApplication(null);
      }
      if (deleteConfirm.table === 'inquiries' && selectedInquiry?.id === deleteConfirm.id) {
        setSelectedInquiry(null);
      }
      setDeleteConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBulkMoveAlbum = async (e: FormEvent) => {
    e.preventDefault();
    if (!bulkMoveState || !moveTargetAlbumId || !canManageMedia) return;
    setBusy(true);
    try {
      const ids = bulkMoveState.rows.map((r) => r.id);
      const targetTitle = albumTitleMap.get(moveTargetAlbumId) ?? 'selected album';
      const { error } = await supabase
        .from('gallery_media')
        .update({ album_id: moveTargetAlbumId })
        .in('id', ids);
      if (error) throw error;
      await logAudit(actor, {
        action: 'gallery_media.bulk_move_album',
        entityType: 'gallery_media',
        summary: `Moved ${ids.length} gallery media item(s) to album “${targetTitle}”`,
        metadata: {
          count: ids.length,
          target_album_id: moveTargetAlbumId,
          target_album_title: targetTitle,
          ids,
        },
      });
      notify(
        'success',
        `Moved ${ids.length} media item${ids.length === 1 ? '' : 's'} to “${targetTitle}”.`
      );
      bulkMoveState.clear();
      setBulkMoveState(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to move media items.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!bulkDeleteConfirm) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from(bulkDeleteConfirm.table)
        .delete()
        .in('id', bulkDeleteConfirm.ids);
      if (error) throw error;
      await logAudit(actor, {
        action: `${bulkDeleteConfirm.table}.bulk_delete`,
        entityType: bulkDeleteConfirm.table,
        summary: `Deleted ${bulkDeleteConfirm.ids.length} ${bulkDeleteConfirm.entityLabel}(s)`,
        metadata: { count: bulkDeleteConfirm.ids.length, ids: bulkDeleteConfirm.ids },
      });
      notify(
        'success',
        `Deleted ${bulkDeleteConfirm.ids.length} ${bulkDeleteConfirm.entityLabel}${bulkDeleteConfirm.ids.length === 1 ? '' : 's'}.`
      );
      bulkDeleteConfirm.clear();
      setBulkDeleteConfirm(null);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const careerTitleMap = useMemo(() => new Map(careers.map((c) => [c.id, c.title])), [careers]);
  const albumTitleMap = useMemo(() => new Map(albums.map((a) => [a.id, a.title])), [albums]);
  const staffNameMap = useMemo(() => new Map(staff.map((s) => [s.id, s.full_name])), [staff]);
  const albumMediaCount = (albumId: string) =>
    mediaItems.filter((m) => m.album_id === albumId).length;

  const filteredGridMedia = useMemo(() => {
    if (mediaAlbumFilter === 'all') return mediaItems;
    return mediaItems.filter((m) => m.album_id === mediaAlbumFilter);
  }, [mediaItems, mediaAlbumFilter]);

  const kpiStats = useMemo(
    () => ({
      publishedArticles: articles.filter((a) => a.is_published).length,
      featuredArticles: articles.filter((a) => a.is_featured).length,
      featuredMedia: mediaItems.filter((m) => m.is_featured).length,
      openCareers: careers.filter((c) => c.is_published).length,
      newApps: applications.filter((a) => a.status === 'new').length,
      openInquiries: inquiries.filter((i) => i.status === 'new' || i.status === 'in_progress')
        .length,
    }),
    [articles, mediaItems, careers, applications, inquiries]
  );

  // --- Table Columns ---
  const newsColumns: TableColumn<NewsRow>[] = [
    {
      key: 'title',
      label: 'Article',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="flex items-center gap-2.5 max-w-[220px] min-w-0">
          {r.cover_image_url && (
            <img
              src={r.cover_image_url}
              alt=""
              width={44}
              height={32}
              loading="lazy"
              className="w-11 h-8 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
            />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={r.title}>
              {r.title}
            </p>
            <p className="text-xs text-slate-600 truncate">{r.author_name || 'TSL Editorial'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortable: true,
      render: (r) => <AdminStatusPill label={r.category || 'Insights'} tone="slate" />,
    },
    {
      key: 'is_featured',
      label: 'Featured',
      sortable: true,
      align: 'center',
      exportValue: (r) => (r.is_featured ? 'Yes' : 'No'),
      render: (r) => (
        <button
          type="button"
          disabled={!canManageMedia}
          onClick={() => void toggleNewsField(r, 'is_featured')}
          aria-label={r.is_featured ? `Remove featured from ${r.title}` : `Feature ${r.title}`}
          className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            r.is_featured
              ? 'text-[#B45309] bg-amber-50 hover:bg-amber-100'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Star
            className="w-4 h-4"
            strokeWidth={1.75}
            fill={r.is_featured ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      ),
    },
    {
      key: 'is_published',
      label: 'Status',
      sortable: true,
      exportValue: (r) => (r.is_published ? 'Published' : 'Draft'),
      render: (r) => (
        <button
          type="button"
          disabled={!canManageMedia}
          onClick={() => void toggleNewsField(r, 'is_published')}
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            r.is_published
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
              : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
          }`}
        >
          {r.is_published ? (
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          {r.is_published ? 'Published' : 'Draft'}
        </button>
      ),
    },
    {
      key: 'published_at',
      label: 'Published',
      sortable: true,
      numeric: true,
      render: (r) => (
        <span className="text-xs text-slate-600">{formatDate(r.published_at || r.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setNewsForm({
                id: r.id,
                title: r.title,
                slug: r.slug,
                category: r.category ?? 'Insights',
                author_name: r.author_name ?? '',
                author_role: r.author_role ?? '',
                excerpt: r.excerpt ?? '',
                body: r.body ?? '',
                cover_image_url: r.cover_image_url ?? '',
                cover_image_alt: r.cover_image_alt ?? '',
                tags: (r.tags ?? []).join(', '),
                published_at: toLocalDateTimeInput(r.published_at),
                seo_title: r.seo_title ?? '',
                seo_description: r.seo_description ?? '',
                is_featured: r.is_featured,
                is_published: r.is_published,
              });
              setNewsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Edit
          </button>
          {canManageMedia && (
            <button
              type="button"
              onClick={() => setDeleteConfirm({ table: 'news_articles', id: r.id, label: r.title })}
              aria-label={`Delete article ${r.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const newsBulkActions: BulkAction<NewsRow>[] = canManageMedia
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('news_articles')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'news_article.bulk_publish',
              entityType: 'news_articles',
              summary: `Published ${ids.length} news article(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Published ${ids.length} article${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('news_articles')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'news_article.bulk_unpublish',
              entityType: 'news_articles',
              summary: `Unpublished ${ids.length} news article(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Unpublished ${ids.length} article${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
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
              .from('news_articles')
              .update({ is_featured: nextFeatured })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'news_article.bulk_toggle_featured',
              entityType: 'news_articles',
              summary: `${nextFeatured ? 'Featured' : 'Unfeatured'} ${ids.length} news article(s)`,
              metadata: { count: ids.length, is_featured: nextFeatured, ids },
            });
            notify(
              'success',
              `${nextFeatured ? 'Marked' : 'Removed'} ${ids.length} article${ids.length === 1 ? '' : 's'} ${nextFeatured ? 'as featured' : 'from featured'}.`
            );
            clear();
            await loadAll();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) =>
            setBulkDeleteConfirm({
              table: 'news_articles',
              ids: selected.map((r) => r.id),
              entityLabel: 'article',
              clear,
            }),
        },
      ]
    : [];

  const albumColumns: TableColumn<AlbumRow>[] = [
    {
      key: 'title',
      label: 'Album',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="flex items-center gap-2.5 max-w-[215px] min-w-0">
          {r.cover_image_url && (
            <img
              src={r.cover_image_url}
              alt=""
              width={44}
              height={32}
              loading="lazy"
              className="w-11 h-8 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
            />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={r.title}>
              {r.title}
            </p>
            <p className="text-xs text-slate-600 truncate">{r.location || 'Accra, Ghana'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortable: true,
      render: (r) => <AdminStatusPill label={r.category || 'Events'} tone="slate" />,
    },
    {
      key: 'media_count',
      label: 'Media Items',
      numeric: true,
      align: 'right',
      sortValue: (r) => albumMediaCount(r.id),
      render: (r) => (
        <span className="tabular-nums text-xs font-medium text-slate-700">
          {formatNumber(albumMediaCount(r.id))} photos
        </span>
      ),
    },
    {
      key: 'is_published',
      label: 'Status',
      sortable: true,
      exportValue: (r) => (r.is_published ? 'Published' : 'Draft'),
      render: (r) => (
        <AdminStatusPill
          label={r.is_published ? 'Published' : 'Draft'}
          tone={r.is_published ? 'emerald' : 'slate'}
          dot
        />
      ),
    },
    {
      key: 'event_date',
      label: 'Event Date',
      sortable: true,
      numeric: true,
      render: (r) => <span className="text-xs text-slate-600">{formatDate(r.event_date)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPhotosAlbum(r)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Photos
          </button>
          <button
            type="button"
            onClick={() => {
              setAlbumForm({
                id: r.id,
                title: r.title,
                slug: r.slug,
                category: r.category ?? 'Events',
                location: r.location ?? '',
                event_date: r.event_date ?? '',
                cover_image_url: r.cover_image_url ?? '',
                description: r.description ?? '',
                sort_order: r.sort_order ?? 0,
                is_published: r.is_published,
              });
              setAlbumOpen(true);
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Edit
          </button>
          {canManageMedia && (
            <button
              type="button"
              onClick={() =>
                setDeleteConfirm({ table: 'gallery_albums', id: r.id, label: r.title })
              }
              aria-label={`Delete album ${r.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const albumBulkActions: BulkAction<AlbumRow>[] = canManageMedia
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('gallery_albums')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'gallery_album.bulk_publish',
              entityType: 'gallery_albums',
              summary: `Published ${ids.length} gallery album(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Published ${ids.length} album${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('gallery_albums')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'gallery_album.bulk_unpublish',
              entityType: 'gallery_albums',
              summary: `Unpublished ${ids.length} gallery album(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Unpublished ${ids.length} album${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) =>
            setBulkDeleteConfirm({
              table: 'gallery_albums',
              ids: selected.map((r) => r.id),
              entityLabel: 'gallery album',
              clear,
            }),
        },
      ]
    : [];

  const mediaColumns: TableColumn<MediaRow>[] = [
    {
      key: 'title',
      label: 'Media Asset',
      sortable: true,
      isRowHeader: true,
      exportValue: (r) => r.title || r.alt_text || r.image_url,
      render: (r) => (
        <div className="flex items-center gap-2.5 max-w-[220px] min-w-0">
          <img
            src={r.image_url}
            alt={r.alt_text || r.title || 'Gallery media'}
            width={56}
            height={40}
            loading="lazy"
            className={`w-14 h-10 rounded border border-slate-200 shrink-0 bg-slate-100 ${
              isFlyerMedia(r) ? 'object-contain p-0.5' : 'object-cover'
            }`}
          />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 truncate" title={r.title ?? ''}>
              {r.title || 'Untitled Photo'}
            </p>
            <p className="text-xs text-slate-600 truncate">{r.alt_text || r.caption || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'album_id',
      label: 'Album',
      sortable: true,
      sortValue: (r) => albumTitleMap.get(r.album_id) ?? '',
      exportValue: (r) => albumTitleMap.get(r.album_id) ?? r.album_id,
      render: (r) => (
        <span
          className="text-xs font-medium text-slate-700 block max-w-[150px] truncate"
          title={albumTitleMap.get(r.album_id) ?? 'Album'}
        >
          {albumTitleMap.get(r.album_id) ?? 'Album'}
        </span>
      ),
    },
    {
      key: 'tags',
      label: 'Tags',
      exportValue: (r) => (r.tags ?? []).join('; '),
      render: (r) =>
        (r.tags ?? []).length > 0 ? (
          <div className="flex flex-wrap gap-1 max-w-[180px]">
            {(r.tags ?? []).slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-700"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-slate-600">—</span>
        ),
    },
    {
      key: 'is_featured',
      label: 'Featured',
      sortable: true,
      align: 'center',
      exportValue: (r) => (r.is_featured ? 'Yes' : 'No'),
      render: (r) => (
        <button
          type="button"
          disabled={!canManageMedia}
          onClick={() => void toggleMediaFeatured(r)}
          aria-label={r.is_featured ? 'Unfeature media item' : 'Feature media item'}
          className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
            r.is_featured
              ? 'text-[#B45309] bg-amber-50 hover:bg-amber-100'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Star
            className="w-4 h-4"
            strokeWidth={1.75}
            fill={r.is_featured ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      ),
    },
    {
      key: 'created_at',
      label: 'Added',
      sortable: true,
      numeric: true,
      render: (r) => <span className="text-xs text-slate-600">{formatDate(r.created_at)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <a
            href={r.image_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open full image for ${r.title || 'photo'}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
          {canManageMedia && (
            <button
              type="button"
              onClick={() =>
                setDeleteConfirm({
                  table: 'gallery_media',
                  id: r.id,
                  label: r.title || 'Gallery photo',
                })
              }
              aria-label={`Delete photo ${r.title || r.id}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const mediaBulkActions: BulkAction<MediaRow>[] = canManageMedia
    ? [
        {
          label: 'Move to Album',
          variant: 'primary',
          disabled: albums.length === 0,
          icon: <FolderInput className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) => {
            const firstCurrentAlbum = selected[0]?.album_id;
            const preferredTarget =
              albums.find((a) => a.id !== firstCurrentAlbum)?.id ?? albums[0]?.id ?? '';
            setMoveTargetAlbumId(preferredTarget);
            setBulkMoveState({ rows: selected, clear });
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
              .from('gallery_media')
              .update({ is_featured: nextFeatured })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'gallery_media.bulk_toggle_featured',
              entityType: 'gallery_media',
              summary: `${nextFeatured ? 'Featured' : 'Unfeatured'} ${ids.length} gallery media item(s)`,
              metadata: { count: ids.length, is_featured: nextFeatured, ids },
            });
            notify(
              'success',
              `${nextFeatured ? 'Marked' : 'Removed'} ${ids.length} media item${ids.length === 1 ? '' : 's'} ${nextFeatured ? 'as featured' : 'from featured'}.`
            );
            clear();
            await loadAll();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) =>
            setBulkDeleteConfirm({
              table: 'gallery_media',
              ids: selected.map((r) => r.id),
              entityLabel: 'media item',
              clear,
            }),
        },
      ]
    : [];

  const careerColumns: TableColumn<CareerRow>[] = [
    {
      key: 'title',
      label: 'Role',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{r.title}</p>
          <p className="text-xs text-slate-600">{r.location || 'Accra, Ghana'}</p>
        </div>
      ),
    },
    {
      key: 'department',
      label: 'Department',
      sortable: true,
      render: (r) => r.department || 'General',
    },
    {
      key: 'employment_type',
      label: 'Type',
      sortable: true,
      render: (r) => r.employment_type || 'Full-time',
    },
    {
      key: 'deadline',
      label: 'Deadline',
      sortable: true,
      numeric: true,
      render: (r) => (
        <span className="text-xs text-slate-600">{r.deadline ? formatDate(r.deadline) : 'Rolling'}</span>
      ),
    },
    {
      key: 'is_published',
      label: 'Status',
      sortable: true,
      exportValue: (r) => (r.is_published ? 'Open' : 'Closed'),
      render: (r) => (
        <AdminStatusPill
          label={r.is_published ? 'Open' : 'Closed'}
          tone={r.is_published ? 'emerald' : 'slate'}
          dot
        />
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setCareerForm({
                id: r.id,
                title: r.title,
                slug: r.slug,
                department: r.department ?? '',
                location: r.location ?? '',
                employment_type: r.employment_type ?? 'Full-time',
                summary: r.summary ?? '',
                description: r.description ?? '',
                requirements: asStringArray(r.requirements),
                deadline: r.deadline ?? '',
                is_published: r.is_published,
              });
              setCareerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Edit
          </button>
          {canManageCareers && (
            <button
              type="button"
              onClick={() =>
                setDeleteConfirm({ table: 'career_openings', id: r.id, label: r.title })
              }
              aria-label={`Delete opening ${r.title}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const careerBulkActions: BulkAction<CareerRow>[] = canManageCareers
    ? [
        {
          label: 'Publish Selected',
          variant: 'primary',
          icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('career_openings')
              .update({ is_published: true })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'career_opening.bulk_publish',
              entityType: 'career_openings',
              summary: `Published ${ids.length} career opening(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Opened ${ids.length} role${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
          },
        },
        {
          label: 'Unpublish Selected',
          variant: 'default',
          icon: <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: async (selected, clear) => {
            const ids = selected.map((r) => r.id);
            const { error } = await supabase
              .from('career_openings')
              .update({ is_published: false })
              .in('id', ids);
            if (error) {
              notify('error', error.message);
              return;
            }
            await logAudit(actor, {
              action: 'career_opening.bulk_unpublish',
              entityType: 'career_openings',
              summary: `Unpublished ${ids.length} career opening(s)`,
              metadata: { count: ids.length, ids },
            });
            notify('success', `Closed ${ids.length} role${ids.length === 1 ? '' : 's'}.`);
            clear();
            await loadAll();
          },
        },
        {
          label: 'Delete Selected',
          variant: 'danger',
          icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
          onClick: (selected, clear) =>
            setBulkDeleteConfirm({
              table: 'career_openings',
              ids: selected.map((r) => r.id),
              entityLabel: 'career opening',
              clear,
            }),
        },
      ]
    : [];

  const appColumns: TableColumn<ApplicationRow>[] = [
    {
      key: 'full_name',
      label: 'Applicant',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[185px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={r.full_name}>
            {r.full_name}
          </p>
          <p className="text-xs text-slate-600 truncate" title={r.email}>
            {r.email}
          </p>
        </div>
      ),
    },
    {
      key: 'career_id',
      label: 'Role Applied',
      sortable: true,
      sortValue: (r) => careerTitleMap.get(r.career_id) ?? '',
      exportValue: (r) => careerTitleMap.get(r.career_id) ?? r.career_id,
      render: (r) => (
        <span
          className="text-xs font-medium text-slate-800 block max-w-[160px] truncate"
          title={careerTitleMap.get(r.career_id) ?? 'Role'}
        >
          {careerTitleMap.get(r.career_id) ?? 'Role'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Pipeline Stage',
      sortable: true,
      className: 'px-2.5',
      render: (r) => (
        <select
          aria-label={`Pipeline status for ${r.full_name}`}
          disabled={!canManageCareers}
          value={r.status}
          onChange={(e) =>
            void updateApplicationStatus(r, e.target.value as ApplicationRow['status'])
          }
          className="min-h-[44px] px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <option value="new">New</option>
          <option value="reviewing">Reviewing</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="hired">Hired</option>
          <option value="rejected">Rejected</option>
        </select>
      ),
    },
    {
      key: 'created_at',
      label: 'Submitted',
      sortable: true,
      numeric: true,
      className: 'px-2.5',
      render: (r) => (
        <span className="text-xs text-slate-600 whitespace-nowrap">{formatDate(r.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-2.5',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setSelectedApplication(r)}
            className="inline-flex items-center justify-center min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Inspect
          </button>
          <a
            href={`mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`TSL Sustainability Application: ${careerTitleMap.get(r.career_id) ?? ''}`)}`}
            aria-label={`Email applicant ${r.full_name}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
          {canDeleteAdminRecords && (
            <button
              type="button"
              onClick={() =>
                setDeleteConfirm({
                  table: 'career_applications',
                  id: r.id,
                  label: `application from ${r.full_name}`,
                })
              }
              aria-label={`Delete application from ${r.full_name}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const appBulkActions: BulkAction<ApplicationRow>[] = [
    ...(canManageCareers
      ? ([
          {
            label: 'Set Reviewing',
            variant: 'amber',
            icon: <Clock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateApplicationStatus(rows, 'reviewing', clear),
          },
          {
            label: 'Shortlist',
            variant: 'primary',
            icon: <Star className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateApplicationStatus(rows, 'shortlisted', clear),
          },
          {
            label: 'Mark Hired',
            variant: 'primary',
            icon: <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateApplicationStatus(rows, 'hired', clear),
          },
          {
            label: 'Reject',
            variant: 'default',
            icon: <UserX className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateApplicationStatus(rows, 'rejected', clear),
          },
        ] as BulkAction<ApplicationRow>[])
      : []),
    ...(canDeleteAdminRecords
      ? ([
          {
            label: 'Delete Selected',
            variant: 'danger',
            icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (selected, clear) =>
              setBulkDeleteConfirm({
                table: 'career_applications',
                ids: selected.map((r) => r.id),
                entityLabel: 'career application',
                clear,
              }),
          },
        ] as BulkAction<ApplicationRow>[])
      : []),
  ];

  const inquiryColumns: TableColumn<InquiryRow>[] = [
    {
      key: 'full_name',
      label: 'Contact',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <div className="max-w-[155px] min-w-0">
          <p className="font-semibold text-slate-900 truncate" title={r.full_name}>
            {r.full_name}
          </p>
          <p className="text-xs text-slate-600 truncate" title={r.email}>
            {r.organization ? `${r.organization} · ` : ''}
            {r.email}
          </p>
        </div>
      ),
    },
    {
      key: 'inquiry_type',
      label: 'Type',
      sortable: true,
      className: 'px-2.5',
      exportValue: (r) => r.inquiry_type.replace(/_/g, ' '),
      render: (r) => (
        <AdminStatusPill label={r.inquiry_type.replace(/_/g, ' ')} tone="teal" />
      ),
    },
    {
      key: 'subject',
      label: 'Subject & Message',
      render: (r) => (
        <div className="max-w-[155px] min-w-0">
          <p className="font-medium text-slate-900 truncate" title={r.subject ?? ''}>
            {r.subject || '(No subject)'}
          </p>
          <p className="text-xs text-slate-600 truncate">{r.message}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status & Owner',
      sortable: true,
      className: 'px-2.5',
      exportValue: (r) =>
        `${r.status}${r.assigned_to ? ` (${staffNameMap.get(r.assigned_to) ?? r.assigned_to})` : ''}`,
      render: (r) => (
        <div className="space-y-1">
          <select
            aria-label={`Status for inquiry from ${r.full_name}`}
            disabled={!canManageInquiries}
            value={r.status}
            onChange={(e) => void updateInquiry(r, { status: e.target.value as InquiryStatus })}
            className="min-h-[44px] px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <option value="new">New</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="archived">Archived</option>
          </select>
          {r.assigned_to && (
            <p className="text-[11px] text-slate-600 truncate max-w-[120px]">
              {staffNameMap.get(r.assigned_to) ?? 'Assigned'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Received',
      sortable: true,
      numeric: true,
      className: 'px-2.5',
      exportValue: (r) => formatDate(r.created_at, true),
      render: (r) => (
        <span
          className="text-xs text-slate-600 whitespace-nowrap"
          title={formatDate(r.created_at, true)}
        >
          {formatDate(r.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-2.5',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setSelectedInquiry(r)}
            className="inline-flex items-center justify-center min-h-[44px] px-2.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Triage
          </button>
          <a
            href={`mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Re: ${r.subject || 'TSL Sustainability Inquiry'}`)}`}
            aria-label={`Email reply to ${r.full_name}`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
          {r.phone && (
            <a
              href={`tel:${r.phone}`}
              aria-label={`Call ${r.full_name}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Phone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
          )}
          {canDeleteAdminRecords && (
            <button
              type="button"
              onClick={() =>
                setDeleteConfirm({
                  table: 'inquiries',
                  id: r.id,
                  label: `inquiry from ${r.full_name}`,
                })
              }
              aria-label={`Delete inquiry from ${r.full_name}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const inquiryBulkActions: BulkAction<InquiryRow>[] = [
    ...(canManageInquiries
      ? ([
          {
            label: 'Mark In Progress',
            variant: 'amber',
            icon: <Clock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateInquiryStatus(rows, 'in_progress', clear),
          },
          {
            label: 'Mark Resolved',
            variant: 'primary',
            icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateInquiryStatus(rows, 'resolved', clear),
          },
          {
            label: 'Archive Selected',
            variant: 'default',
            icon: <Archive className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => bulkUpdateInquiryStatus(rows, 'archived', clear),
          },
        ] as BulkAction<InquiryRow>[])
      : []),
    ...(canDeleteAdminRecords
      ? ([
          {
            label: 'Delete Selected',
            variant: 'danger',
            icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (selected, clear) =>
              setBulkDeleteConfirm({
                table: 'inquiries',
                ids: selected.map((r) => r.id),
                entityLabel: 'inquiry',
                clear,
              }),
          },
        ] as BulkAction<InquiryRow>[])
      : []),
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Editorial, Recruitment & Client Intake"
        title="Media, News, Careers & Inquiries"
        description="Manage publications, event photo libraries, open vacancies, candidate pipelines, and incoming corporate RFP inquiries."
        breadcrumbs={[{ label: 'Overview', to: '/admin' }, { label: 'Media & Content' }]}
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadAll()}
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
            {activeTab === 'news' && canManageMedia && (
              <button
                type="button"
                onClick={openCreateNews}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New Article
              </button>
            )}
            {activeTab === 'gallery' && canManageMedia && (
              <button
                type="button"
                onClick={openCreateAlbum}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                New Gallery Album
              </button>
            )}
            {activeTab === 'careers' && canManageCareers && (
              <button
                type="button"
                onClick={openCreateCareer}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Post Role
              </button>
            )}
          </>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Media and content metrics">
        <AdminKpiCard
          label="News & Insights"
          value={formatNumber(articles.length)}
          hint={`${formatNumber(kpiStats.publishedArticles)} published · ${formatNumber(kpiStats.featuredArticles)} featured`}
          icon={<Newspaper className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Gallery Media"
          value={formatNumber(mediaItems.length)}
          hint={`${formatNumber(albums.length)} albums · ${formatNumber(kpiStats.featuredMedia)} featured`}
          icon={<ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Recruitment Pipeline"
          value={formatNumber(applications.length)}
          hint={`${formatNumber(kpiStats.openCareers)} open roles · ${formatNumber(kpiStats.newApps)} new`}
          icon={<Briefcase className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Inquiries & RFPs"
          value={formatNumber(inquiries.length)}
          hint={`${formatNumber(kpiStats.openInquiries)} open for triage`}
          icon={<Inbox className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={kpiStats.openInquiries > 0 ? 'amber' : 'emerald'}
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Accessible Single-Row Tablist */}
      <div
        role="tablist"
        aria-label="Media and Content modules"
        className="tsl-tablist gap-2 border-b border-slate-200"
      >
        {tabs.map((t, idx) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${fid}-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                active
                  ? 'text-[#0C6460] bg-[#EFFDFC]/60'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.label}</span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-white border border-slate-200 text-slate-700 tabular-nums">
                {formatNumber(t.count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: NEWS */}
      {activeTab === 'news' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-news`}>
          <AdminSectionCard
            title="News & Technical Insights"
            description="Publish briefings, regulatory memos, and press announcements across the public Newsroom."
            icon={<Newspaper className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="News & Technical Insights"
              data={articles}
              columns={newsColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search headline, author, category, tags…"
              searchAccessor={(r) =>
                `${r.title} ${r.excerpt ?? ''} ${r.category ?? ''} ${r.author_name ?? ''} ${(r.tags ?? []).join(' ')}`
              }
              filters={[
                {
                  key: 'category',
                  label: 'Category',
                  options: Array.from(
                    new Set(articles.map((a) => a.category).filter(Boolean) as string[])
                  ).map((c) => ({ value: c, label: c })),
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
              dateAccessor={(r) => r.published_at || r.created_at}
              dateFilterLabel="Published"
              csvFilename="tsl-news-articles.csv"
              bulkActions={newsBulkActions}
            />
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 2: IMAGE GALLERIES & MEDIA LIBRARY */}
      {activeTab === 'gallery' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-gallery`} className="space-y-6">
          <AdminSectionCard
            title="Image Gallery Albums"
            description="Organise photography and event flyers into published albums."
            icon={<ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Image Gallery Albums"
              data={albums}
              columns={albumColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search album title, location, category…"
              searchAccessor={(r) =>
                `${r.title} ${r.location ?? ''} ${r.category ?? ''} ${r.description ?? ''}`
              }
              dateAccessor={(r) => r.event_date || r.created_at}
              dateFilterLabel="Event Date"
              csvFilename="tsl-gallery-albums.csv"
              bulkActions={albumBulkActions}
            />
          </AdminSectionCard>

          <AdminSectionCard
            title="Media Library"
            description="Manage individual photos and event flyers across all albums with bulk album reassignment, featured toggling, deletion, and CSV export."
            icon={<LayoutGrid className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {canManageMedia && albums.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBatchUploadAlbumId(
                        mediaAlbumFilter !== 'all' ? mediaAlbumFilter : albums[0]?.id ?? ''
                      );
                      setBatchUploadOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Batch Upload WebP
                  </button>
                )}
                <div className="inline-flex items-center gap-1.5" role="group" aria-label="Media view mode">
                  <button
                    type="button"
                    onClick={() => setMediaViewMode('table')}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      mediaViewMode === 'table'
                        ? 'bg-[#0C6460] text-white border-[#0C6460]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <List className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Table View
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaViewMode('grid')}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                      mediaViewMode === 'grid'
                        ? 'bg-[#0C6460] text-white border-[#0C6460]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Visual Grid
                  </button>
                </div>
              </div>
            }
          >
            {mediaViewMode === 'table' ? (
              <AdminDataTable
                caption="Gallery Media Items"
                data={mediaItems}
                columns={mediaColumns}
                getRowId={(r) => r.id}
                loading={loading}
                searchPlaceholder="Search photo title, alt text, caption, tags…"
                searchAccessor={(r) =>
                  `${r.title ?? ''} ${r.alt_text ?? ''} ${r.caption ?? ''} ${(r.tags ?? []).join(' ')} ${albumTitleMap.get(r.album_id) ?? ''}`
                }
                filters={[
                  {
                    key: 'album',
                    label: 'Album',
                    options: albums.map((a) => ({ value: a.id, label: a.title })),
                    predicate: (r, v) => r.album_id === v,
                  },
                  {
                    key: 'featured',
                    label: 'Featured',
                    options: [
                      { value: 'yes', label: 'Featured' },
                      { value: 'no', label: 'Standard' },
                    ],
                    predicate: (r, v) => (v === 'yes' ? r.is_featured : !r.is_featured),
                  },
                ]}
                dateAccessor={(r) => r.created_at}
                dateFilterLabel="Added"
                csvFilename="tsl-gallery-media.csv"
                bulkActions={mediaBulkActions}
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={`${fid}-grid-album`} className="text-xs font-semibold text-slate-700">
                    Filter by album:
                  </label>
                  <select
                    id={`${fid}-grid-album`}
                    value={mediaAlbumFilter}
                    onChange={(e) => setMediaAlbumFilter(e.target.value)}
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <option value="all">All Albums ({formatNumber(mediaItems.length)})</option>
                    {albums.map((alb) => (
                      <option key={alb.id} value={alb.id}>
                        {alb.title} ({formatNumber(albumMediaCount(alb.id))})
                      </option>
                    ))}
                  </select>
                </div>

                {filteredGridMedia.length === 0 ? (
                  <AdminEmptyState
                    icon={<ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                    title="No gallery media items"
                    description="Open any album’s Photos dialog to add new photography or event flyers."
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredGridMedia.map((photo) => (
                      <article
                        key={photo.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
                      >
                        <img
                          src={photo.image_url}
                          alt={photo.alt_text || photo.title || 'Gallery photo'}
                          width={320}
                          height={200}
                          loading="lazy"
                          className={`w-full h-44 bg-slate-100 ${
                            isFlyerMedia(photo) ? 'object-contain p-2' : 'object-cover'
                          }`}
                        />
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {photo.title || 'Untitled Photo'}
                            </p>
                            <p className="text-[11px] text-[#0C6460] font-medium truncate mt-0.5">
                              {albumTitleMap.get(photo.album_id) ?? 'Album'}
                            </p>
                            <p className="text-xs text-slate-600 line-clamp-2 mt-1">
                              {photo.alt_text || photo.caption || 'No description'}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              disabled={!canManageMedia}
                              onClick={() => void toggleMediaFeatured(photo)}
                              className={`inline-flex items-center gap-1 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                                photo.is_featured
                                  ? 'text-[#92400E] bg-amber-50 border-amber-200'
                                  : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <Star
                                className="w-3.5 h-3.5"
                                strokeWidth={1.75}
                                fill={photo.is_featured ? 'currentColor' : 'none'}
                                aria-hidden="true"
                              />
                              {photo.is_featured ? 'Featured' : 'Feature'}
                            </button>
                            {canManageMedia && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteConfirm({
                                    table: 'gallery_media',
                                    id: photo.id,
                                    label: photo.title || 'Gallery photo',
                                  })
                                }
                                aria-label={`Remove ${photo.title || 'photo'}`}
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-red-700 hover:bg-red-50 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 3: CAREERS & APPLICATIONS */}
      {activeTab === 'careers' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-careers`} className="space-y-6">
          <AdminSectionCard
            title={`Career Openings (${formatNumber(careers.length)})`}
            description="Publish, close, or remove job vacancies displayed on the public Careers page."
            icon={<Briefcase className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Career Openings"
              data={careers}
              columns={careerColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search role title, department, location…"
              searchAccessor={(r) =>
                `${r.title} ${r.department ?? ''} ${r.location ?? ''} ${r.employment_type ?? ''}`
              }
              filters={[
                {
                  key: 'dept',
                  label: 'Department',
                  options: Array.from(
                    new Set(careers.map((c) => c.department).filter(Boolean) as string[])
                  ).map((d) => ({ value: d, label: d })),
                  predicate: (r, v) => r.department === v,
                },
                {
                  key: 'pub',
                  label: 'Status',
                  options: [
                    { value: 'open', label: 'Open' },
                    { value: 'closed', label: 'Closed' },
                  ],
                  predicate: (r, v) => (v === 'open' ? r.is_published : !r.is_published),
                },
              ]}
              csvFilename="tsl-career-openings.csv"
              bulkActions={careerBulkActions}
            />
          </AdminSectionCard>

          <AdminSectionCard
            title={`Candidate Applications (${formatNumber(applications.length)})`}
            description="Review candidate submissions, inspect cover letters and links, and move applicants through hiring stages."
            icon={<UserCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Career Applications"
              data={applications}
              columns={appColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search applicant name, email, role…"
              searchAccessor={(r) =>
                `${r.full_name} ${r.email} ${careerTitleMap.get(r.career_id) ?? ''}`
              }
              filters={[
                {
                  key: 'status',
                  label: 'Stage',
                  options: [
                    { value: 'new', label: 'New' },
                    { value: 'reviewing', label: 'Reviewing' },
                    { value: 'shortlisted', label: 'Shortlisted' },
                    { value: 'hired', label: 'Hired' },
                    { value: 'rejected', label: 'Rejected' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
              ]}
              dateAccessor={(r) => r.created_at}
              dateFilterLabel="Applied"
              csvFilename="tsl-career-applications.csv"
              bulkActions={appBulkActions}
            />
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 4: INQUIRIES & RFPS */}
      {activeTab === 'inquiries' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-inquiries`}>
          <AdminSectionCard
            title="Corporate Inquiries & RFPs"
            description="Triage incoming advisory RFPs, training enquiries, sponsorship requests, and callback messages."
            icon={<Inbox className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Corporate Inquiries & RFPs"
              data={inquiries}
              columns={inquiryColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search name, organisation, email, subject, message…"
              searchAccessor={(r) =>
                `${r.full_name} ${r.email} ${r.organization ?? ''} ${r.subject ?? ''} ${r.message}`
              }
              filters={[
                {
                  key: 'type',
                  label: 'Inquiry Type',
                  options: [
                    { value: 'general', label: 'General' },
                    { value: 'academy_training', label: 'Academy Training' },
                    { value: 'esg_advisory', label: 'ESG Advisory' },
                    { value: 'assurance', label: 'Assurance' },
                    { value: 'event_sponsorship', label: 'Event Sponsorship' },
                    { value: 'callback', label: 'Callback Request' },
                  ],
                  predicate: (r, v) => r.inquiry_type === v,
                },
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'new', label: 'New' },
                    { value: 'in_progress', label: 'In Progress' },
                    { value: 'resolved', label: 'Resolved' },
                    { value: 'archived', label: 'Archived' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
              ]}
              dateAccessor={(r) => r.created_at}
              dateFilterLabel="Received"
              csvFilename="tsl-inquiries.csv"
              bulkActions={inquiryBulkActions}
            />
          </AdminSectionCard>
        </div>
      )}

      {/* NEWS MODAL */}
      <AdminDialog
        open={newsOpen}
        onClose={() => setNewsOpen(false)}
        title={newsForm.id ? 'Edit News Article' : 'Publish News / Technical Memo'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewsOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            {canManageMedia && (
              <button
                type="submit"
                form="news-form"
                disabled={busy}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {busy ? 'Saving…' : 'Save Article'}
              </button>
            )}
          </>
        }
      >
        <form id="news-form" onSubmit={(e) => void saveNews(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-ntitle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Headline
              </label>
              <input
                id={`${fid}-ntitle`}
                type="text"
                required
                value={newsForm.title}
                onChange={(e) =>
                  setNewsForm((p) => ({
                    ...p,
                    title: e.target.value,
                    slug: p.id ? p.slug : slugify(e.target.value),
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-nslug`} className="block text-xs font-semibold text-slate-700 mb-1">
                Slug
              </label>
              <input
                id={`${fid}-nslug`}
                type="text"
                required
                spellCheck={false}
                value={newsForm.slug}
                onChange={(e) => setNewsForm((p) => ({ ...p, slug: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ncat`} className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <input
                id={`${fid}-ncat`}
                type="text"
                value={newsForm.category}
                onChange={(e) => setNewsForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-nauth`} className="block text-xs font-semibold text-slate-700 mb-1">
                Author Name
              </label>
              <input
                id={`${fid}-nauth`}
                type="text"
                value={newsForm.author_name}
                onChange={(e) => setNewsForm((p) => ({ ...p, author_name: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <AdminImageUploader
                label="Article Cover Image"
                value={newsForm.cover_image_url}
                onChange={(url) => setNewsForm((p) => ({ ...p, cover_image_url: url }))}
                folder="news"
                aspectHint="banner"
                disabled={!canManageMedia}
                hint="Converted automatically to WebP and used on Newsroom cards and Open Graph social link previews (tsl-media/news)."
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${fid}-nimgalt`} className="block text-xs font-semibold text-slate-700 mb-1">
                Cover Image Alt Text
              </label>
              <input
                id={`${fid}-nimgalt`}
                type="text"
                value={newsForm.cover_image_alt}
                onChange={(e) => setNewsForm((p) => ({ ...p, cover_image_alt: e.target.value }))}
                placeholder="Describe the cover photograph for screen readers…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ntags`} className="block text-xs font-semibold text-slate-700 mb-1">
                Tags (comma-separated)
              </label>
              <input
                id={`${fid}-ntags`}
                type="text"
                value={newsForm.tags}
                onChange={(e) => setNewsForm((p) => ({ ...p, tags: e.target.value }))}
                placeholder="IFRS S1, ICAG, Ghana ESG…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-npub`} className="block text-xs font-semibold text-slate-700 mb-1">
                Publish Date &amp; Time
              </label>
              <input
                id={`${fid}-npub`}
                type="datetime-local"
                value={newsForm.published_at}
                onChange={(e) => setNewsForm((p) => ({ ...p, published_at: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor={`${fid}-nex`} className="block text-xs font-semibold text-slate-700 mb-1">
              Excerpt
            </label>
            <textarea
              id={`${fid}-nex`}
              rows={2}
              value={newsForm.excerpt}
              onChange={(e) => setNewsForm((p) => ({ ...p, excerpt: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-nbody`} className="block text-xs font-semibold text-slate-700 mb-1">
              Full Article Body (Markdown / Plain Text)
            </label>
            <textarea
              id={`${fid}-nbody`}
              rows={7}
              value={newsForm.body}
              onChange={(e) => setNewsForm((p) => ({ ...p, body: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={newsForm.is_published}
                onChange={(e) => setNewsForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Published
            </label>
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={newsForm.is_featured}
                onChange={(e) => setNewsForm((p) => ({ ...p, is_featured: e.target.checked }))}
                className="w-4 h-4 accent-[#0C6460]"
              />
              Featured
            </label>
          </div>
        </form>
      </AdminDialog>

      {/* ALBUM MODAL */}
      <AdminDialog
        open={albumOpen}
        onClose={() => setAlbumOpen(false)}
        title={albumForm.id ? 'Edit Gallery Album' : 'Create Gallery Album'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAlbumOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            {canManageMedia && (
              <button
                type="submit"
                form="album-form"
                disabled={busy}
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Save Album'}
              </button>
            )}
          </>
        }
      >
        <form id="album-form" onSubmit={(e) => void saveAlbum(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-atitle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Album Title
              </label>
              <input
                id={`${fid}-atitle`}
                type="text"
                required
                value={albumForm.title}
                onChange={(e) =>
                  setAlbumForm((p) => ({
                    ...p,
                    title: e.target.value,
                    slug: p.id ? p.slug : slugify(e.target.value),
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-aslug`} className="block text-xs font-semibold text-slate-700 mb-1">
                Slug
              </label>
              <input
                id={`${fid}-aslug`}
                type="text"
                required
                spellCheck={false}
                value={albumForm.slug}
                onChange={(e) => setAlbumForm((p) => ({ ...p, slug: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-aloc`} className="block text-xs font-semibold text-slate-700 mb-1">
                Location
              </label>
              <input
                id={`${fid}-aloc`}
                type="text"
                value={albumForm.location}
                onChange={(e) => setAlbumForm((p) => ({ ...p, location: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-adate`} className="block text-xs font-semibold text-slate-700 mb-1">
                Event Date
              </label>
              <input
                id={`${fid}-adate`}
                type="date"
                value={albumForm.event_date}
                onChange={(e) => setAlbumForm((p) => ({ ...p, event_date: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <AdminImageUploader
              label="Album Cover Image"
              value={albumForm.cover_image_url}
              onChange={(url) => setAlbumForm((p) => ({ ...p, cover_image_url: url }))}
              folder="gallery"
              aspectHint="photo"
              disabled={!canManageMedia}
              hint="Converted automatically to WebP and stored in Supabase Storage (tsl-media/gallery)."
            />
          </div>
          <div>
            <label htmlFor={`${fid}-adesc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id={`${fid}-adesc`}
              rows={2}
              value={albumForm.description}
              onChange={(e) => setAlbumForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={albumForm.is_published}
              onChange={(e) => setAlbumForm((p) => ({ ...p, is_published: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460]"
            />
            Published
          </label>
        </form>
      </AdminDialog>

      {/* ALBUM PHOTOS MANAGER MODAL */}
      <AdminDialog
        open={Boolean(photosAlbum)}
        onClose={() => setPhotosAlbum(null)}
        title={`Manage Photos: ${photosAlbum?.title ?? ''}`}
        size="xl"
      >
        <div className="space-y-6">
          {canManageMedia && (
            <div className="space-y-4">
              {/* Batch Multi-Photo WebP Upload directly into selected album */}
              <div className="p-4 bg-[#EFFDFC]/50 border border-[#0C6460]/20 rounded-xl">
                <AdminMultiImageUploader
                  folder="gallery"
                  disabled={busy}
                  label="Batch Upload Photos to Album (Auto WebP)"
                  hint="Drop or select multiple images at once. Each photo is converted to WebP in your browser, stored in tsl-media/gallery, and added immediately to this album."
                  onUploaded={handleBatchUploadPhotos}
                />
              </div>

              {/* Single Photo / Flyer Upload with custom metadata */}
              <form
                onSubmit={(e) => void addPhotoToAlbum(e)}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
              >
                <h2 className="text-sm font-semibold text-slate-900">
                  Add Single Photo or Flyer with Custom Metadata
                </h2>
                <AdminImageUploader
                  label="Photo or Event Flyer"
                  value={photoDraft.image_url}
                  onChange={(url, meta) =>
                    setPhotoDraft((p) => ({
                      ...p,
                      image_url: url,
                      title: p.title || (meta ? humanizeImageFileName(meta.originalName) : ''),
                      alt_text:
                        p.alt_text || (meta ? humanizeImageFileName(meta.originalName) : ''),
                    }))
                  }
                  folder="gallery"
                  aspectHint="photo"
                  disabled={busy}
                  hint="Upload a single image as WebP (or paste an existing Storage URL) then set custom alt text, tags, and featured status."
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    aria-label="Photo Title"
                    placeholder="Title (optional)…"
                    value={photoDraft.title}
                    onChange={(e) => setPhotoDraft((p) => ({ ...p, title: e.target.value }))}
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <input
                    type="text"
                    aria-label="Accessible Alt Text"
                    placeholder="Accessible Alt Text (describe the photo)…"
                    value={photoDraft.alt_text}
                    onChange={(e) => setPhotoDraft((p) => ({ ...p, alt_text: e.target.value }))}
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <input
                    type="text"
                    aria-label="Photo Tags"
                    placeholder="Tags (comma-separated, e.g. summit, flyer)…"
                    value={photoDraft.tags}
                    onChange={(e) => setPhotoDraft((p) => ({ ...p, tags: e.target.value }))}
                    className="min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={photoDraft.is_featured}
                      onChange={(e) =>
                        setPhotoDraft((p) => ({ ...p, is_featured: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Mark as Featured
                  </label>
                  <button
                    type="submit"
                    disabled={busy || !photoDraft.image_url.trim()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Add Photo to Album
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {mediaItems
              .filter((m) => m.album_id === photosAlbum?.id)
              .map((photo) => (
                <div
                  key={photo.id}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
                >
                  <img
                    src={photo.image_url}
                    alt={photo.alt_text || photo.title || 'Gallery image'}
                    width={320}
                    height={200}
                    loading="lazy"
                    className={`w-full h-40 bg-slate-100 ${
                      isFlyerMedia(photo) ? 'object-contain p-1.5' : 'object-cover'
                    }`}
                  />
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {photo.title || 'Untitled Photo'}
                      </p>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {photo.alt_text || photo.caption}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={!canManageMedia}
                        onClick={() => void toggleMediaFeatured(photo)}
                        className={`inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold rounded ${
                          photo.is_featured ? 'text-[#B45309]' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Star
                          className="w-3.5 h-3.5"
                          strokeWidth={1.75}
                          fill={photo.is_featured ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                        {photo.is_featured ? 'Featured' : 'Feature'}
                      </button>
                      {canManageMedia && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteConfirm({
                              table: 'gallery_media',
                              id: photo.id,
                              label: photo.title || 'Gallery photo',
                            })
                          }
                          className="inline-flex items-center gap-1 min-h-[44px] px-2.5 text-xs font-semibold text-red-700 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </AdminDialog>

      {/* CAREER MODAL */}
      <AdminDialog
        open={careerOpen}
        onClose={() => setCareerOpen(false)}
        title={careerForm.id ? `Edit Role: ${careerForm.title}` : 'Post Career Opening'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCareerOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            {canManageCareers && (
              <button
                type="submit"
                form="career-form"
                disabled={busy}
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Save Opening'}
              </button>
            )}
          </>
        }
      >
        <form id="career-form" onSubmit={(e) => void saveCareer(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${fid}-ctitle`} className="block text-xs font-semibold text-slate-700 mb-1">
                Role Title
              </label>
              <input
                id={`${fid}-ctitle`}
                type="text"
                required
                value={careerForm.title}
                onChange={(e) =>
                  setCareerForm((p) => ({
                    ...p,
                    title: e.target.value,
                    slug: p.id ? p.slug : slugify(e.target.value),
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cdept`} className="block text-xs font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                id={`${fid}-cdept`}
                type="text"
                value={careerForm.department}
                onChange={(e) => setCareerForm((p) => ({ ...p, department: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cloc`} className="block text-xs font-semibold text-slate-700 mb-1">
                Location
              </label>
              <input
                id={`${fid}-cloc`}
                type="text"
                value={careerForm.location}
                onChange={(e) => setCareerForm((p) => ({ ...p, location: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-ctype`} className="block text-xs font-semibold text-slate-700 mb-1">
                Employment Type
              </label>
              <input
                id={`${fid}-ctype`}
                type="text"
                value={careerForm.employment_type}
                onChange={(e) => setCareerForm((p) => ({ ...p, employment_type: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor={`${fid}-cdead`} className="block text-xs font-semibold text-slate-700 mb-1">
                Application Deadline
              </label>
              <input
                id={`${fid}-cdead`}
                type="date"
                value={careerForm.deadline}
                onChange={(e) => setCareerForm((p) => ({ ...p, deadline: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor={`${fid}-csum`} className="block text-xs font-semibold text-slate-700 mb-1">
              Summary
            </label>
            <textarea
              id={`${fid}-csum`}
              rows={2}
              value={careerForm.summary}
              onChange={(e) => setCareerForm((p) => ({ ...p, summary: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-cdesc`} className="block text-xs font-semibold text-slate-700 mb-1">
              Full Role Description
            </label>
            <textarea
              id={`${fid}-cdesc`}
              rows={4}
              value={careerForm.description}
              onChange={(e) => setCareerForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor={`${fid}-creq`} className="block text-xs font-semibold text-slate-700 mb-1">
              Role Qualifications
            </label>
            <div className="flex gap-2">
              <input
                id={`${fid}-creq`}
                type="text"
                value={reqDraft}
                onChange={(e) => setReqDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!reqDraft.trim()) return;
                    setCareerForm((p) => ({
                      ...p,
                      requirements: [...p.requirements, reqDraft.trim()],
                    }));
                    setReqDraft('');
                  }
                }}
                placeholder="Add requirement and press Enter…"
                className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  if (!reqDraft.trim()) return;
                  setCareerForm((p) => ({
                    ...p,
                    requirements: [...p.requirements, reqDraft.trim()],
                  }));
                  setReqDraft('');
                }}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg"
              >
                Add
              </button>
            </div>
            <ul role="list" className="mt-2 space-y-1">
              {careerForm.requirements.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex items-center justify-between px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <span>{item}</span>
                  <button
                    type="button"
                    aria-label={`Remove requirement ${item}`}
                    onClick={() =>
                      setCareerForm((p) => ({
                        ...p,
                        requirements: p.requirements.filter((_, i) => i !== idx),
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
          <label className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={careerForm.is_published}
              onChange={(e) => setCareerForm((p) => ({ ...p, is_published: e.target.checked }))}
              className="w-4 h-4 accent-[#0C6460]"
            />
            Accepting Applications (Published)
          </label>
        </form>
      </AdminDialog>

      {/* APPLICANT INSPECTOR MODAL */}
      <AdminDialog
        open={Boolean(selectedApplication)}
        onClose={() => setSelectedApplication(null)}
        title={`Applicant: ${selectedApplication?.full_name ?? ''}`}
        description={
          selectedApplication
            ? `${careerTitleMap.get(selectedApplication.career_id) ?? 'Role'} · Applied ${formatDate(selectedApplication.created_at, true)}`
            : undefined
        }
        size="md"
        footer={
          <>
            {canDeleteAdminRecords && selectedApplication && (
              <button
                type="button"
                onClick={() =>
                  setDeleteConfirm({
                    table: 'career_applications',
                    id: selectedApplication.id,
                    label: `application from ${selectedApplication.full_name}`,
                  })
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors mr-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Delete Application
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedApplication(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
          </>
        }
      >
        {selectedApplication && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Email</p>
                <a
                  href={`mailto:${encodeURIComponent(selectedApplication.email)}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#0C6460] hover:underline break-all mt-0.5"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{selectedApplication.email}</span>
                </a>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Phone</p>
                {selectedApplication.phone ? (
                  <a
                    href={`tel:${selectedApplication.phone}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:underline mt-0.5"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{selectedApplication.phone}</span>
                  </a>
                ) : (
                  <p className="font-semibold text-slate-700 mt-0.5">—</p>
                )}
              </div>
              {selectedApplication.linkedin_url && (
                <div>
                  <a
                    href={selectedApplication.linkedin_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] text-xs font-semibold text-[#0C6460] hover:underline"
                  >
                    LinkedIn Profile <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              )}
              {selectedApplication.portfolio_url && (
                <div>
                  <a
                    href={selectedApplication.portfolio_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[44px] text-xs font-semibold text-[#0C6460] hover:underline"
                  >
                    Portfolio / CV <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor={`${fid}-app-stage`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Pipeline Stage
              </label>
              <select
                id={`${fid}-app-stage`}
                disabled={!canManageCareers}
                value={selectedApplication.status}
                onChange={(e) =>
                  void updateApplicationStatus(
                    selectedApplication,
                    e.target.value as ApplicationRow['status']
                  )
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60"
              >
                <option value="new">New</option>
                <option value="reviewing">Reviewing</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="hired">Hired</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Cover Letter / Statement
              </h2>
              <p className="whitespace-pre-wrap text-slate-700 leading-relaxed bg-white p-4 border border-slate-200 rounded-xl">
                {selectedApplication.cover_letter || 'No cover letter provided.'}
              </p>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* INQUIRY TRIAGE MODAL */}
      <AdminDialog
        open={Boolean(selectedInquiry)}
        onClose={() => setSelectedInquiry(null)}
        title={`Inquiry Triage: ${selectedInquiry?.full_name ?? ''}`}
        description={
          selectedInquiry ? `Received ${formatDate(selectedInquiry.created_at, true)}` : undefined
        }
        size="md"
        footer={
          <>
            {canDeleteAdminRecords && selectedInquiry && (
              <button
                type="button"
                onClick={() =>
                  setDeleteConfirm({
                    table: 'inquiries',
                    id: selectedInquiry.id,
                    label: `inquiry from ${selectedInquiry.full_name}`,
                  })
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors mr-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Delete Inquiry
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedInquiry(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
          </>
        }
      >
        {selectedInquiry && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Organisation
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedInquiry.organization || 'Individual'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Inquiry Type
                </p>
                <p className="font-semibold text-slate-900 capitalize mt-0.5">
                  {selectedInquiry.inquiry_type.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <a
                  href={`mailto:${encodeURIComponent(selectedInquiry.email)}?subject=${encodeURIComponent(`Re: ${selectedInquiry.subject || 'TSL Sustainability'}`)}`}
                  className="font-semibold text-[#0C6460] hover:underline truncate"
                >
                  {selectedInquiry.email}
                </a>
              </div>
              {selectedInquiry.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#0C6460] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <a
                    href={`tel:${selectedInquiry.phone}`}
                    className="font-semibold text-slate-900 hover:underline"
                  >
                    {selectedInquiry.phone}
                  </a>
                </div>
              )}
              {selectedInquiry.source_page && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    Source Page
                  </p>
                  <p className="font-mono text-xs text-slate-700 mt-0.5">
                    {selectedInquiry.source_page}
                  </p>
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1">
                {selectedInquiry.subject || 'Inquiry Message'}
              </p>
              <p className="whitespace-pre-wrap text-slate-800 bg-white p-4 border border-slate-200 rounded-xl leading-relaxed">
                {selectedInquiry.message}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label
                  htmlFor={`${fid}-inq-status`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Workflow Status
                </label>
                <select
                  id={`${fid}-inq-status`}
                  disabled={!canManageInquiries}
                  value={selectedInquiry.status}
                  onChange={(e) =>
                    void updateInquiry(selectedInquiry, {
                      status: e.target.value as InquiryStatus,
                    })
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                >
                  <option value="new">New</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-inq-assign`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Assigned Staff Member
                </label>
                <select
                  id={`${fid}-inq-assign`}
                  disabled={!canManageInquiries}
                  value={selectedInquiry.assigned_to ?? ''}
                  onChange={(e) =>
                    void updateInquiry(selectedInquiry, {
                      assigned_to: e.target.value || null,
                    })
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                >
                  <option value="">Unassigned</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.full_name} ({member.role.replace(/_/g, ' ')})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* QUICK BATCH UPLOAD MODAL */}
      <AdminDialog
        open={batchUploadOpen}
        onClose={() => setBatchUploadOpen(false)}
        title="Batch Upload Photos (Auto WebP)"
        description="Choose a destination gallery album, then drop or select multiple photos. Every image is converted to WebP and uploaded directly to Supabase Storage."
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setBatchUploadOpen(false)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Done
          </button>
        }
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor={`${fid}-batch-album`}
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Destination Album
            </label>
            <select
              id={`${fid}-batch-album`}
              value={batchUploadAlbumId}
              onChange={(e) => setBatchUploadAlbumId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {albums.map((alb) => (
                <option key={alb.id} value={alb.id}>
                  {alb.title} ({formatNumber(albumMediaCount(alb.id))} photos)
                </option>
              ))}
            </select>
          </div>
          <AdminMultiImageUploader
            folder="gallery"
            disabled={busy || !batchUploadAlbumId}
            label="Select or Drop Photos for Batch Upload"
            hint="Images are converted to WebP in your browser (tsl-media/gallery) and added directly into the selected album."
            onUploaded={async (items) => {
              const target = albums.find((a) => a.id === batchUploadAlbumId);
              await handleBatchUploadPhotosForAlbum(target, items);
            }}
          />
        </div>
      </AdminDialog>

      {/* BULK MOVE TO ALBUM MODAL */}
      <AdminDialog
        open={Boolean(bulkMoveState)}
        onClose={() => setBulkMoveState(null)}
        title="Move Selected Media to Album"
        description={
          bulkMoveState
            ? `Reassign ${formatNumber(bulkMoveState.rows.length)} selected media item${bulkMoveState.rows.length === 1 ? '' : 's'} to another gallery album.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkMoveState(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="bulk-move-album-form"
              disabled={busy || !moveTargetAlbumId}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <FolderInput className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {busy ? 'Moving…' : 'Move Photos'}
            </button>
          </>
        }
      >
        <form
          id="bulk-move-album-form"
          onSubmit={(e) => void handleConfirmBulkMoveAlbum(e)}
          className="space-y-4"
        >
          {bulkMoveState && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="text-xs font-semibold text-slate-700 tabular-nums">
                Selected assets ({formatNumber(bulkMoveState.rows.length)})
              </p>
              <div className="flex flex-wrap gap-2">
                {bulkMoveState.rows.slice(0, 4).map((photo) => (
                  <div
                    key={photo.id}
                    className="inline-flex items-center gap-2 px-2 py-1 bg-white border border-slate-200 rounded-lg max-w-[180px]"
                  >
                    <img
                      src={photo.image_url}
                      alt=""
                      width={28}
                      height={20}
                      className={`w-7 h-5 rounded shrink-0 bg-slate-100 ${
                        isFlyerMedia(photo) ? 'object-contain' : 'object-cover'
                      }`}
                    />
                    <span className="text-xs text-slate-700 truncate">
                      {photo.title || 'Photo'}
                    </span>
                  </div>
                ))}
                {bulkMoveState.rows.length > 4 && (
                  <span className="inline-flex items-center px-2 py-1 text-xs font-medium text-slate-600 tabular-nums">
                    +{formatNumber(bulkMoveState.rows.length - 4)} more
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor={`${fid}-move-album-select`}
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Destination Album
            </label>
            <select
              id={`${fid}-move-album-select`}
              required
              value={moveTargetAlbumId}
              onChange={(e) => setMoveTargetAlbumId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {albums.map((alb) => (
                <option key={alb.id} value={alb.id}>
                  {alb.title} ({formatNumber(albumMediaCount(alb.id))} photos)
                </option>
              ))}
            </select>
          </div>
        </form>
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleConfirmDelete}
        busy={busy}
        title="Confirm Deletion"
        message={`Permanently delete “${deleteConfirm?.label}”? This action cannot be undone.`}
        confirmLabel="Delete Permanently"
      />

      <ConfirmDialog
        open={Boolean(bulkDeleteConfirm)}
        onClose={() => setBulkDeleteConfirm(null)}
        onConfirm={handleConfirmBulkDelete}
        busy={busy}
        title="Confirm Bulk Deletion"
        message={`Permanently delete ${bulkDeleteConfirm?.ids.length ?? 0} selected ${bulkDeleteConfirm?.entityLabel ?? 'record'}(s)? This action cannot be undone.`}
        confirmLabel="Delete Selected"
      />
    </div>
  );
}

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
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Globe,
  Handshake,
  Home,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Link2,
  Loader2,
  Moon,
  Plus,
  Save,
  Search,
  ShieldAlert,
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
import { isTrustedTslStorageUrl } from '../../../lib/documentBranding';
import {
  formatFileSize,
  uploadImageAsWebp,
  type UploadedMediaItem,
} from '../../../lib/mediaUpload';
import { useAdmin } from '../../../components/admin/AdminContext';
import {
  AdminDataTable,
  type BulkAction,
  type TableColumn,
} from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminPaginationBar,
  AdminStatusPill,
  paginateItems,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  exportToCsv,
  formatNumber,
  logAudit,
  parseCsvText,
  slugify,
} from '../../../components/admin/adminUtils';

type PartnerRow = TableRow<'partners_sponsors'>;
type EventSummary = Pick<TableRow<'events'>, 'id' | 'title' | 'start_date'>;
type LogoFilter = 'all' | 'missing' | 'has_logo';
type ViewMode = 'grid' | 'table';
type GridSortKey = 'order_asc' | 'order_desc' | 'name_asc' | 'name_desc' | 'tier_asc' | 'newest';
type PlacementSurfaceFilter =
  | 'all'
  | 'home'
  | 'badges'
  | 'certificates'
  | 'newsletters'
  | 'event_detail';
type PlacementSurfaceField =
  | 'featured_on_home'
  | 'show_on_event_badges'
  | 'show_on_certificates'
  | 'show_on_newsletters'
  | 'show_on_event_detail';
type PartnerToggleField = 'is_published' | PlacementSurfaceField;

const EXTERNAL_LOGO_BLOCKED_MESSAGE =
  'External logo URLs are blocked to protect certificates, badges, and emails from broken hotlinks. Upload the logo directly into TSL Storage above.';

const PLACEMENT_SURFACES: ReadonlyArray<{
  key: Exclude<PlacementSurfaceFilter, 'all'>;
  field: PlacementSurfaceField;
  label: string;
  shortLabel: string;
  tone: AdminTone;
  description: string;
}> = [
  {
    key: 'home',
    field: 'featured_on_home',
    label: 'Homepage Carousel',
    shortLabel: 'Homepage',
    tone: 'amber',
    description: 'Show in top homepage ecosystem showcase',
  },
  {
    key: 'badges',
    field: 'show_on_event_badges',
    label: 'Event Badges',
    shortLabel: 'Badges',
    tone: 'teal',
    description: 'Include on printed delegate badge sponsor strips',
  },
  {
    key: 'certificates',
    field: 'show_on_certificates',
    label: 'Certificates',
    shortLabel: 'Certificates',
    tone: 'forest',
    description: 'Available for certificate co-branding and footer strips',
  },
  {
    key: 'newsletters',
    field: 'show_on_newsletters',
    label: 'Newsletters',
    shortLabel: 'Newsletters',
    tone: 'sky',
    description: 'Prioritized for sponsored newsletter spotlight banners',
  },
  {
    key: 'event_detail',
    field: 'show_on_event_detail',
    label: 'Event Detail Page',
    shortLabel: 'Event Detail',
    tone: 'emerald',
    description: 'Display on public event detail pages',
  },
];

function isSurfaceActive(row: PartnerRow, field: PlacementSurfaceField): boolean {
  if (field === 'show_on_event_detail') {
    return row.show_on_event_detail ?? true;
  }
  return Boolean(row[field]);
}

function matchesPlacementSurface(row: PartnerRow, surface: PlacementSurfaceFilter): boolean {
  switch (surface) {
    case 'home':
      return Boolean(row.featured_on_home);
    case 'badges':
      return Boolean(row.show_on_event_badges);
    case 'certificates':
      return Boolean(row.show_on_certificates);
    case 'newsletters':
      return Boolean(row.show_on_newsletters);
    case 'event_detail':
      return row.show_on_event_detail ?? true;
    case 'all':
    default:
      return true;
  }
}

/**
 * Wraps an uploaded logo File with a versioned `<slug>-<timestamp>.<ext>` name
 * so every upload creates a brand-new immutable object in `tsl-media/partners/`
 * and never overwrites or deletes historical Storage keys referenced inside
 * frozen `issued_certificates.template_snapshot` records.
 */
function createVersionedPartnerLogoFile(file: File, partnerSlugOrName: string): File {
  const rawExtMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
  const ext = rawExtMatch
    ? rawExtMatch[1].toLowerCase()
    : file.type === 'image/svg+xml'
      ? 'svg'
      : 'png';
  const safeSlug = slugify(partnerSlugOrName || 'partner') || 'partner';
  const versionedName = `${safeSlug}-${Date.now()}.${ext}`;
  return new File([file], versionedName, {
    type: file.type,
    lastModified: file.lastModified || Date.now(),
  });
}

function getLogoSavingsLabel(meta: UploadedMediaItem): string {
  const formatLabel = meta.contentType === 'image/svg+xml' ? 'SVG' : 'WebP';
  if (meta.originalBytes <= 0) return `${formatFileSize(meta.webpBytes)} ${formatLabel}`;
  const pct = Math.round(((meta.originalBytes - meta.webpBytes) / meta.originalBytes) * 100);
  if (pct > 0) {
    return `${formatFileSize(meta.originalBytes)} → ${formatFileSize(meta.webpBytes)} ${formatLabel} (−${pct}%)`;
  }
  return `${formatFileSize(meta.webpBytes)} ${formatLabel}`;
}

const MEDIA_CHANNEL_OPTIONS = [
  'TV',
  'Radio',
  'Print',
  'Digital',
  'TV & Radio',
  'Print & Digital',
  'Radio, TV & Digital',
  'TV, Radio & Digital',
] as const;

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
  media_channel: string;
  logo_url: string;
  website_url: string;
  description: string;
  event_id: string;
  featured_on_home: boolean;
  show_on_event_badges: boolean;
  show_on_certificates: boolean;
  show_on_newsletters: boolean;
  show_on_event_detail: boolean;
  is_published: boolean;
  display_order: number;
}

const EMPTY_FORM: PartnerFormState = {
  name: '',
  slug: '',
  category: 'strategic_partner',
  media_channel: '',
  logo_url: '',
  website_url: '',
  description: '',
  event_id: '',
  featured_on_home: true,
  show_on_event_badges: false,
  show_on_certificates: false,
  show_on_newsletters: false,
  show_on_event_detail: true,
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

function isMissingPlacementColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: string; message?: string };
  const msg = String(rec.message ?? '');
  const mentionsPlacementCol =
    msg.includes('show_on_event_badges') ||
    msg.includes('show_on_certificates') ||
    msg.includes('show_on_newsletters') ||
    msg.includes('show_on_event_detail');
  return (
    mentionsPlacementCol &&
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

type BatchMatchConfidence = 'exact' | 'strong' | 'partial' | 'manual' | 'none';

interface BatchLogoItem {
  id: string;
  file: File;
  previewUrl: string;
  partnerId: string; // '' means Skip
  matchConfidence: BatchMatchConfidence;
  uploadStatus: 'pending' | 'uploading' | 'done' | 'error';
  errorMessage?: string;
}

const MATCH_STOPWORDS = new Set([
  'of',
  'and',
  'the',
  'for',
  'in',
  'at',
  'to',
  'ltd',
  'limited',
  'inc',
  'plc',
  'corp',
  'logo',
  'mark',
  'icon',
  'badge',
]);

function isAcceptedLogoFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (
    file.type &&
    [
      'image/webp',
      'image/jpeg',
      'image/png',
      'image/avif',
      'image/gif',
      'image/svg+xml',
    ].includes(file.type.toLowerCase())
  ) {
    return true;
  }
  return /\.(webp|jpe?g|png|avif|gif|svg)$/i.test(lower);
}

function autoMatchPartnerForFile(
  filename: string,
  partners: PartnerRow[],
  alreadyMatchedIds: Set<string>
): { partnerId: string; confidence: BatchMatchConfidence } {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const rawSlug = slugify(withoutExt);
  const stripped = withoutExt.replace(
    /[-_\s]+(logo|mark|icon|badge|dark|light|white|black|color|colour|transparent|horizontal|vertical|final|v\d+)$/gi,
    ''
  );
  const cleanSlug = slugify(stripped) || rawSlug;
  if (!cleanSlug) return { partnerId: '', confidence: 'none' };

  const fileTokens = cleanSlug
    .split('-')
    .filter((t) => t.length >= 2 && !MATCH_STOPWORDS.has(t));

  let bestId = '';
  let bestScore = 0;
  let bestConfidence: BatchMatchConfidence = 'none';

  for (const partner of partners) {
    const pSlug = slugify(partner.slug || partner.name);
    const pNameSlug = slugify(partner.name);
    const pInitials = getInitials(partner.name).toLowerCase();
    const lacksLogo = !partner.logo_url || !partner.logo_url.trim();

    let score = 0;
    let confidence: BatchMatchConfidence = 'none';

    if (
      cleanSlug === pSlug ||
      rawSlug === pSlug ||
      cleanSlug === pNameSlug ||
      rawSlug === pNameSlug
    ) {
      score = 100;
      confidence = 'exact';
    } else if (cleanSlug.length >= 2 && cleanSlug === pInitials) {
      score = 84;
      confidence = 'strong';
    } else if (
      cleanSlug.length >= 3 &&
      (pSlug.includes(cleanSlug) ||
        (pSlug.length >= 3 && cleanSlug.includes(pSlug)) ||
        pNameSlug.includes(cleanSlug) ||
        (pNameSlug.length >= 3 && cleanSlug.includes(pNameSlug)))
    ) {
      const shortest = Math.min(cleanSlug.length, Math.max(pSlug.length, 1));
      const longest = Math.max(cleanSlug.length, pSlug.length, 1);
      score = 64 + Math.round((shortest / longest) * 16);
      confidence = 'strong';
    } else if (fileTokens.length > 0) {
      const partnerTokenSet = new Set(
        `${pSlug}-${pNameSlug}`
          .split('-')
          .filter((t) => t.length >= 2 && !MATCH_STOPWORDS.has(t))
      );
      if (partnerTokenSet.size > 0) {
        let overlap = 0;
        for (const tok of fileTokens) {
          if (partnerTokenSet.has(tok)) {
            overlap += 1;
          } else {
            for (const pTok of partnerTokenSet) {
              if (
                tok.length >= 4 &&
                pTok.length >= 4 &&
                (pTok.startsWith(tok) || tok.startsWith(pTok))
              ) {
                overlap += 0.7;
                break;
              }
            }
          }
        }
        if (overlap > 0) {
          const unionSize = new Set([...fileTokens, ...partnerTokenSet]).size;
          const jaccard = overlap / Math.max(unionSize, 1);
          score = Math.round(36 + jaccard * 32);
          confidence = 'partial';
        }
      }
    }

    if (score > 0) {
      if (lacksLogo) score += 12;
      if (alreadyMatchedIds.has(partner.id)) {
        score -= confidence === 'exact' ? 6 : 16;
      }
      if (score > bestScore) {
        bestScore = score;
        bestId = partner.id;
        bestConfidence = confidence;
      }
    }
  }

  if (bestScore >= 38 && bestId) {
    return { partnerId: bestId, confidence: bestConfidence };
  }
  return { partnerId: '', confidence: 'none' };
}

const PARTNER_CSV_HEADERS = [
  'name',
  'category',
  'website_url',
  'description',
  'featured_on_home',
  'is_published',
  'display_order',
  'slug',
];

const PARTNER_CSV_TEMPLATE_ROWS: (string | number | boolean)[][] = [
  [
    'Institute of Chartered Accountants Ghana (ICAG)',
    'regulatory_partner',
    'https://icagh.org',
    'Statutory accountancy regulator collaborating on Ghana IFRS S1 and S2 sustainability reporting readiness.',
    true,
    true,
    10,
    'icag',
  ],
  [
    'Ghana Association of Banks (GAB)',
    'strategic_partner',
    'https://gab.com.gh',
    'Banking sector trade association partnering on sustainable finance and climate risk workshops.',
    true,
    true,
    20,
    'ghana-association-of-banks',
  ],
];

const VALID_PARTNER_CATEGORIES = new Set<string>(PARTNER_TIERS.map((t) => t.value));

function parseCsvCategory(raw: string | undefined): {
  valid: boolean;
  value: PartnerSponsorCategory;
  error?: string;
} {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { valid: true, value: 'strategic_partner' };
  const normalized = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_PARTNER_CATEGORIES.has(normalized)) {
    return { valid: true, value: normalized as PartnerSponsorCategory };
  }
  const byLabel = PARTNER_TIERS.find(
    (t) =>
      t.label.toLowerCase() === trimmed.toLowerCase() ||
      t.shortLabel.toLowerCase() === trimmed.toLowerCase()
  );
  if (byLabel) return { valid: true, value: byLabel.value };
  return {
    valid: false,
    value: 'strategic_partner',
    error: `Unknown category "${trimmed}". Use one of: ${PARTNER_TIERS.map((t) => t.value).join(', ')}.`,
  };
}

function parseCsvBoolean(raw: string | undefined, fallback: boolean): boolean {
  const val = (raw ?? '').trim().toLowerCase();
  if (!val) return fallback;
  if (['true', '1', 'yes', 'y'].includes(val)) return true;
  if (['false', '0', 'no', 'n'].includes(val)) return false;
  return fallback;
}

interface ParsedPartnerCsvRow {
  rowNumber: number;
  name: string;
  slug: string;
  category: PartnerSponsorCategory;
  website_url: string | null;
  description: string | null;
  featured_on_home: boolean;
  is_published: boolean;
  display_order: number;
  existingId: string | null;
  status: 'new' | 'update' | 'skip_duplicate' | 'invalid';
  errors: string[];
}

export function PartnersSponsorsManager() {
  const { actor, hasPermission, notify } = useAdmin();
  const canManage = hasPermission('cms.edit') || hasPermission('events.manage');
  const fid = useId();
  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const quickUploadTargetRef = useRef<PartnerRow | null>(null);
  const modalLogoFileInputRef = useRef<HTMLInputElement>(null);
  const batchFileInputRef = useRef<HTMLInputElement>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const batchItemsRef = useRef<BatchLogoItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);

  // Layout & quick logo-readiness controls
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [logoFilter, setLogoFilter] = useState<LogoFilter>('all');

  // Card Grid view filters, sorting, pagination & selection
  const [gridSearch, setGridSearch] = useState('');
  const [gridCategory, setGridCategory] = useState('all');
  const [gridMediaChannel, setGridMediaChannel] = useState('all');
  const [gridEvent, setGridEvent] = useState('all');
  const [gridStatus, setGridStatus] = useState('all');
  const [gridSurface, setGridSurface] = useState<PlacementSurfaceFilter>('all');
  const [gridSort, setGridSort] = useState<GridSortKey>('order_asc');
  const [gridPage, setGridPage] = useState(1);
  const [gridPageSize, setGridPageSize] = useState(24);
  const [gridSelectedIds, setGridSelectedIds] = useState<Set<string>>(() => new Set());
  const [gridBulkBusy, setGridBulkBusy] = useState(false);

  // Quick inline / drag-drop logo upload states
  const [uploadingPartnerId, setUploadingPartnerId] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [brokenLogoUrls, setBrokenLogoUrls] = useState<Set<string>>(() => new Set());

  // Modal versioned logo uploader states
  const [modalLogoDragging, setModalLogoDragging] = useState(false);
  const [modalLogoUploading, setModalLogoUploading] = useState(false);
  const [modalLogoUploadError, setModalLogoUploadError] = useState<string | null>(null);
  const [modalLastLogoUpload, setModalLastLogoUpload] = useState<UploadedMediaItem | null>(null);
  const [showModalLogoUrlInput, setShowModalLogoUrlInput] = useState(false);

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

  // Bulk Logo Batch Dropzone modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchDragOver, setBatchDragOver] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchLogoItem[]>([]);
  const [batchUploading, setBatchUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    currentFileName: string;
  } | null>(null);
  const [batchSummary, setBatchSummary] = useState<{
    uploaded: number;
    failed: number;
    skipped: number;
  } | null>(null);

  // CSV Import modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvDuplicateMode, setCsvDuplicateMode] = useState<'skip' | 'upsert'>('skip');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvImportSummary, setCsvImportSummary] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
  } | null>(null);

  useEffect(() => {
    batchItemsRef.current = batchItems;
  }, [batchItems]);

  useEffect(() => {
    return () => {
      for (const item of batchItemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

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
    const onCertificates = partners.filter((p) => Boolean(p.show_on_certificates)).length;
    const onNewsletters = partners.filter((p) => Boolean(p.show_on_newsletters)).length;
    const onEventDetail = partners.filter((p) => p.show_on_event_detail ?? true).length;
    return {
      published,
      featured,
      withLogo,
      missingLogo,
      clients,
      eventLinked,
      onBadges,
      onCertificates,
      onNewsletters,
      onEventDetail,
    };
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

  const distinctMediaChannels = useMemo(() => {
    const set = new Set<string>(MEDIA_CHANNEL_OPTIONS);
    for (const row of partners) {
      if (row.media_channel && row.media_channel.trim()) {
        set.add(row.media_channel.trim());
      }
    }
    return Array.from(set);
  }, [partners]);

  const gridFilteredPartners = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    const filtered = partnersFilteredByLogo.filter((row) => {
      if (q) {
        const hay = `${row.name} ${row.slug} ${row.category} ${row.media_channel ?? ''} ${row.website_url ?? ''} ${row.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (gridCategory !== 'all' && row.category !== gridCategory) return false;
      if (gridMediaChannel === '__has_channel__' && !(row.media_channel && row.media_channel.trim())) {
        return false;
      }
      if (
        gridMediaChannel !== 'all' &&
        gridMediaChannel !== '__has_channel__' &&
        (row.media_channel ?? '').trim() !== gridMediaChannel
      ) {
        return false;
      }
      if (gridEvent === '__global__' && row.event_id) return false;
      if (gridEvent !== 'all' && gridEvent !== '__global__' && row.event_id !== gridEvent) return false;
      if (gridStatus === 'published' && !row.is_published) return false;
      if (gridStatus === 'hidden' && row.is_published) return false;
      if (!matchesPlacementSurface(row, gridSurface)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (gridSort) {
        case 'order_desc':
          return (b.display_order ?? 0) - (a.display_order ?? 0) || a.name.localeCompare(b.name);
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'tier_asc':
          return a.category.localeCompare(b.category) || (a.display_order ?? 0) - (b.display_order ?? 0);
        case 'newest':
          return (b.created_at || '').localeCompare(a.created_at || '');
        case 'order_asc':
        default:
          return (a.display_order ?? 0) - (b.display_order ?? 0) || a.name.localeCompare(b.name);
      }
    });
  }, [
    partnersFilteredByLogo,
    gridSearch,
    gridCategory,
    gridMediaChannel,
    gridEvent,
    gridStatus,
    gridSurface,
    gridSort,
  ]);

  useEffect(() => {
    setGridPage(1);
  }, [
    logoFilter,
    gridSearch,
    gridCategory,
    gridMediaChannel,
    gridEvent,
    gridStatus,
    gridSurface,
    gridSort,
  ]);

  const paginatedGrid = useMemo(
    () => paginateItems(gridFilteredPartners, gridPage, gridPageSize),
    [gridFilteredPartners, gridPage, gridPageSize]
  );

  const gridSelectedRows = useMemo(
    () => gridFilteredPartners.filter((row) => gridSelectedIds.has(row.id)),
    [gridFilteredPartners, gridSelectedIds]
  );

  const gridActiveFilterCount = useMemo(() => {
    let count = 0;
    if (gridSearch.trim()) count += 1;
    if (gridCategory !== 'all') count += 1;
    if (gridMediaChannel !== 'all') count += 1;
    if (gridEvent !== 'all') count += 1;
    if (gridStatus !== 'all') count += 1;
    if (gridSurface !== 'all') count += 1;
    return count;
  }, [gridSearch, gridCategory, gridMediaChannel, gridEvent, gridStatus, gridSurface]);

  const urlCheck = useMemo(() => validateWebsiteUrl(form.website_url), [form.website_url]);
  const logoUrlTrimmed = form.logo_url.trim();
  const hasUntrustedLogoUrl = Boolean(logoUrlTrimmed && !isTrustedTslStorageUrl(logoUrlTrimmed));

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
    setModalLogoUploadError(null);
    setModalLastLogoUpload(null);
    setShowModalLogoUrlInput(false);
    setModalOpen(true);
  };

  const openEditModal = (row: PartnerRow) => {
    if (!canManage) {
      notify('error', 'You do not have permission to edit partners, clients, or sponsors.');
      return;
    }
    const existingLogo = row.logo_url ?? '';
    setForm({
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      media_channel: row.media_channel ?? '',
      logo_url: existingLogo,
      website_url: row.website_url ?? '',
      description: row.description ?? '',
      event_id: row.event_id ?? '',
      featured_on_home: row.featured_on_home,
      show_on_event_badges: Boolean(row.show_on_event_badges),
      show_on_certificates: Boolean(row.show_on_certificates),
      show_on_newsletters: Boolean(row.show_on_newsletters),
      show_on_event_detail: row.show_on_event_detail ?? true,
      is_published: row.is_published,
      display_order: row.display_order ?? 0,
    });
    setPreviewImgError(false);
    setModalLogoUploadError(null);
    setModalLastLogoUpload(null);
    setShowModalLogoUrlInput(Boolean(existingLogo.trim() && !isTrustedTslStorageUrl(existingLogo)));
    setModalOpen(true);
  };

  const processModalLogoUpload = useCallback(
    async (file: File | undefined | null) => {
      if (!file || !canManage || modalLogoUploading || saving) return;
      setModalLogoUploadError(null);
      setPreviewImgError(false);
      setModalLogoUploading(true);
      try {
        const versionedFile = createVersionedPartnerLogoFile(
          file,
          form.slug.trim() || form.name.trim() || 'partner'
        );
        const uploaded = await uploadImageAsWebp(versionedFile, 'partners', {
          maxWidth: 1200,
          maxHeight: 1200,
          quality: 0.88,
        });
        setModalLastLogoUpload(uploaded);
        setForm((prev) => ({ ...prev, logo_url: uploaded.url }));
      } catch (err) {
        setModalLogoUploadError(err instanceof Error ? err.message : 'Unable to upload logo.');
      } finally {
        setModalLogoUploading(false);
        if (modalLogoFileInputRef.current) {
          modalLogoFileInputRef.current.value = '';
        }
      }
    },
    [canManage, form.name, form.slug, modalLogoUploading, saving]
  );

  const processQuickLogoUpload = useCallback(
    async (row: PartnerRow, file: File | undefined | null) => {
      if (!file || !canManage || uploadingPartnerId) return;
      setUploadingPartnerId(row.id);
      try {
        const versionedFile = createVersionedPartnerLogoFile(file, row.slug || row.name);
        const uploaded = await uploadImageAsWebp(versionedFile, 'partners', {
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
          summary: `Uploaded versioned logo for "${row.name}" (${uploaded.contentType === 'image/svg+xml' ? 'SVG' : 'WebP'}, ${formatFileSize(uploaded.webpBytes)})`,
        });
        const formatLabel = uploaded.contentType === 'image/svg+xml' ? 'SVG' : 'WebP';
        notify(
          'success',
          `Versioned logo uploaded for "${row.name}" (${formatFileSize(uploaded.webpBytes)} ${formatLabel}) — historical certificate snapshots preserved.`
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
    if (form.logo_url.trim() && !isTrustedTslStorageUrl(form.logo_url)) {
      notify('error', EXTERNAL_LOGO_BLOCKED_MESSAGE);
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
        media_channel:
          form.category === 'media_partner' && form.media_channel.trim()
            ? form.media_channel.trim()
            : null,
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
        show_on_certificates: form.show_on_certificates,
        show_on_newsletters: form.show_on_newsletters,
        show_on_event_detail: form.show_on_event_detail,
      };

      if (form.id) {
        let { error } = await supabase
          .from('partners_sponsors')
          .update(fullPayload)
          .eq('id', form.id);

        let placementColumnFallback = false;
        if (error && isMissingPlacementColumnError(error)) {
          placementColumnFallback = true;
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
          placementColumnFallback ? 'info' : 'success',
          placementColumnFallback
            ? `Saved "${basePayload.name}", but apply Migration 020 to persist all placement surface flags.`
            : `Saved "${basePayload.name}".`
        );
      } else {
        let { data, error } = await supabase
          .from('partners_sponsors')
          .insert(fullPayload)
          .select('id')
          .single();

        let placementColumnFallback = false;
        if (error && isMissingPlacementColumnError(error)) {
          placementColumnFallback = true;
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
          placementColumnFallback ? 'info' : 'success',
          placementColumnFallback
            ? `Added "${basePayload.name}", but apply Migration 020 to persist all placement surface flags.`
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

  const handleToggleField = async (row: PartnerRow, field: PartnerToggleField) => {
    if (!canManage) {
      notify('error', 'You do not have permission to update partners, clients, or sponsors.');
      return;
    }
    const currentValue =
      field === 'is_published'
        ? Boolean(row.is_published)
        : isSurfaceActive(row, field);
    const nextValue = !currentValue;

    const patch =
      field === 'is_published'
        ? { is_published: nextValue }
        : field === 'featured_on_home'
          ? { featured_on_home: nextValue }
          : field === 'show_on_event_badges'
            ? { show_on_event_badges: nextValue }
            : field === 'show_on_certificates'
              ? { show_on_certificates: nextValue }
              : field === 'show_on_newsletters'
                ? { show_on_newsletters: nextValue }
                : { show_on_event_detail: nextValue };

    const { error } = await supabase
      .from('partners_sponsors')
      .update(patch)
      .eq('id', row.id);
    if (error) {
      notify(
        'error',
        isMissingPlacementColumnError(error)
          ? 'Apply Migration 020 (020_institutional_document_branding.sql) to enable all 5 placement surface flags.'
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
            ? 'Enabled on Homepage Carousel'
            : 'Removed from Homepage Carousel'
          : field === 'show_on_event_badges'
            ? nextValue
              ? 'Enabled on Event Badges'
              : 'Removed from Event Badges'
            : field === 'show_on_certificates'
              ? nextValue
                ? 'Enabled on Certificates'
                : 'Removed from Certificates'
              : field === 'show_on_newsletters'
                ? nextValue
                  ? 'Enabled on Newsletters'
                  : 'Removed from Newsletters'
                : nextValue
                  ? 'Enabled on Event Detail Page'
                  : 'Removed from Event Detail Page';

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

  // --- Bulk Logo Batch Dropzone helpers ---
  const partnersByLogoReadiness = useMemo(() => {
    const missingLogo = partners.filter((p) => !p.logo_url || !p.logo_url.trim());
    const withLogo = partners.filter((p) => Boolean(p.logo_url && p.logo_url.trim()));
    return { missingLogo, withLogo };
  }, [partners]);

  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);

  const clearBatchItems = useCallback(() => {
    for (const item of batchItemsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setBatchItems([]);
    setBatchProgress(null);
    setBatchSummary(null);
  }, []);

  const closeBatchModal = () => {
    if (batchUploading) return;
    clearBatchItems();
    setBatchModalOpen(false);
  };

  const stageBatchFiles = useCallback(
    (incomingFiles: FileList | File[]) => {
      const files = Array.from(incomingFiles);
      if (files.length === 0) return;

      const accepted: File[] = [];
      let rejectedCount = 0;
      for (const file of files) {
        if (isAcceptedLogoFile(file)) accepted.push(file);
        else rejectedCount += 1;
      }

      if (rejectedCount > 0) {
        notify(
          'info',
          `Skipped ${rejectedCount} unsupported file(s). Accepted formats: WebP, PNG, JPG, SVG, AVIF, GIF.`
        );
      }
      if (accepted.length === 0) return;

      setBatchSummary(null);
      setBatchItems((prev) => {
        const usedPartnerIds = new Set(prev.map((i) => i.partnerId).filter(Boolean));
        const additions: BatchLogoItem[] = accepted.map((file, idx) => {
          const match = autoMatchPartnerForFile(file.name, partners, usedPartnerIds);
          if (match.partnerId) usedPartnerIds.add(match.partnerId);
          return {
            id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            partnerId: match.partnerId,
            matchConfidence: match.confidence,
            uploadStatus: 'pending',
          };
        });
        return [...prev, ...additions];
      });
    },
    [notify, partners]
  );

  const removeBatchItem = (itemId: string) => {
    if (batchUploading) return;
    setBatchItems((prev) => {
      const target = prev.find((i) => i.id === itemId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== itemId);
    });
  };

  const updateBatchItemPartner = (itemId: string, nextPartnerId: string) => {
    if (batchUploading) return;
    setBatchItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              partnerId: nextPartnerId,
              matchConfidence: nextPartnerId ? 'manual' : 'none',
              uploadStatus: item.uploadStatus === 'done' ? 'pending' : item.uploadStatus,
              errorMessage: undefined,
            }
          : item
      )
    );
  };

  const batchStats = useMemo(() => {
    const matched = batchItems.filter((i) => Boolean(i.partnerId));
    const actionable = matched.filter((i) => i.uploadStatus !== 'done');
    const skipped = batchItems.filter((i) => !i.partnerId);
    const logoPendingTargets = matched.filter((i) => {
      const p = partnerMap.get(i.partnerId);
      return Boolean(p && (!p.logo_url || !p.logo_url.trim()));
    });
    const countsByPartner = new Map<string, number>();
    for (const item of matched) {
      countsByPartner.set(item.partnerId, (countsByPartner.get(item.partnerId) ?? 0) + 1);
    }
    const duplicatePartnerIds = new Set(
      [...countsByPartner.entries()].filter(([, cnt]) => cnt > 1).map(([id]) => id)
    );
    return {
      total: batchItems.length,
      matchedCount: matched.length,
      actionableCount: actionable.length,
      skippedCount: skipped.length,
      logoPendingCount: logoPendingTargets.length,
      duplicatePartnerIds,
    };
  }, [batchItems, partnerMap]);

  const handleConfirmBatchUpload = async () => {
    if (!canManage || batchUploading) return;
    const queue = batchItems.filter((i) => Boolean(i.partnerId) && i.uploadStatus !== 'done');
    if (queue.length === 0) {
      notify('error', 'Match at least one logo file to a partner before uploading.');
      return;
    }

    setBatchUploading(true);
    setBatchSummary(null);

    let uploadedCount = 0;
    let failedCount = 0;
    const uploadedPartnerNames: string[] = [];

    try {
      for (let idx = 0; idx < queue.length; idx += 1) {
        const item = queue[idx];
        const partner = partnerMap.get(item.partnerId);
        setBatchProgress({
          current: idx + 1,
          total: queue.length,
          currentFileName: item.file.name,
        });
        setBatchItems((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? { ...row, uploadStatus: 'uploading', errorMessage: undefined }
              : row
          )
        );

        try {
          const versionedFile = createVersionedPartnerLogoFile(
            item.file,
            partner?.slug || partner?.name || 'partner'
          );
          const uploaded = await uploadImageAsWebp(versionedFile, 'partners', {
            maxWidth: 1200,
            maxHeight: 1200,
            quality: 0.88,
          });
          const { error } = await supabase
            .from('partners_sponsors')
            .update({ logo_url: uploaded.url })
            .eq('id', item.partnerId);
          if (error) throw error;

          uploadedCount += 1;
          if (partner) uploadedPartnerNames.push(partner.name);
          setBatchItems((prev) =>
            prev.map((row) =>
              row.id === item.id ? { ...row, uploadStatus: 'done', errorMessage: undefined } : row
            )
          );
        } catch (err) {
          failedCount += 1;
          const errMsg = err instanceof Error ? err.message : 'Upload failed.';
          setBatchItems((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? { ...row, uploadStatus: 'error', errorMessage: errMsg }
                : row
            )
          );
        }
      }

      const skippedCount = batchItems.filter((i) => !i.partnerId).length;
      setBatchSummary({ uploaded: uploadedCount, failed: failedCount, skipped: skippedCount });

      if (uploadedCount > 0) {
        await logAudit(actor, {
          action: 'partners_sponsors.batch_logo_upload',
          entityType: 'partners_sponsors',
          summary: `Batch uploaded ${uploadedCount} partner logo(s)${failedCount > 0 ? ` (${failedCount} failed)` : ''}`,
          metadata: {
            uploaded_count: uploadedCount,
            failed_count: failedCount,
            skipped_count: skippedCount,
            partners: uploadedPartnerNames.slice(0, 25),
          },
        });
        await loadAll();
      }

      if (failedCount === 0) {
        notify(
          'success',
          `Uploaded ${formatNumber(uploadedCount)} partner logo(s) as WebP — now live on the website.`
        );
      } else if (uploadedCount > 0) {
        notify(
          'info',
          `Uploaded ${formatNumber(uploadedCount)} logo(s); ${formatNumber(failedCount)} failed. Review errors in the batch table.`
        );
      } else {
        notify('error', `All ${formatNumber(failedCount)} logo upload(s) failed. Review row details.`);
      }
    } finally {
      setBatchUploading(false);
      setBatchProgress(null);
    }
  };

  // --- CSV Import helpers ---
  const handleDownloadCsvTemplate = () => {
    exportToCsv(
      'tsl-partners-import-template.csv',
      PARTNER_CSV_HEADERS,
      PARTNER_CSV_TEMPLATE_ROWS
    );
    notify('success', 'Downloaded partners CSV import template.');
  };

  const handleCsvFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvRawText(text);
      setCsvFileName(file.name);
      setCsvImportSummary(null);
    } catch {
      notify('error', 'Unable to read the selected CSV file.');
    } finally {
      if (csvFileInputRef.current) {
        csvFileInputRef.current.value = '';
      }
    }
  };

  const csvPreview = useMemo(() => {
    const rawText = csvRawText.trim();
    if (!rawText) {
      return {
        rows: [] as ParsedPartnerCsvRow[],
        newCount: 0,
        updateCount: 0,
        skipCount: 0,
        invalidCount: 0,
      };
    }

    const parsed = parseCsvText(rawText);
    const existingSlugMap = new Map(partners.map((p) => [p.slug.toLowerCase(), p.id]));
    const maxOrder = partners.reduce((acc, p) => Math.max(acc, p.display_order || 0), 0);
    const seenCsvSlugs = new Set<string>();

    const rows: ParsedPartnerCsvRow[] = parsed.map((rec, idx) => {
      const errors: string[] = [];
      const name = (rec.name ?? '').trim();
      if (!name) errors.push('Missing required "name".');

      const computedSlug = slugify((rec.slug ?? '').trim() || name);
      if (!computedSlug) {
        errors.push('Could not derive a valid URL slug.');
      } else if (seenCsvSlugs.has(computedSlug)) {
        errors.push(`Duplicate slug "${computedSlug}" within this CSV file.`);
      } else {
        seenCsvSlugs.add(computedSlug);
      }

      const catCheck = parseCsvCategory(rec.category);
      if (!catCheck.valid && catCheck.error) errors.push(catCheck.error);

      const urlRes = validateWebsiteUrl(rec.website_url ?? '');
      if (!urlRes.valid && urlRes.reason) errors.push(urlRes.reason);

      const rawOrder = (rec.display_order ?? '').trim();
      const parsedOrder = rawOrder === '' ? maxOrder + (idx + 1) * 10 : Number(rawOrder);
      const displayOrder =
        Number.isFinite(parsedOrder) && parsedOrder >= 0
          ? Math.round(parsedOrder)
          : maxOrder + (idx + 1) * 10;
      if (rawOrder !== '' && (!Number.isFinite(Number(rawOrder)) || Number(rawOrder) < 0)) {
        errors.push('display_order must be a non-negative integer.');
      }

      const existingId = computedSlug ? existingSlugMap.get(computedSlug) ?? null : null;
      let status: ParsedPartnerCsvRow['status'] = 'new';
      if (errors.length > 0) {
        status = 'invalid';
      } else if (existingId) {
        status = csvDuplicateMode === 'upsert' ? 'update' : 'skip_duplicate';
      }

      return {
        rowNumber: idx + 2,
        name,
        slug: computedSlug,
        category: catCheck.value,
        website_url: urlRes.normalized,
        description: (rec.description ?? '').trim() || null,
        featured_on_home: parseCsvBoolean(rec.featured_on_home, true),
        is_published: parseCsvBoolean(rec.is_published, true),
        display_order: displayOrder,
        existingId,
        status,
        errors,
      };
    });

    return {
      rows,
      newCount: rows.filter((r) => r.status === 'new').length,
      updateCount: rows.filter((r) => r.status === 'update').length,
      skipCount: rows.filter((r) => r.status === 'skip_duplicate').length,
      invalidCount: rows.filter((r) => r.status === 'invalid').length,
    };
  }, [csvRawText, csvDuplicateMode, partners]);

  const handleExecuteCsvImport = async () => {
    if (!canManage || csvImporting) return;
    const toInsert = csvPreview.rows.filter((r) => r.status === 'new');
    const toUpdate = csvPreview.rows.filter((r) => r.status === 'update' && r.existingId);
    if (toInsert.length === 0 && toUpdate.length === 0) {
      notify('error', 'No actionable valid rows to import.');
      return;
    }

    setCsvImporting(true);
    try {
      let inserted = 0;
      let updated = 0;

      if (toInsert.length > 0) {
        const insertPayload = toInsert.map((r) => ({
          name: r.name,
          slug: r.slug,
          category: r.category,
          website_url: r.website_url,
          description: r.description,
          featured_on_home: r.featured_on_home,
          is_published: r.is_published,
          display_order: r.display_order,
        }));
        const { error } = await supabase.from('partners_sponsors').insert(insertPayload);
        if (error) throw error;
        inserted = insertPayload.length;
      }

      for (const r of toUpdate) {
        const { error } = await supabase
          .from('partners_sponsors')
          .update({
            name: r.name,
            category: r.category,
            website_url: r.website_url,
            description: r.description,
            featured_on_home: r.featured_on_home,
            is_published: r.is_published,
            display_order: r.display_order,
          })
          .eq('id', r.existingId!);
        if (error) throw error;
        updated += 1;
      }

      const skipped = csvPreview.skipCount;
      setCsvImportSummary({ inserted, updated, skipped });

      await logAudit(actor, {
        action: 'partners_sponsors.csv_import',
        entityType: 'partners_sponsors',
        summary: `CSV imported ${inserted} new and updated ${updated} partner/sponsor record(s) (${skipped} skipped)`,
        metadata: {
          mode: csvDuplicateMode,
          inserted_count: inserted,
          updated_count: updated,
          skipped_count: skipped,
          invalid_count: csvPreview.invalidCount,
        },
      });

      notify(
        'success',
        `CSV import complete: ${formatNumber(inserted)} added, ${formatNumber(updated)} updated${skipped > 0 ? `, ${formatNumber(skipped)} duplicate(s) skipped` : ''}.`
      );
      setCsvRawText('');
      setCsvFileName('');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setCsvImporting(false);
    }
  };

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
      label: 'Tier & Channel',
      sortable: true,
      exportValue: (row) =>
        row.media_channel
          ? `${TIER_META[row.category]?.shortLabel ?? row.category} (${row.media_channel})`
          : (TIER_META[row.category]?.shortLabel ?? row.category),
      render: (row) => {
        const meta = TIER_META[row.category] ?? { label: row.category, shortLabel: row.category, tone: 'slate' as AdminTone };
        return (
          <div className="flex flex-wrap items-center gap-1">
            <AdminStatusPill label={meta.shortLabel} tone={meta.tone} />
            {row.media_channel && (
              <AdminStatusPill label={row.media_channel} tone="teal" />
            )}
          </div>
        );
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
      label: 'Visibility & 5 Surfaces',
      sortable: true,
      exportValue: (row) => {
        const activeSurfaces = PLACEMENT_SURFACES.filter((s) =>
          isSurfaceActive(row, s.field)
        ).map((s) => s.label);
        return `${row.is_published ? 'Published' : 'Hidden'} | ${activeSurfaces.length > 0 ? activeSurfaces.join(', ') : 'No Active Surfaces'}`;
      },
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1 max-w-[320px]">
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
          {PLACEMENT_SURFACES.map((surface) => {
            const active = isSurfaceActive(row, surface.field);
            return (
              <button
                key={surface.key}
                type="button"
                disabled={!canManage}
                aria-pressed={active}
                onClick={() => void handleToggleField(row, surface.field)}
                title={`${surface.label}: ${active ? 'Active — click to disable' : 'Off — click to enable'}`}
                aria-label={
                  active
                    ? `Remove ${row.name} from ${surface.label}`
                    : `Show ${row.name} on ${surface.label}`
                }
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
              >
                <AdminStatusPill
                  label={surface.shortLabel}
                  tone={active ? surface.tone : 'slate'}
                  dot={active}
                />
              </button>
            );
          })}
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBatchSummary(null);
                  setBatchModalOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-[#d8f8f5] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Images className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Batch Upload Logos</span>
                {kpis.missingLogo > 0 && (
                  <span className="rounded-full bg-amber-100 text-[#92400E] border border-amber-300 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                    {formatNumber(kpis.missingLogo)} pending
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvImportSummary(null);
                  setCsvModalOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>Import CSV</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Add Partner, Client or Sponsor
              </button>
            </div>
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
          label="Placement Surfaces"
          value={formatNumber(kpis.onCertificates + kpis.onBadges + kpis.onNewsletters)}
          hint={`${formatNumber(kpis.onBadges)} badges · ${formatNumber(kpis.onCertificates)} certs · ${formatNumber(kpis.onNewsletters)} newsletters`}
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

              <div className="min-w-[165px]">
                <label htmlFor={`${fid}-gchan`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Media Channel
                </label>
                <select
                  id={`${fid}-gchan`}
                  value={gridMediaChannel}
                  onChange={(e) => setGridMediaChannel(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Channels</option>
                  <option value="__has_channel__">Any Media Channel</option>
                  {distinctMediaChannels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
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

              <div className="min-w-[145px]">
                <label htmlFor={`${fid}-gstatus`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Status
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
                </select>
              </div>

              <div className="min-w-[175px]">
                <label htmlFor={`${fid}-gsurface`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Placement Surface
                </label>
                <select
                  id={`${fid}-gsurface`}
                  value={gridSurface}
                  onChange={(e) => setGridSurface(e.target.value as PlacementSurfaceFilter)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Surfaces</option>
                  <option value="home">Homepage Carousel</option>
                  <option value="badges">Event Badges</option>
                  <option value="certificates">Certificates</option>
                  <option value="newsletters">Newsletters</option>
                  <option value="event_detail">Event Detail</option>
                </select>
              </div>

              <div className="min-w-[165px]">
                <label htmlFor={`${fid}-gsort`} className="block text-xs font-semibold text-slate-600 mb-1">
                  Sort By
                </label>
                <select
                  id={`${fid}-gsort`}
                  value={gridSort}
                  onChange={(e) => setGridSort(e.target.value as GridSortKey)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="order_asc">Display Order (Asc)</option>
                  <option value="order_desc">Display Order (Desc)</option>
                  <option value="name_asc">Name (A → Z)</option>
                  <option value="name_desc">Name (Z → A)</option>
                  <option value="tier_asc">Tier / Category</option>
                  <option value="newest">Recently Added</option>
                </select>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {gridActiveFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setGridSearch('');
                      setGridCategory('all');
                      setGridMediaChannel('all');
                      setGridEvent('all');
                      setGridStatus('all');
                      setGridSurface('all');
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
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {paginatedGrid.items.map((row) => {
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
                          {row.media_channel && (
                            <AdminStatusPill label={row.media_channel} tone="teal" />
                          )}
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

                      {/* Quick 1-Click Visibility & 5-Surface Placement Toggles */}
                      <div className="space-y-1 pt-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          Visibility &amp; Placement Surfaces
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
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
                          {PLACEMENT_SURFACES.map((surface) => {
                            const active = isSurfaceActive(row, surface.field);
                            return (
                              <button
                                key={surface.key}
                                type="button"
                                disabled={!canManage}
                                aria-pressed={active}
                                onClick={() => void handleToggleField(row, surface.field)}
                                title={`${surface.label}: ${active ? 'Active — click to disable' : 'Off — click to enable'}`}
                                aria-label={
                                  active
                                    ? `Remove ${row.name} from ${surface.label}`
                                    : `Show ${row.name} on ${surface.label}`
                                }
                                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded-lg disabled:cursor-default"
                              >
                                <AdminStatusPill
                                  label={surface.shortLabel}
                                  tone={active ? surface.tone : 'slate'}
                                  dot={active}
                                />
                              </button>
                            );
                          })}
                        </div>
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

              <AdminPaginationBar
                totalItems={paginatedGrid.totalItems}
                page={paginatedGrid.page}
                pageSize={paginatedGrid.pageSize}
                onPageChange={setGridPage}
                onPageSizeChange={setGridPageSize}
                pageSizeOptions={[12, 24, 48, 96]}
                itemLabel="partners & sponsors"
                sizeLabel="Cards per page"
                ariaLabel="Partners and sponsors grid pagination"
              />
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
          searchPlaceholder="Search organization name, slug, channel, description, website…"
          searchAccessor={(row) =>
            `${row.name} ${row.slug} ${row.category} ${row.media_channel ?? ''} ${row.website_url ?? ''} ${row.description ?? ''}`
          }
          filters={[
            {
              key: 'category',
              label: 'Tier',
              options: PARTNER_TIERS.map((t) => ({ value: t.value, label: t.label })),
              predicate: (row, val) => row.category === val,
            },
            {
              key: 'media_channel',
              label: 'Media Channel',
              options: [
                { value: '__has_channel__', label: 'Any Media Channel' },
                ...distinctMediaChannels.map((ch) => ({ value: ch, label: ch })),
              ],
              predicate: (row, val) =>
                val === '__has_channel__'
                  ? Boolean(row.media_channel && row.media_channel.trim())
                  : (row.media_channel ?? '').trim() === val,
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
              label: 'Status',
              options: [
                { value: 'published', label: 'Published' },
                { value: 'hidden', label: 'Hidden' },
              ],
              predicate: (row, val) =>
                val === 'published' ? row.is_published : !row.is_published,
            },
            {
              key: 'surface',
              label: 'Placement Surface',
              options: [
                { value: 'home', label: 'Homepage Carousel' },
                { value: 'badges', label: 'Event Badges' },
                { value: 'certificates', label: 'Certificates' },
                { value: 'newsletters', label: 'Newsletters' },
                { value: 'event_detail', label: 'Event Detail' },
              ],
              predicate: (row, val) =>
                matchesPlacementSurface(row, val as PlacementSurfaceFilter),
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
              disabled={saving || modalLogoUploading || !urlCheck.valid || hasUntrustedLogoUrl}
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
              {hasUntrustedLogoUrl ? (
                <AdminStatusPill label="External URL Blocked" tone="rose" />
              ) : form.logo_url.trim() ? (
                <AdminStatusPill label="Storage Logo Ready" tone="emerald" dot />
              ) : (
                <AdminStatusPill label="No Logo Uploaded Yet" tone="amber" />
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`${fid}-modal-logo-file`}
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Upload Versioned Logo (Auto WebP · Preserves SVG &amp; Transparency)
                  </label>
                  {modalLastLogoUpload && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-[#024526] border border-emerald-200 tabular-nums">
                      <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                      {getLogoSavingsLabel(modalLastLogoUpload)}
                    </span>
                  )}
                </div>

                <input
                  ref={modalLogoFileInputRef}
                  id={`${fid}-modal-logo-file`}
                  type="file"
                  accept={ACCEPTED_LOGO_TYPES}
                  disabled={saving || modalLogoUploading}
                  onChange={(e) => {
                    void processModalLogoUpload(e.target.files?.[0]);
                  }}
                  className="sr-only"
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!saving && !modalLogoUploading) setModalLogoDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setModalLogoDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setModalLogoDragging(false);
                    if (!saving && !modalLogoUploading) {
                      void processModalLogoUpload(e.dataTransfer.files?.[0]);
                    }
                  }}
                  className={`rounded-xl border-2 border-dashed transition-colors ${
                    hasUntrustedLogoUrl
                      ? 'border-red-300 bg-red-50/40'
                      : modalLogoDragging
                        ? 'border-[#0C6460] bg-[#EFFDFC]'
                        : 'border-slate-300 bg-white/80 hover:border-slate-400'
                  } ${saving ? 'opacity-60 pointer-events-none' : ''}`}
                >
                  {showPreviewLogo && !hasUntrustedLogoUrl ? (
                    <div className="p-3 space-y-3">
                      <div className="relative w-full h-28 rounded-lg overflow-hidden border border-slate-200 bg-slate-100/90 flex items-center justify-center p-2">
                        <img
                          src={form.logo_url}
                          alt="Uploaded partner logo preview"
                          onError={() => setPreviewImgError(true)}
                          className="max-h-full max-w-full object-contain"
                        />
                        {modalLogoUploading && (
                          <div className="absolute inset-0 bg-slate-900/55 flex flex-col items-center justify-center gap-2 text-white text-xs font-semibold">
                            <Loader2
                              className="w-5 h-5 motion-safe:animate-spin"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Uploading versioned WebP logo…</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={saving || modalLogoUploading}
                            onClick={() => modalLogoFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                          >
                            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {modalLogoUploading ? 'Uploading…' : 'Replace Logo'}
                          </button>
                          <button
                            type="button"
                            disabled={saving || modalLogoUploading}
                            onClick={() => {
                              setModalLastLogoUpload(null);
                              setModalLogoUploadError(null);
                              setPreviewImgError(false);
                              setForm((p) => ({ ...p, logo_url: '' }));
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Clear
                          </button>
                        </div>
                        {modalLastLogoUpload && modalLastLogoUpload.width > 0 && (
                          <span className="text-[11px] text-slate-600 tabular-nums">
                            {modalLastLogoUpload.width} × {modalLastLogoUpload.height}px
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 py-5 flex flex-col items-center justify-center text-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#0C6460] shadow-xs">
                        {modalLogoUploading ? (
                          <Loader2
                            className="w-5 h-5 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-slate-800">
                          {modalLogoUploading
                            ? 'Converting to WebP & uploading to TSL Storage…'
                            : 'Drop an organization logo here or browse to upload as WebP'}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          JPEG, PNG, WebP, AVIF, or SVG · Stored under an immutable timestamped key
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          disabled={saving || modalLogoUploading}
                          onClick={() => modalLogoFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                        >
                          <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          {modalLogoUploading ? 'Uploading…' : 'Upload to TSL Storage'}
                        </button>
                        {form.logo_url.trim() && (
                          <button
                            type="button"
                            disabled={saving || modalLogoUploading}
                            onClick={() => {
                              setModalLastLogoUpload(null);
                              setModalLogoUploadError(null);
                              setPreviewImgError(false);
                              setForm((p) => ({ ...p, logo_url: '' }));
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Clear URL
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Recommended: horizontal or square transparent PNG/SVG (at least 320px wide).
                  Replacing a logo writes a brand-new immutable file to TSL Storage so historical
                  certificate snapshots remain intact.
                </p>

                {modalLogoUploadError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900"
                  >
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{modalLogoUploadError}</span>
                  </div>
                )}

                <div>
                  <button
                    type="button"
                    aria-expanded={showModalLogoUrlInput}
                    aria-controls={`${fid}-modal-logo-url-panel`}
                    onClick={() => setShowModalLogoUrlInput((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-slate-700 hover:text-[#0C6460] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Or paste existing TSL Storage URL</span>
                    {showModalLogoUrlInput ? (
                      <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>

                  {showModalLogoUrlInput && (
                    <div id={`${fid}-modal-logo-url-panel`} className="mt-1.5">
                      <label htmlFor={`${fid}-modal-logo-url`} className="sr-only">
                        TSL Storage logo URL
                      </label>
                      <input
                        id={`${fid}-modal-logo-url`}
                        type="url"
                        disabled={saving}
                        spellCheck={false}
                        value={form.logo_url}
                        onChange={(e) => {
                          setPreviewImgError(false);
                          setModalLastLogoUpload(null);
                          setForm((p) => ({ ...p, logo_url: e.target.value }));
                        }}
                        placeholder="https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/..."
                        className={`w-full min-h-[44px] px-3 py-2 text-xs font-mono bg-white border rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 ${
                          hasUntrustedLogoUrl
                            ? 'border-red-400 focus-visible:ring-red-600'
                            : 'border-slate-300 focus-visible:ring-[#0C6460]'
                        }`}
                      />
                    </div>
                  )}
                </div>

                {hasUntrustedLogoUrl && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-red-50 border border-red-300 text-xs text-red-900 font-medium"
                  >
                    <ShieldAlert
                      className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{EXTERNAL_LOGO_BLOCKED_MESSAGE}</span>
                  </div>
                )}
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
                    {showPreviewLogo && !hasUntrustedLogoUrl ? (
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
                      {showPreviewLogo && !hasUntrustedLogoUrl ? (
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
                      {showPreviewLogo && !hasUntrustedLogoUrl ? (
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

                {previewImgError && form.logo_url.trim() && !hasUntrustedLogoUrl && (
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
                onChange={(e) => {
                  const nextCategory = e.target.value as PartnerSponsorCategory;
                  setForm((p) => ({
                    ...p,
                    category: nextCategory,
                    media_channel: nextCategory === 'media_partner' ? p.media_channel : '',
                  }));
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {PARTNER_TIERS.map((tier) => (
                  <option key={tier.value} value={tier.value}>
                    {tier.label}
                  </option>
                ))}
              </select>
            </div>

            {form.category === 'media_partner' && (
              <div>
                <label
                  htmlFor={`${fid}-pchannel`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Media Channel (TV / Radio / Print / Digital)
                </label>
                <select
                  id={`${fid}-pchannel`}
                  value={form.media_channel}
                  onChange={(e) => setForm((p) => ({ ...p, media_channel: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="">Select media channel…</option>
                  {MEDIA_CHANNEL_OPTIONS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                  {form.media_channel &&
                    !(MEDIA_CHANNEL_OPTIONS as readonly string[]).includes(form.media_channel) && (
                      <option value={form.media_channel}>{form.media_channel}</option>
                    )}
                </select>
              </div>
            )}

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
                  Valid external HTTPS URL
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

          {/* 3. PUBLISHING & UNIFIED 5-SURFACE PLACEMENT MATRIX */}
          <section
            aria-label="Publishing status and 5-surface placement matrix"
            className="space-y-3 pt-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Publishing &amp; 5-Surface Placement Matrix
              </h3>
              <span className="text-[11px] text-slate-600">
                Control exactly where this organization appears across web, print, and email surfaces
              </span>
            </div>

            <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:border-[#0C6460]/50 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
              />
              <span className="text-xs leading-snug">
                <strong className="block text-slate-900">Published Live</strong>
                <span className="text-slate-600">
                  Master visibility switch — uncheck to hide from all public pages and pickers
                </span>
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured_on_home}
                  onChange={(e) => setForm((p) => ({ ...p, featured_on_home: e.target.checked }))}
                  className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block text-slate-900">Homepage Carousel</strong>
                  <span className="text-slate-600">Show in top ecosystem band</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_on_event_badges}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, show_on_event_badges: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block text-slate-900">Event Badges</strong>
                  <span className="text-slate-600">Include on badge sponsor strip</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_on_certificates}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, show_on_certificates: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block text-slate-900">Certificates</strong>
                  <span className="text-slate-600">Co-branding &amp; footer endorsement strip</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_on_newsletters}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, show_on_newsletters: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block text-slate-900">Newsletters</strong>
                  <span className="text-slate-600">Prioritized for sponsored spotlight</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460]/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.show_on_event_detail}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, show_on_event_detail: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                />
                <span className="text-xs leading-snug">
                  <strong className="block text-slate-900">Event Detail Page</strong>
                  <span className="text-slate-600">Display on public event detail pages</span>
                </span>
              </label>
            </div>
          </section>
        </form>
      </AdminDialog>

      {/* BULK LOGO BATCH DROPZONE MODAL */}
      <AdminDialog
        open={batchModalOpen}
        onClose={closeBatchModal}
        lightDismiss={!batchUploading}
        title="Batch Upload Organization Logos"
        description="Drop or browse multiple logo files at once. Files are auto-matched by filename to partners and sponsors so you can review and adjust before uploading as WebP."
        size="xl"
        footer={
          <>
            {batchItems.length > 0 && !batchUploading && (
              <button
                type="button"
                onClick={clearBatchItems}
                className="mr-auto inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Clear Queue
              </button>
            )}
            <button
              type="button"
              disabled={batchUploading}
              onClick={closeBatchModal}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {batchSummary && batchStats.actionableCount === 0 ? 'Done' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={batchUploading || batchStats.actionableCount === 0}
              onClick={() => void handleConfirmBatchUpload()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              {batchUploading ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {batchUploading && batchProgress
                ? `Uploading ${batchProgress.current} of ${batchProgress.total}…`
                : `Confirm & Upload Matched Logos (${formatNumber(batchStats.actionableCount)})`}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <input
            ref={batchFileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_LOGO_TYPES}
            disabled={batchUploading}
            onChange={(e) => {
              if (e.target.files) stageBatchFiles(e.target.files);
              e.target.value = '';
            }}
            aria-label="Select multiple partner or sponsor logo files"
            className="sr-only"
          />

          {/* Drag-and-drop / Browse Dropzone */}
          <div
            onDragOver={(e) => {
              if (batchUploading) return;
              e.preventDefault();
              setBatchDragOver(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setBatchDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setBatchDragOver(false);
              if (batchUploading) return;
              if (e.dataTransfer.files) stageBatchFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              batchDragOver
                ? 'border-[#0C6460] bg-[#EFFDFC]'
                : 'border-slate-300 bg-slate-50/70 hover:border-[#0C6460]/60'
            }`}
          >
            <div className="mx-auto inline-flex items-center justify-center w-12 h-12 rounded-xl bg-white border border-slate-200 text-[#0C6460] mb-3">
              <Images className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Drag and drop multiple logo files here
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Supports WebP, PNG, JPG, SVG, AVIF, and GIF. Filenames (for example{' '}
              <code className="font-mono text-slate-800">icag-logo.png</code>) auto-match against
              existing partner slugs and names, prioritizing partners that currently lack a logo.
              Every upload creates a new versioned file in TSL Storage so replacing a logo preserves
              historical certificate snapshots.
            </p>
            <div className="mt-4">
              <button
                type="button"
                disabled={batchUploading}
                onClick={() => batchFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Browse Logo Files
              </button>
            </div>
          </div>

          {/* Live Upload Progress Bar */}
          {batchUploading && batchProgress && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/70 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#024526] tabular-nums">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Loader2
                    className="w-4 h-4 motion-safe:animate-spin shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    Uploading {batchProgress.current} of {batchProgress.total}… ({batchProgress.currentFileName})
                  </span>
                </span>
                <span>
                  {Math.round((batchProgress.current / Math.max(batchProgress.total, 1)) * 100)}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white border border-[#0C6460]/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0C6460] transition-[width]"
                  style={{
                    width: `${Math.round((batchProgress.current / Math.max(batchProgress.total, 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Batch Completion Summary */}
          {batchSummary && (
            <div
              role="status"
              className={`rounded-xl border p-4 text-xs flex flex-wrap items-center justify-between gap-3 ${
                batchSummary.failed > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="tabular-nums">
                  Batch upload complete: {formatNumber(batchSummary.uploaded)} uploaded
                  {batchSummary.failed > 0 ? `, ${formatNumber(batchSummary.failed)} failed` : ''}
                  {batchSummary.skipped > 0 ? `, ${formatNumber(batchSummary.skipped)} skipped` : ''}.
                </span>
              </div>
            </div>
          )}

          {/* Staged Files Preview Confirmation Table */}
          {batchItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="flex flex-wrap items-center gap-2">
                  <AdminStatusPill label={`${formatNumber(batchStats.total)} Staged`} tone="slate" />
                  <AdminStatusPill
                    label={`${formatNumber(batchStats.matchedCount)} Matched`}
                    tone="emerald"
                  />
                  {batchStats.logoPendingCount > 0 && (
                    <AdminStatusPill
                      label={`${formatNumber(batchStats.logoPendingCount)} Filling Missing Logos`}
                      tone="teal"
                    />
                  )}
                  {batchStats.skippedCount > 0 && (
                    <AdminStatusPill
                      label={`${formatNumber(batchStats.skippedCount)} Skipped`}
                      tone="amber"
                    />
                  )}
                </div>
                {batchStats.duplicatePartnerIds.size > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#92400E]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    Multiple files point to the same partner — review assignments below.
                  </span>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-3 py-2.5">Preview</th>
                      <th scope="col" className="px-3 py-2.5">File</th>
                      <th scope="col" className="px-3 py-2.5">Assigned Partner / Sponsor</th>
                      <th scope="col" className="px-3 py-2.5">Logo Status</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {batchItems.map((item) => {
                      const assignedPartner = item.partnerId
                        ? partnerMap.get(item.partnerId)
                        : undefined;
                      const lacksLogo = Boolean(
                        assignedPartner &&
                          (!assignedPartner.logo_url || !assignedPartner.logo_url.trim())
                      );
                      const isDuplicateTarget = Boolean(
                        item.partnerId && batchStats.duplicatePartnerIds.has(item.partnerId)
                      );

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="w-14 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-1 overflow-hidden">
                              <img
                                src={item.previewUrl}
                                alt={`Preview of ${item.file.name}`}
                                className="max-w-full max-h-full object-contain"
                              />
                            </div>
                          </td>
                          <th scope="row" className="px-3 py-2.5 font-medium text-slate-900 max-w-[200px]">
                            <p className="truncate font-mono text-[11px]" title={item.file.name}>
                              {item.file.name}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              {formatFileSize(item.file.size)}
                              {item.matchConfidence === 'exact'
                                ? ' · Exact slug match'
                                : item.matchConfidence === 'strong'
                                  ? ' · Auto-matched'
                                  : item.matchConfidence === 'partial'
                                    ? ' · Suggested match'
                                    : item.matchConfidence === 'manual'
                                      ? ' · Manually selected'
                                      : ' · No automatic match'}
                            </p>
                          </th>
                          <td className="px-3 py-2.5 min-w-[240px]">
                            <label htmlFor={`${fid}-batch-${item.id}`} className="sr-only">
                              Assign partner for {item.file.name}
                            </label>
                            <select
                              id={`${fid}-batch-${item.id}`}
                              disabled={batchUploading || item.uploadStatus === 'done'}
                              value={item.partnerId}
                              onChange={(e) => updateBatchItemPartner(item.id, e.target.value)}
                              className={`w-full min-h-[44px] px-3 py-2 text-xs bg-white border rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                                isDuplicateTarget ? 'border-amber-400 bg-amber-50/40' : 'border-slate-300'
                              }`}
                            >
                              <option value="">Skip (Do not upload)</option>
                              {partnersByLogoReadiness.missingLogo.length > 0 && (
                                <optgroup label="Missing Logo (Priority)">
                                  {partnersByLogoReadiness.missingLogo.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} (No logo yet)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {partnersByLogoReadiness.withLogo.length > 0 && (
                                <optgroup label="Already Has Logo (Will Replace)">
                                  {partnersByLogoReadiness.withLogo.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} (Has logo)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            {item.errorMessage && (
                              <p role="alert" className="text-[11px] font-medium text-red-700 mt-1">
                                {item.errorMessage}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {item.uploadStatus === 'uploading' ? (
                              <AdminStatusPill label="Uploading…" tone="teal" dot />
                            ) : item.uploadStatus === 'done' ? (
                              <AdminStatusPill label="Uploaded Live" tone="emerald" dot />
                            ) : item.uploadStatus === 'error' ? (
                              <AdminStatusPill label="Upload Failed" tone="rose" />
                            ) : !assignedPartner ? (
                              <AdminStatusPill label="Skipped" tone="slate" />
                            ) : lacksLogo ? (
                              <AdminStatusPill label="Currently Lacks Logo" tone="amber" />
                            ) : (
                              <AdminStatusPill label="Replaces Existing Logo" tone="sky" />
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              disabled={batchUploading}
                              onClick={() => removeBatchItem(item.id)}
                              aria-label={`Remove ${item.file.name} from batch`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                            >
                              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </AdminDialog>

      {/* CSV IMPORT MODAL */}
      <AdminDialog
        open={csvModalOpen}
        onClose={() => {
          if (!csvImporting) setCsvModalOpen(false);
        }}
        lightDismiss={!csvImporting}
        title="Import Partners, Clients & Sponsors from CSV"
        description="Upload or paste a CSV sheet with organization records, validate every row in the live preview, and skip duplicates or upsert cleanly by slug."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={handleDownloadCsvTemplate}
              className="mr-auto inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-[#d8f8f5] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Download CSV Template
            </button>
            <button
              type="button"
              disabled={csvImporting}
              onClick={() => setCsvModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={
                csvImporting || csvPreview.newCount + csvPreview.updateCount === 0
              }
              onClick={() => void handleExecuteCsvImport()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              {csvImporting ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <FileSpreadsheet className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {csvImporting
                ? 'Importing…'
                : `Import ${formatNumber(csvPreview.newCount + csvPreview.updateCount)} Valid Row(s)`}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <input
            ref={csvFileInputRef}
            type="file"
            accept=".csv,text/csv"
            disabled={csvImporting}
            onChange={(e) => void handleCsvFileUpload(e)}
            aria-label="Upload partners CSV file"
            className="sr-only"
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-7 flex flex-wrap items-center gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
              <button
                type="button"
                disabled={csvImporting}
                onClick={() => csvFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Choose CSV File
              </button>
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold text-slate-900 truncate">
                  {csvFileName || 'Or paste CSV rows below'}
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Headers: <code className="font-mono">name, category, website_url, description, featured_on_home, is_published, display_order, slug</code>
                </p>
              </div>
            </div>

            <div className="lg:col-span-5">
              <label
                htmlFor={`${fid}-csv-dup-mode`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Duplicate Slug Handling
              </label>
              <select
                id={`${fid}-csv-dup-mode`}
                disabled={csvImporting}
                value={csvDuplicateMode}
                onChange={(e) => setCsvDuplicateMode(e.target.value as 'skip' | 'upsert')}
                className="w-full min-h-[44px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <option value="skip">Skip existing slugs (insert new records only)</option>
                <option value="upsert">Upsert by slug (update matching existing records)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fid}-csv-text`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              CSV Content
            </label>
            <textarea
              id={`${fid}-csv-text`}
              rows={5}
              spellCheck={false}
              disabled={csvImporting}
              value={csvRawText}
              onChange={(e) => {
                setCsvRawText(e.target.value);
                setCsvImportSummary(null);
              }}
              placeholder={
                'name,category,website_url,description,featured_on_home,is_published,display_order,slug\nGhana Standards Authority,regulatory_partner,https://gsa.gov.gh,National standards partner.,true,true,30,gsa'
              }
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            />
          </div>

          {csvImportSummary && (
            <div
              role="status"
              className="p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-950 font-semibold flex items-center gap-2 tabular-nums"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                Import finished: {formatNumber(csvImportSummary.inserted)} inserted,{' '}
                {formatNumber(csvImportSummary.updated)} updated,{' '}
                {formatNumber(csvImportSummary.skipped)} skipped.
              </span>
            </div>
          )}

          {csvPreview.rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <AdminStatusPill
                  label={`${formatNumber(csvPreview.rows.length)} Parsed Row(s)`}
                  tone="slate"
                />
                <AdminStatusPill
                  label={`${formatNumber(csvPreview.newCount)} New`}
                  tone="emerald"
                />
                {csvPreview.updateCount > 0 && (
                  <AdminStatusPill
                    label={`${formatNumber(csvPreview.updateCount)} Will Upsert`}
                    tone="sky"
                  />
                )}
                {csvPreview.skipCount > 0 && (
                  <AdminStatusPill
                    label={`${formatNumber(csvPreview.skipCount)} Duplicate(s) Skipped`}
                    tone="amber"
                  />
                )}
                {csvPreview.invalidCount > 0 && (
                  <AdminStatusPill
                    label={`${formatNumber(csvPreview.invalidCount)} Invalid`}
                    tone="rose"
                  />
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th scope="col" className="px-3 py-2">Row</th>
                      <th scope="col" className="px-3 py-2">Action</th>
                      <th scope="col" className="px-3 py-2">Organization</th>
                      <th scope="col" className="px-3 py-2">Slug</th>
                      <th scope="col" className="px-3 py-2">Category</th>
                      <th scope="col" className="px-3 py-2">Validation Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {csvPreview.rows.slice(0, 50).map((row) => (
                      <tr
                        key={`${row.rowNumber}-${row.slug}`}
                        className={row.status === 'invalid' ? 'bg-red-50/50' : undefined}
                      >
                        <td className="px-3 py-2 font-mono text-slate-500">#{row.rowNumber}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.status === 'new' ? (
                            <AdminStatusPill label="Insert" tone="emerald" />
                          ) : row.status === 'update' ? (
                            <AdminStatusPill label="Upsert" tone="sky" />
                          ) : row.status === 'skip_duplicate' ? (
                            <AdminStatusPill label="Skip Duplicate" tone="amber" />
                          ) : (
                            <AdminStatusPill label="Invalid" tone="rose" />
                          )}
                        </td>
                        <th scope="row" className="px-3 py-2 font-semibold text-slate-900">
                          {row.name || '—'}
                        </th>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                          {row.slug || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {TIER_META[row.category]?.shortLabel ?? row.category}
                        </td>
                        <td className="px-3 py-2 text-[11px]">
                          {row.errors.length > 0 ? (
                            <span className="text-red-700 font-medium">{row.errors.join(' ')}</span>
                          ) : row.status === 'skip_duplicate' ? (
                            <span className="text-amber-900">Slug already exists in directory.</span>
                          ) : (
                            <span className="text-emerald-800">
                              Ready ({row.is_published ? 'Published' : 'Hidden'} · Order #{row.display_order})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {csvPreview.rows.length > 50 && (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Showing first 50 rows of {formatNumber(csvPreview.rows.length)}. All valid rows will be processed on import.
                </p>
              )}
            </div>
          )}
        </div>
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

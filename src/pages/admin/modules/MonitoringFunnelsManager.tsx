import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bot,
  CheckCircle2,
  Database,
  ExternalLink,
  FileSearch,
  FileText,
  Filter,
  Gauge,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Laptop,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { safeCmsHref } from '../../../lib/cmsSafety';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminPaginationBar,
  AdminSectionCard,
  AdminStatusPill,
  paginateItems,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  formatDate,
  formatNumber,
  getAccessToken,
} from '../../../components/admin/adminUtils';

type RangeKey = '7d' | '30d' | '90d';
type MonitoringTab = 'db' | 'seo' | 'vitals' | 'funnels';
type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
type VitalStatus = 'good' | 'needs-improvement' | 'poor' | 'no_data';

interface DbTableMetric {
  table_name: string;
  row_estimate: number;
  total_bytes: number;
  table_bytes: number;
  index_bytes: number;
  dead_tuples: number;
  last_autovacuum: string | null;
}

interface StorageMimeEntry {
  mimetype: string;
  count: number;
  bytes: number;
}

interface StorageLargestFile {
  name: string;
  size_bytes: number;
  mimetype: string;
  updated_at: string | null;
}

interface StorageOrphanItem {
  path: string;
  size_bytes: number;
  mime_type: string;
  created_at: string | null;
  public_url: string | null;
}

function normalizeStorageOrphans(payload: Record<string, unknown>): StorageOrphanItem[] {
  const rawList = Array.isArray(payload.orphans)
    ? payload.orphans
    : Array.isArray(payload.items)
      ? payload.items
      : Array.isArray(payload.files)
        ? payload.files
        : Array.isArray(payload.data)
          ? payload.data
          : [];

  const out: StorageOrphanItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const path = String(rec.path ?? rec.name ?? '').trim();
    if (!path) continue;
    const rawUrl = typeof rec.public_url === 'string' ? rec.public_url.trim() : '';
    const safeUrl = rawUrl ? safeCmsHref(rawUrl, null) : null;
    out.push({
      path,
      size_bytes: Math.max(0, Number(rec.size_bytes ?? rec.size ?? 0) || 0),
      mime_type: String(rec.mime_type ?? rec.mimetype ?? 'application/octet-stream'),
      created_at: rec.created_at ? String(rec.created_at) : null,
      public_url: safeUrl && /^https?:\/\//i.test(safeUrl) ? safeUrl : null,
    });
  }
  return out;
}

interface VitalMetricSummary {
  metric_name: VitalName;
  sample_count: number;
  p50: number | null;
  p75: number | null;
  status: VitalStatus;
  good_pct: number;
  needs_improvement_pct: number;
  poor_pct: number;
}

interface RouteVitalRow {
  path: string;
  samples: number;
  lcp_p75: number | null;
  inp_p75: number | null;
  cls_p75: number | null;
  fcp_p75: number | null;
  ttfb_p75: number | null;
}

interface MonitoringPayload {
  ok: boolean;
  range: RangeKey;
  days: number;
  since: string;
  generated_at: string;
  db_storage: {
    available: boolean;
    error: string | null;
    database_size_bytes: number;
    database_size_pretty: string;
    db_quota_reference_bytes: number;
    db_quota_percent: number;
    active_connections: number;
    max_connections: number;
    postgres_version: string;
    total_public_tables: number;
    rls_enabled_tables: number;
    rls_coverage_pct: number;
    tables: DbTableMetric[];
    storage: {
      bucket_id: string;
      object_count: number;
      total_bytes: number;
      quota_reference_bytes: number;
      quota_percent: number;
      mime_breakdown: StorageMimeEntry[];
      largest_files: StorageLargestFile[];
    };
  };
  seo: {
    meta_title_coverage_pct: number;
    meta_description_coverage_pct: number;
    webp_og_coverage_pct: number;
    default_og_image_ok: boolean;
    default_meta_configured: boolean;
    sitemap_url_count: number;
    published_counts: Record<string, number>;
    ai_discovery: {
      robots_url: string;
      robots_ai_bots_policy: 'allowed' | 'blocked';
      sitemap_url: string;
      llms_summary_url: string;
      llms_full_url: string;
      mcp_endpoint: string;
      mcp_manifest_url: string;
      mcp_tool_count: number;
      ucp_manifest_url: string;
    };
    gaps: {
      severity: 'warning' | 'info';
      entity_type: string;
      title: string;
      issue: string;
      admin_route: string;
    }[];
    total_gaps: number;
  };
  performance: {
    total_samples: number;
    metrics: Record<VitalName, VitalMetricSummary>;
    device_split: Record<string, number>;
    per_route: RouteVitalRow[];
  };
  funnels: {
    total_events: number;
    seo_discovery_funnel: {
      traffic_sources: { source: string; views: number; share_pct: number }[];
      stages: { key: string; label: string; count: number; conversion_from_top_pct: number }[];
      top_landing_pages: {
        path: string;
        page_views: number;
        organic_ai_views: number;
        cta_clicks: number;
        ctr_pct: number;
      }[];
    };
    cta_registration_funnel: {
      stages: { key: string; label: string; count: number; conversion_pct: number }[];
      top_ctas: {
        cta_id: string;
        cta_label: string;
        clicks: number;
        share_pct: number;
        sample_path: string;
      }[];
      db_totals: {
        registrations: number;
        paid_or_waived: number;
        attendees_total: number;
        attendees_checked_in: number;
        inquiries: number;
      };
    };
  };
}

const TAB_KEYS: readonly MonitoringTab[] = ['db', 'seo', 'vitals', 'funnels'] as const;

const VITAL_META: Record<
  VitalName,
  {
    label: string;
    fullName: string;
    unit: 'ms' | 'score';
    goodThreshold: string;
    poorThreshold: string;
  }
> = {
  LCP: {
    label: 'LCP',
    fullName: 'Largest Contentful Paint',
    unit: 'ms',
    goodThreshold: '≤ 2,500 ms',
    poorThreshold: '> 4,000 ms',
  },
  INP: {
    label: 'INP',
    fullName: 'Interaction to Next Paint',
    unit: 'ms',
    goodThreshold: '≤ 200 ms',
    poorThreshold: '> 500 ms',
  },
  CLS: {
    label: 'CLS',
    fullName: 'Cumulative Layout Shift',
    unit: 'score',
    goodThreshold: '≤ 0.10',
    poorThreshold: '> 0.25',
  },
  FCP: {
    label: 'FCP',
    fullName: 'First Contentful Paint',
    unit: 'ms',
    goodThreshold: '≤ 1,800 ms',
    poorThreshold: '> 3,000 ms',
  },
  TTFB: {
    label: 'TTFB',
    fullName: 'Time to First Byte',
    unit: 'ms',
    goodThreshold: '≤ 800 ms',
    poorThreshold: '> 1,800 ms',
  },
};

const SOURCE_LABELS: Record<string, { label: string; barClass: string }> = {
  organic_search: { label: 'Organic Search (Google / Bing / DDG)', barClass: 'bg-[#024526]' },
  ai_search: { label: 'AI Search (ChatGPT / Perplexity / Claude)', barClass: 'bg-[#0C6460]' },
  direct: { label: 'Direct Navigation', barClass: 'bg-slate-700' },
  social: { label: 'Social Channels (LinkedIn / X)', barClass: 'bg-sky-700' },
  referral: { label: 'Partner Referrals', barClass: 'bg-indigo-700' },
  campaign: { label: 'UTM Campaigns & Ads', barClass: 'bg-[#B45309]' },
};

function formatBytes(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatVitalValue(name: VitalName, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (name === 'CLS') return value.toFixed(3);
  if (value >= 1000 && (name === 'LCP' || name === 'FCP')) {
    return `${(value / 1000).toFixed(2)} s`;
  }
  return `${Math.round(value)} ms`;
}

function vitalStatusTone(status: VitalStatus): AdminTone {
  if (status === 'good') return 'emerald';
  if (status === 'needs-improvement') return 'amber';
  if (status === 'poor') return 'rose';
  return 'slate';
}

function vitalStatusLabel(status: VitalStatus): string {
  if (status === 'good') return 'Good';
  if (status === 'needs-improvement') return 'Needs Improvement';
  if (status === 'poor') return 'Poor';
  return 'Awaiting Samples';
}

function routeVitalCellClass(name: VitalName, val: number | null): string {
  if (val === null) return 'text-slate-400';
  const limits: Record<VitalName, [number, number]> = {
    LCP: [2500, 4000],
    INP: [200, 500],
    CLS: [0.1, 0.25],
    FCP: [1800, 3000],
    TTFB: [800, 1800],
  };
  const [good, poor] = limits[name];
  if (val <= good) return 'text-emerald-800 font-semibold';
  if (val <= poor) return 'text-[#92400E] font-semibold';
  return 'text-red-700 font-bold';
}

function shortenPgVersion(raw: string): string {
  const match = raw.match(/PostgreSQL\s+[\d.]+/i);
  return match ? match[0] : raw.slice(0, 28) || 'PostgreSQL';
}

function evaluateRouteVitalHealth(row: RouteVitalRow): 'good' | 'needs-improvement' | 'poor' {
  const checks: Array<[number | null, number, number]> = [
    [row.lcp_p75, 2500, 4000],
    [row.inp_p75, 200, 500],
    [row.cls_p75, 0.1, 0.25],
    [row.fcp_p75, 1800, 3000],
    [row.ttfb_p75, 800, 1800],
  ];
  let worst: 'good' | 'needs-improvement' | 'poor' = 'good';
  for (const [val, good, poor] of checks) {
    if (val === null || !Number.isFinite(val)) continue;
    if (val > poor) return 'poor';
    if (val > good) worst = 'needs-improvement';
  }
  return worst;
}

type TableSortField = 'table_name' | 'row_estimate' | 'total_bytes' | 'index_bytes' | 'dead_tuples';
type DbTableFilterOption = 'all' | 'non_empty' | 'has_dead_tuples' | 'high_dead_tuples';
type OrphanMimeFilterOption = 'all' | 'image' | 'document' | 'other';
type OrphanSortOption = 'size_desc' | 'size_asc' | 'created_desc' | 'path_asc';
type VitalsHealthFilter = 'all' | 'good' | 'needs-improvement' | 'poor';
type VitalsSortOption = 'samples_desc' | 'lcp_desc' | 'inp_desc' | 'cls_desc' | 'ttfb_desc' | 'path_asc';
type CtaSortOption = 'clicks_desc' | 'clicks_asc' | 'share_desc' | 'label_asc';
type LandingPageFilter = 'all' | 'organic_ai' | 'with_cta';
type LandingPageSortOption = 'views_desc' | 'organic_desc' | 'ctr_desc' | 'clicks_desc' | 'path_asc';

export function MonitoringFunnelsManager() {
  const { isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const fid = useId();
  const tabRefs = useRef<Partial<Record<MonitoringTab, HTMLButtonElement | null>>>({});

  const rawTab = searchParams.get('tab');
  const activeTab: MonitoringTab =
    rawTab === 'seo' || rawTab === 'vitals' || rawTab === 'funnels' ? rawTab : 'db';

  const [range, setRange] = useState<RangeKey>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MonitoringPayload | null>(null);

  // DB table sorting, filter & pagination
  const [dbSortField, setDbSortField] = useState<TableSortField>('total_bytes');
  const [dbSortDir, setDbSortDir] = useState<'asc' | 'desc'>('desc');
  const [dbTableSearch, setDbTableSearch] = useState('');
  const [dbFilter, setDbFilter] = useState<DbTableFilterOption>('all');
  const [dbPage, setDbPage] = useState(1);
  const [dbPageSize, setDbPageSize] = useState(10);

  // Storage Hygiene & Orphan Cleanup state + search/filter/pagination
  const [scanningOrphans, setScanningOrphans] = useState(false);
  const [orphanScanCompleted, setOrphanScanCompleted] = useState(false);
  const [orphanScanError, setOrphanScanError] = useState<string | null>(null);
  const [orphans, setOrphans] = useState<StorageOrphanItem[]>([]);
  const [orphanScannedAt, setOrphanScannedAt] = useState<string | null>(null);
  const [selectedOrphanPaths, setSelectedOrphanPaths] = useState<Set<string>>(() => new Set());
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);
  const [purgingOrphans, setPurgingOrphans] = useState(false);
  const [lastPurgeSummary, setLastPurgeSummary] = useState<{
    deletedCount: number;
    reclaimedBytes: number;
    timestamp: string;
  } | null>(null);
  const [brokenOrphanThumbs, setBrokenOrphanThumbs] = useState<Set<string>>(() => new Set());
  const [orphanSearch, setOrphanSearch] = useState('');
  const [orphanMimeFilter, setOrphanMimeFilter] = useState<OrphanMimeFilterOption>('all');
  const [orphanSort, setOrphanSort] = useState<OrphanSortOption>('size_desc');
  const [orphanPage, setOrphanPage] = useState(1);
  const [orphanPageSize, setOrphanPageSize] = useState(10);

  // SEO Checklist search, filter & pagination
  const [seoSearch, setSeoSearch] = useState('');
  const [seoSeverityFilter, setSeoSeverityFilter] = useState<'all' | 'warning' | 'info'>('all');
  const [seoEntityFilter, setSeoEntityFilter] = useState<string>('all');
  const [seoPage, setSeoPage] = useState(1);
  const [seoPageSize, setSeoPageSize] = useState(10);

  // Per-Route Core Web Vitals search, filter, sort & pagination
  const [vitalsSearch, setVitalsSearch] = useState('');
  const [vitalsHealthFilter, setVitalsHealthFilter] = useState<VitalsHealthFilter>('all');
  const [vitalsSort, setVitalsSort] = useState<VitalsSortOption>('samples_desc');
  const [vitalsPage, setVitalsPage] = useState(1);
  const [vitalsPageSize, setVitalsPageSize] = useState(10);

  // Top CTAs search, filter, sort & pagination
  const [ctaSearch, setCtaSearch] = useState('');
  const [ctaPathFilter, setCtaPathFilter] = useState<string>('all');
  const [ctaSort, setCtaSort] = useState<CtaSortOption>('clicks_desc');
  const [ctaPage, setCtaPage] = useState(1);
  const [ctaPageSize, setCtaPageSize] = useState(10);

  // Top Landing Pages search, filter, sort & pagination
  const [lpSearch, setLpSearch] = useState('');
  const [lpFilter, setLpFilter] = useState<LandingPageFilter>('all');
  const [lpSort, setLpSort] = useState<LandingPageSortOption>('views_desc');
  const [lpPage, setLpPage] = useState(1);
  const [lpPageSize, setLpPageSize] = useState(10);

  const loadMonitoring = useCallback(
    async (targetRange: RangeKey) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getAccessToken();
        const res = await fetch(`/api/monitoring?range=${encodeURIComponent(targetRange)}`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          throw new Error(
            res.status === 404
              ? 'Serverless endpoint /api/monitoring is unavailable in standalone Vite preview.'
              : `Unexpected non-JSON response (HTTP ${res.status}) from /api/monitoring.`
          );
        }
        const json = (await res.json()) as MonitoringPayload & { error?: string };
        if (!res.ok || json.ok === false) {
          throw new Error(json.error || `Failed to load monitoring data (HTTP ${res.status}).`);
        }
        setData(json);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load observability data.';
        setError(msg);
        notify('error', msg);
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadMonitoring(range);
  }, [loadMonitoring, range]);

  const scanStorageOrphans = useCallback(
    async (silent = false) => {
      setScanningOrphans(true);
      setOrphanScanError(null);
      try {
        const token = await getAccessToken();
        const res = await fetch('/api/monitoring?action=storage_orphans', {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          throw new Error(
            res.status === 404
              ? 'Serverless endpoint /api/monitoring is unavailable in standalone Vite preview.'
              : `Unexpected non-JSON response (HTTP ${res.status}) from /api/monitoring.`
          );
        }
        const json = (await res.json()) as Record<string, unknown> & {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || json.ok === false) {
          throw new Error(
            json.error || `Storage orphan scan failed (HTTP ${res.status}).`
          );
        }
        const normalized = normalizeStorageOrphans(json);
        setOrphans(normalized);
        setSelectedOrphanPaths(new Set());
        setBrokenOrphanThumbs(new Set());
        setOrphanPage(1);
        setOrphanScanCompleted(true);
        setOrphanScannedAt(new Date().toISOString());

        if (!silent) {
          const totalBytes = normalized.reduce((acc, item) => acc + item.size_bytes, 0);
          notify(
            'success',
            normalized.length === 0
              ? 'Storage scan complete: zero orphaned objects found in tsl-media.'
              : `Storage scan complete: found ${formatNumber(normalized.length)} orphaned file(s) (${formatBytes(totalBytes)} reclaimable).`
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to scan tsl-media for orphaned files.';
        setOrphanScanError(msg);
        if (!silent) {
          notify('error', msg);
        }
      } finally {
        setScanningOrphans(false);
      }
    },
    [notify]
  );

  const filteredOrphans = useMemo(() => {
    const q = orphanSearch.trim().toLowerCase();
    const matched = orphans.filter((item) => {
      const mime = item.mime_type.toLowerCase();
      if (orphanMimeFilter === 'image' && !mime.startsWith('image/')) return false;
      if (
        orphanMimeFilter === 'document' &&
        !(mime.includes('pdf') || mime.startsWith('text/') || mime.includes('document') || mime.includes('sheet'))
      ) {
        return false;
      }
      if (
        orphanMimeFilter === 'other' &&
        (mime.startsWith('image/') ||
          mime.includes('pdf') ||
          mime.startsWith('text/') ||
          mime.includes('document') ||
          mime.includes('sheet'))
      ) {
        return false;
      }
      if (!q) return true;
      return `${item.path} ${item.mime_type}`.toLowerCase().includes(q);
    });

    return [...matched].sort((a, b) => {
      switch (orphanSort) {
        case 'size_asc':
          return a.size_bytes - b.size_bytes;
        case 'created_desc':
          return (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0);
        case 'path_asc':
          return a.path.localeCompare(b.path);
        case 'size_desc':
        default:
          return b.size_bytes - a.size_bytes;
      }
    });
  }, [orphans, orphanSearch, orphanMimeFilter, orphanSort]);

  const orphanSlice = useMemo(
    () => paginateItems(filteredOrphans, orphanPage, orphanPageSize),
    [filteredOrphans, orphanPage, orphanPageSize]
  );

  const orphanMetrics = useMemo(() => {
    const totalBytes = orphans.reduce((acc, item) => acc + item.size_bytes, 0);
    const selectedItems = orphans.filter((item) => selectedOrphanPaths.has(item.path));
    const selectedBytes = selectedItems.reduce((acc, item) => acc + item.size_bytes, 0);
    const allFilteredSelected =
      filteredOrphans.length > 0 && filteredOrphans.every((o) => selectedOrphanPaths.has(o.path));
    return {
      totalCount: orphans.length,
      totalBytes,
      selectedItems,
      selectedCount: selectedItems.length,
      selectedBytes,
      allSelected: allFilteredSelected,
    };
  }, [orphans, filteredOrphans, selectedOrphanPaths]);

  const toggleOrphanSelect = (path: string) => {
    setSelectedOrphanPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleSelectAllOrphans = () => {
    setSelectedOrphanPaths((prev) => {
      const next = new Set(prev);
      if (orphanMetrics.allSelected) {
        for (const o of filteredOrphans) next.delete(o.path);
      } else {
        for (const o of filteredOrphans) next.add(o.path);
      }
      return next;
    });
  };

  const handlePurgeSelectedOrphans = async () => {
    if (!isSuperAdmin || orphanMetrics.selectedCount === 0) return;
    const pathsToDelete = orphanMetrics.selectedItems.map((o) => o.path);
    const fallbackBytes = orphanMetrics.selectedBytes;
    setPurgingOrphans(true);
    try {
      const res = await callAdminApi<Record<string, unknown>>('/api/monitoring', {
        action: 'purge_orphans',
        paths: pathsToDelete,
      });
      if (!res.ok || !res.data) {
        notify('error', res.error || 'Failed to purge selected orphaned files.');
        return;
      }

      const rawDeleted = res.data.deleted_count ?? res.data.purged_count;
      const deletedCount =
        typeof rawDeleted === 'number' && Number.isFinite(rawDeleted)
          ? rawDeleted
          : Array.isArray(res.data.deleted)
            ? res.data.deleted.length
            : Array.isArray(res.data.purged)
              ? res.data.purged.length
              : pathsToDelete.length;

      const rawReclaimed = res.data.reclaimed_bytes ?? res.data.freed_bytes;
      const reclaimedBytes =
        typeof rawReclaimed === 'number' && Number.isFinite(rawReclaimed)
          ? rawReclaimed
          : fallbackBytes;

      setLastPurgeSummary({
        deletedCount,
        reclaimedBytes,
        timestamp: new Date().toISOString(),
      });
      setPurgeConfirmOpen(false);
      setSelectedOrphanPaths(new Set());

      notify(
        'success',
        `Purged ${formatNumber(deletedCount)} orphaned file(s) and reclaimed ${formatBytes(reclaimedBytes)} from tsl-media.`
      );
      await scanStorageOrphans(true);
      void loadMonitoring(range);
    } finally {
      setPurgingOrphans(false);
    }
  };

  const setTab = (next: MonitoringTab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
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

  const sortedDbTables = useMemo(() => {
    const raw = data?.db_storage.tables ?? [];
    const q = dbTableSearch.trim().toLowerCase();
    const filtered = raw.filter((t) => {
      if (dbFilter === 'non_empty' && Number(t.row_estimate ?? 0) <= 0) return false;
      if (dbFilter === 'has_dead_tuples' && Number(t.dead_tuples ?? 0) <= 0) return false;
      if (dbFilter === 'high_dead_tuples' && Number(t.dead_tuples ?? 0) <= 500) return false;
      if (q && !t.table_name.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (dbSortField === 'table_name') {
        cmp = a.table_name.localeCompare(b.table_name);
      } else {
        cmp = Number(a[dbSortField] ?? 0) - Number(b[dbSortField] ?? 0);
      }
      return dbSortDir === 'asc' ? cmp : -cmp;
    });
  }, [data?.db_storage.tables, dbTableSearch, dbFilter, dbSortField, dbSortDir]);

  const dbTableSlice = useMemo(
    () => paginateItems(sortedDbTables, dbPage, dbPageSize),
    [sortedDbTables, dbPage, dbPageSize]
  );

  const toggleDbSort = (field: TableSortField) => {
    if (dbSortField === field) {
      setDbSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setDbSortField(field);
      setDbSortDir(field === 'table_name' ? 'asc' : 'desc');
    }
    setDbPage(1);
  };

  const seoEntityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const g of data?.seo.gaps ?? []) {
      set.add(g.entity_type);
    }
    return Array.from(set).sort();
  }, [data?.seo.gaps]);

  const filteredSeoGaps = useMemo(() => {
    const raw = data?.seo.gaps ?? [];
    const q = seoSearch.trim().toLowerCase();
    return raw.filter((gap) => {
      if (seoSeverityFilter !== 'all' && gap.severity !== seoSeverityFilter) return false;
      if (seoEntityFilter !== 'all' && gap.entity_type !== seoEntityFilter) return false;
      if (!q) return true;
      return `${gap.entity_type} ${gap.title} ${gap.issue} ${gap.admin_route}`.toLowerCase().includes(q);
    });
  }, [data?.seo.gaps, seoSearch, seoSeverityFilter, seoEntityFilter]);

  const seoSlice = useMemo(
    () => paginateItems(filteredSeoGaps, seoPage, seoPageSize),
    [filteredSeoGaps, seoPage, seoPageSize]
  );

  const filteredRouteVitals = useMemo(() => {
    const raw = data?.performance.per_route ?? [];
    const q = vitalsSearch.trim().toLowerCase();
    const matched = raw.filter((row) => {
      if (vitalsHealthFilter !== 'all' && evaluateRouteVitalHealth(row) !== vitalsHealthFilter) {
        return false;
      }
      if (!q) return true;
      return row.path.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => {
      switch (vitalsSort) {
        case 'lcp_desc':
          return (b.lcp_p75 ?? -1) - (a.lcp_p75 ?? -1);
        case 'inp_desc':
          return (b.inp_p75 ?? -1) - (a.inp_p75 ?? -1);
        case 'cls_desc':
          return (b.cls_p75 ?? -1) - (a.cls_p75 ?? -1);
        case 'ttfb_desc':
          return (b.ttfb_p75 ?? -1) - (a.ttfb_p75 ?? -1);
        case 'path_asc':
          return a.path.localeCompare(b.path);
        case 'samples_desc':
        default:
          return b.samples - a.samples;
      }
    });
  }, [data?.performance.per_route, vitalsSearch, vitalsHealthFilter, vitalsSort]);

  const vitalsSlice = useMemo(
    () => paginateItems(filteredRouteVitals, vitalsPage, vitalsPageSize),
    [filteredRouteVitals, vitalsPage, vitalsPageSize]
  );

  const ctaPaths = useMemo(() => {
    const set = new Set<string>();
    for (const c of data?.funnels.cta_registration_funnel.top_ctas ?? []) {
      if (c.sample_path) set.add(c.sample_path);
    }
    return Array.from(set).sort();
  }, [data?.funnels.cta_registration_funnel.top_ctas]);

  const filteredTopCtas = useMemo(() => {
    const raw = data?.funnels.cta_registration_funnel.top_ctas ?? [];
    const q = ctaSearch.trim().toLowerCase();
    const matched = raw.filter((cta) => {
      if (ctaPathFilter !== 'all' && cta.sample_path !== ctaPathFilter) return false;
      if (!q) return true;
      return `${cta.cta_label} ${cta.cta_id} ${cta.sample_path}`.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => {
      switch (ctaSort) {
        case 'clicks_asc':
          return a.clicks - b.clicks;
        case 'share_desc':
          return b.share_pct - a.share_pct;
        case 'label_asc':
          return a.cta_label.localeCompare(b.cta_label);
        case 'clicks_desc':
        default:
          return b.clicks - a.clicks;
      }
    });
  }, [data?.funnels.cta_registration_funnel.top_ctas, ctaSearch, ctaPathFilter, ctaSort]);

  const ctaSlice = useMemo(
    () => paginateItems(filteredTopCtas, ctaPage, ctaPageSize),
    [filteredTopCtas, ctaPage, ctaPageSize]
  );

  const filteredLandingPages = useMemo(() => {
    const raw = data?.funnels.seo_discovery_funnel.top_landing_pages ?? [];
    const q = lpSearch.trim().toLowerCase();
    const matched = raw.filter((lp) => {
      if (lpFilter === 'organic_ai' && lp.organic_ai_views <= 0) return false;
      if (lpFilter === 'with_cta' && lp.cta_clicks <= 0) return false;
      if (!q) return true;
      return lp.path.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => {
      switch (lpSort) {
        case 'organic_desc':
          return b.organic_ai_views - a.organic_ai_views;
        case 'ctr_desc':
          return b.ctr_pct - a.ctr_pct;
        case 'clicks_desc':
          return b.cta_clicks - a.cta_clicks;
        case 'path_asc':
          return a.path.localeCompare(b.path);
        case 'views_desc':
        default:
          return b.page_views - a.page_views;
      }
    });
  }, [data?.funnels.seo_discovery_funnel.top_landing_pages, lpSearch, lpFilter, lpSort]);

  const lpSlice = useMemo(
    () => paginateItems(filteredLandingPages, lpPage, lpPageSize),
    [filteredLandingPages, lpPage, lpPageSize]
  );

  const totalDeviceSamples = useMemo(() => {
    const split = data?.performance.device_split ?? {};
    return Object.values(split).reduce((acc, n) => acc + Number(n || 0), 0);
  }, [data?.performance.device_split]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'SEO, Vitals & Monitoring' },
        ]}
        eyebrow="Platform Observability & Growth Intelligence"
        title="Observability, SEO, Web Vitals & Conversion Funnels"
        description="Live PostgreSQL & Supabase Storage health, SEO and AI discovery readiness, field Core Web Vitals telemetry, and first-party SEO-to-Attendance conversion funnels."
        badge={
          data?.generated_at ? (
            <AdminStatusPill
              label={`Synced ${formatDate(data.generated_at, true)}`}
              tone="teal"
              dot
            />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Telemetry time range"
              className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
            >
              {(['7d', '30d', '90d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => {
                    setRange(r);
                    setVitalsPage(1);
                    setCtaPage(1);
                    setLpPage(1);
                  }}
                  className={`min-h-[44px] px-3 text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    range === r
                      ? 'bg-[#0C6460] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Last {r.replace('d', ' Days')}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadMonitoring(range)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <p className="font-semibold">Monitoring feed error</p>
            <p className="text-xs mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Accessible Tablist */}
      <div
        role="tablist"
        aria-label="Observability & Analytics Sections"
        className="tsl-tablist gap-1 border-b border-slate-200"
      >
        {[
          { key: 'db' as const, label: 'Supabase DB & Storage', icon: Database },
          { key: 'seo' as const, label: 'SEO & AI Discovery', icon: Globe },
          { key: 'vitals' as const, label: 'Performance & Core Web Vitals', icon: Gauge },
          { key: 'funnels' as const, label: 'CTA & SEO Funnels', icon: TrendingUp },
        ].map((tab, idx) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              id={`${fid}-tab-${tab.key}`}
              type="button"
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              onClick={() => setTab(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                isSelected
                  ? 'text-[#0C6460] bg-[#EFFDFC]/70'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUPABASE DB & STORAGE */}
      {activeTab === 'db' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-db`} className="space-y-6">
          <AdminKpiGrid columns={4} ariaLabel="Supabase database and storage metrics">
            <AdminKpiCard
              label="Database Size"
              value={data?.db_storage.database_size_pretty ?? '—'}
              hint={
                data
                  ? `${data.db_storage.db_quota_percent}% of ${formatBytes(data.db_storage.db_quota_reference_bytes)} ref`
                  : undefined
              }
              icon={<Database className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="teal"
              loading={loading}
            />
            <AdminKpiCard
              label="Active Connections"
              value={
                data
                  ? `${formatNumber(data.db_storage.active_connections)} / ${formatNumber(data.db_storage.max_connections)}`
                  : '—'
              }
              hint={data ? shortenPgVersion(data.db_storage.postgres_version) : undefined}
              icon={<Server className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="sky"
              loading={loading}
            />
            <AdminKpiCard
              label="RLS Security Coverage"
              value={data ? `${data.db_storage.rls_coverage_pct}%` : '—'}
              hint={
                data
                  ? `${data.db_storage.rls_enabled_tables} / ${data.db_storage.total_public_tables} public tables`
                  : undefined
              }
              icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone={data && data.db_storage.rls_coverage_pct >= 100 ? 'emerald' : 'amber'}
              loading={loading}
            />
            <AdminKpiCard
              label="tsl-media Storage"
              value={data ? formatBytes(data.db_storage.storage.total_bytes) : '—'}
              hint={
                data
                  ? `${formatNumber(data.db_storage.storage.object_count)} files (${data.db_storage.storage.quota_percent}% of 1 GB ref)`
                  : undefined
              }
              icon={<HardDrive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="forest"
              loading={loading}
            />
          </AdminKpiGrid>

          {/* Storage Quota & MIME Breakdown */}
          {data && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <AdminSectionCard
                className="lg:col-span-6"
                title="Storage Quota & MIME Distribution (tsl-media)"
                description="Live Supabase Storage consumption across WebP imagery, logos, and documents."
                icon={<HardDrive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              >
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {formatBytes(data.db_storage.storage.total_bytes)} used (
                        {formatNumber(data.db_storage.storage.object_count)} objects)
                      </span>
                      <span className="font-mono text-slate-600">
                        {data.db_storage.storage.quota_percent}% of{' '}
                        {formatBytes(data.db_storage.storage.quota_reference_bytes)}
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200">
                      <div
                        className="h-full rounded-full bg-[#0C6460]"
                        style={{
                          width: `${Math.min(100, Math.max(2, data.db_storage.storage.quota_percent))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      MIME Type Breakdown
                    </p>
                    {data.db_storage.storage.mime_breakdown.length === 0 ? (
                      <p className="text-xs text-slate-500">No objects uploaded in tsl-media yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {data.db_storage.storage.mime_breakdown.map((m) => {
                          const share =
                            data.db_storage.storage.total_bytes > 0
                              ? Math.round((m.bytes / data.db_storage.storage.total_bytes) * 100)
                              : 0;
                          return (
                            <div key={m.mimetype} className="space-y-1 text-xs tabular-nums">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-slate-800 truncate">{m.mimetype}</span>
                                <span className="text-slate-600 shrink-0">
                                  {formatNumber(m.count)} files · <strong>{formatBytes(m.bytes)}</strong> ({share}%)
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#024526]"
                                  style={{ width: `${Math.max(2, share)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </AdminSectionCard>

              <AdminSectionCard
                className="lg:col-span-6"
                title="Largest Objects in tsl-media"
                description="Top 10 storage files ranked by byte size for ongoing asset optimization."
                padding="none"
              >
                {data.db_storage.storage.largest_files.length === 0 ? (
                  <AdminEmptyState
                    icon={<HardDrive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                    title="No storage objects found"
                    description="Uploaded WebP images and logos will appear here automatically."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          <th scope="col" className="px-4 py-2.5">Object Path</th>
                          <th scope="col" className="px-3 py-2.5">MIME</th>
                          <th scope="col" className="px-4 py-2.5 text-right">Size</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                        {data.db_storage.storage.largest_files.map((f) => (
                          <tr key={f.name} className="hover:bg-slate-50/80">
                            <th scope="row" className="px-4 py-2.5 font-mono text-[11px] font-medium text-slate-900 max-w-[240px] truncate" title={f.name}>
                              {f.name}
                            </th>
                            <td className="px-3 py-2.5 text-slate-600 font-mono text-[11px]">
                              {f.mimetype}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {formatBytes(f.size_bytes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminSectionCard>
            </div>
          )}

          {/* Sortable Per-Table Storage, Rows & Dead Tuples */}
          <AdminSectionCard
            title={`PostgreSQL Public Tables (${formatNumber(sortedDbTables.length)})`}
            description="Sortable relation storage footprint, row estimates, index footprint, dead tuples, and autovacuum telemetry."
            padding="none"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <label htmlFor={`${fid}-db-search`} className="sr-only">
                    Filter PostgreSQL tables
                  </label>
                  <input
                    id={`${fid}-db-search`}
                    type="search"
                    value={dbTableSearch}
                    onChange={(e) => {
                      setDbTableSearch(e.target.value);
                      setDbPage(1);
                    }}
                    placeholder="Filter table name…"
                    className="min-h-[44px] pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
                <label htmlFor={`${fid}-db-filter`} className="sr-only">
                  Filter tables by health
                </label>
                <select
                  id={`${fid}-db-filter`}
                  value={dbFilter}
                  onChange={(e) => {
                    setDbFilter(e.target.value as DbTableFilterOption);
                    setDbPage(1);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All Tables</option>
                  <option value="non_empty">Populated Tables (&gt; 0 Rows)</option>
                  <option value="has_dead_tuples">Has Dead Tuples (&gt; 0)</option>
                  <option value="high_dead_tuples">Needs Vacuum (&gt; 500 Dead)</option>
                </select>
                {(dbTableSearch || dbFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setDbTableSearch('');
                      setDbFilter('all');
                      setDbPage(1);
                    }}
                    className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Reset
                  </button>
                )}
              </div>
            }
          >
            {sortedDbTables.length === 0 && !loading ? (
              <AdminEmptyState
                icon={<Database className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                title="No database tables match the current filter"
                description="Clear the table search or filter dropdown to view the full public schema inventory."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      {(
                        [
                          { key: 'table_name', label: 'Table Name', align: 'left' },
                          { key: 'row_estimate', label: 'Est. Rows', align: 'right' },
                          { key: 'total_bytes', label: 'Total Size', align: 'right' },
                          { key: 'index_bytes', label: 'Index Size', align: 'right' },
                          { key: 'dead_tuples', label: 'Dead Tuples', align: 'right' },
                        ] as const
                      ).map((col) => {
                        const active = dbSortField === col.key;
                        return (
                          <th
                            key={col.key}
                            scope="col"
                            aria-sort={
                              active ? (dbSortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                            }
                            className={`px-4 py-1.5 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleDbSort(col.key)}
                              className={`inline-flex items-center gap-1 min-h-[44px] font-semibold uppercase hover:text-[#0C6460] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                                col.align === 'right' ? 'flex-row-reverse' : ''
                              }`}
                            >
                              <span>{col.label}</span>
                              {active ? (
                                dbSortDir === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                              )}
                            </button>
                          </th>
                        );
                      })}
                      <th scope="col" className="px-4 py-3 text-right">
                        Last Autovacuum
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                    {dbTableSlice.items.map((t) => (
                      <tr key={t.table_name} className="hover:bg-slate-50/80">
                        <th scope="row" className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {t.table_name}
                        </th>
                        <td className="px-4 py-2.5 text-right text-slate-800">
                          {formatNumber(t.row_estimate)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                          {formatBytes(t.total_bytes)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600">
                          {formatBytes(t.index_bytes)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={
                              t.dead_tuples > 500
                                ? 'font-bold text-[#B45309]'
                                : 'text-slate-600'
                            }
                          >
                            {formatNumber(t.dead_tuples)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600 whitespace-nowrap">
                          {t.last_autovacuum ? formatDate(t.last_autovacuum, true) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <AdminPaginationBar
              totalItems={sortedDbTables.length}
              page={dbTableSlice.page}
              pageSize={dbTableSlice.pageSize}
              onPageChange={setDbPage}
              onPageSizeChange={setDbPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="tables"
              ariaLabel="Database table inventory pagination"
              className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
            />
          </AdminSectionCard>

          {/* Storage Hygiene & Orphan Cleanup */}
          <AdminSectionCard
            title="Storage Hygiene & Orphan Cleanup (tsl-media)"
            description="Cross-reference Supabase Storage objects against all 15 media-bearing database tables to detect unreferenced files and safely reclaim storage."
            icon={<FileSearch className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={scanningOrphans || purgingOrphans}
                  onClick={() => void scanStorageOrphans(false)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  {scanningOrphans ? (
                    <Loader2
                      className="w-4 h-4 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <FileSearch className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {scanningOrphans ? 'Scanning Storage…' : 'Scan for Orphaned Files'}
                </button>

                {isSuperAdmin && orphanScanCompleted && orphanMetrics.totalCount > 0 && (
                  <button
                    type="button"
                    disabled={orphanMetrics.selectedCount === 0 || purgingOrphans || scanningOrphans}
                    onClick={() => setPurgeConfirmOpen(true)}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Purge Selected Orphans
                    {orphanMetrics.selectedCount > 0
                      ? ` (${formatNumber(orphanMetrics.selectedCount)} · ${formatBytes(orphanMetrics.selectedBytes)})`
                      : ''}
                  </button>
                )}
              </div>
            }
          >
            <div className="space-y-4">
              {!isSuperAdmin && (
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 flex items-start gap-2.5">
                  <ShieldAlert
                    className="w-4 h-4 text-slate-600 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">Read-only scan mode:</strong>{' '}
                    You can review unreferenced storage objects, but permanently purging files from{' '}
                    <code className="font-mono">tsl-media</code> requires Super Administrator clearance.
                  </span>
                </div>
              )}

              {lastPurgeSummary && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                >
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Purged {formatNumber(lastPurgeSummary.deletedCount)} orphaned object(s) and
                    reclaimed {formatBytes(lastPurgeSummary.reclaimedBytes)}.
                  </span>
                  <span className="text-[11px] font-mono text-emerald-900">
                    {formatDate(lastPurgeSummary.timestamp, true)}
                  </span>
                </div>
              )}

              {orphanScanError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-900 flex items-start gap-2"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">Orphan scan error</p>
                    <p className="mt-0.5">{orphanScanError}</p>
                  </div>
                </div>
              )}

              {!orphanScanCompleted ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-900">
                    Run a live orphan scan on tsl-media
                  </p>
                  <p className="text-xs text-slate-600 max-w-2xl mx-auto leading-relaxed">
                    Click <strong className="text-slate-800">Scan for Orphaned Files</strong> above
                    to compare every object in <code className="font-mono">tsl-media</code> against
                    CMS sections, Services, Academy programmes, Events, News, Gallery, Partners,
                    Team profiles, Certificates, Payment Challenges, and Site Settings.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Scan Summary Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Orphaned Objects
                      </p>
                      <p className="text-xl font-bold text-slate-900 mt-0.5">
                        {formatNumber(orphanMetrics.totalCount)}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Reclaimable Storage
                      </p>
                      <p className="text-xl font-bold text-[#024526] mt-0.5">
                        {formatBytes(orphanMetrics.totalBytes)}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Last Scanned
                      </p>
                      <p className="text-sm font-semibold text-slate-800 mt-1.5">
                        {orphanScannedAt ? formatDate(orphanScannedAt, true) : '—'}
                      </p>
                    </div>
                  </div>

                  {orphanMetrics.totalCount === 0 ? (
                    <AdminEmptyState
                      icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="Storage bucket is clean"
                      description="Every object in tsl-media is currently referenced by an active database record. Zero orphaned files detected."
                    />
                  ) : (
                    <div className="space-y-3">
                      {/* Orphan Search, Filter & Sort Toolbar */}
                      <div className="flex flex-wrap items-end gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                        <div className="flex-1 min-w-[200px]">
                          <label htmlFor={`${fid}-orphan-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Search Orphaned Files
                          </label>
                          <div className="relative">
                            <Search
                              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <input
                              id={`${fid}-orphan-search`}
                              type="search"
                              value={orphanSearch}
                              onChange={(e) => {
                                setOrphanSearch(e.target.value);
                                setOrphanPage(1);
                              }}
                              placeholder="File path or MIME type…"
                              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-orphan-mime`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            File Type
                          </label>
                          <select
                            id={`${fid}-orphan-mime`}
                            value={orphanMimeFilter}
                            onChange={(e) => {
                              setOrphanMimeFilter(e.target.value as OrphanMimeFilterOption);
                              setOrphanPage(1);
                            }}
                            className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="all">All File Types</option>
                            <option value="image">Images Only</option>
                            <option value="document">Documents (PDF / Text)</option>
                            <option value="other">Other Objects</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-orphan-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Sort By
                          </label>
                          <select
                            id={`${fid}-orphan-sort`}
                            value={orphanSort}
                            onChange={(e) => {
                              setOrphanSort(e.target.value as OrphanSortOption);
                              setOrphanPage(1);
                            }}
                            className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="size_desc">Largest First</option>
                            <option value="size_asc">Smallest First</option>
                            <option value="created_desc">Newest Uploaded</option>
                            <option value="path_asc">Path (A–Z)</option>
                          </select>
                        </div>

                        {(orphanSearch || orphanMimeFilter !== 'all' || orphanSort !== 'size_desc') && (
                          <button
                            type="button"
                            onClick={() => {
                              setOrphanSearch('');
                              setOrphanMimeFilter('all');
                              setOrphanSort('size_desc');
                              setOrphanPage(1);
                            }}
                            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {filteredOrphans.length === 0 ? (
                        <AdminEmptyState
                          icon={<FileSearch className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                          title="No orphaned files match your filter"
                          description="Clear the file path search or MIME filter to view all scanned orphan objects."
                        />
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                                {isSuperAdmin && (
                                  <th scope="col" className="px-3 py-2.5 w-12">
                                    <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={orphanMetrics.allSelected}
                                        onChange={toggleSelectAllOrphans}
                                        aria-label="Select all matching orphaned storage files"
                                        className="w-4 h-4 accent-[#0C6460] rounded"
                                      />
                                    </label>
                                  </th>
                                )}
                                <th scope="col" className="px-3 py-2.5">Preview</th>
                                <th scope="col" className="px-3 py-2.5">File Path (tsl-media)</th>
                                <th scope="col" className="px-3 py-2.5">MIME Type</th>
                                <th scope="col" className="px-3 py-2.5 text-right">Size</th>
                                <th scope="col" className="px-4 py-2.5 text-right">Created</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                              {orphanSlice.items.map((item) => {
                                const checked = selectedOrphanPaths.has(item.path);
                                const isImage =
                                  item.mime_type.toLowerCase().startsWith('image/') &&
                                  Boolean(item.public_url) &&
                                  !brokenOrphanThumbs.has(item.path);
                                return (
                                  <tr
                                    key={item.path}
                                    className={
                                      checked ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/80'
                                    }
                                  >
                                    {isSuperAdmin && (
                                      <td className="px-3 py-2">
                                        <label className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleOrphanSelect(item.path)}
                                            aria-label={`Select orphaned file ${item.path}`}
                                            className="w-4 h-4 accent-[#0C6460] rounded"
                                          />
                                        </label>
                                      </td>
                                    )}
                                    <td className="px-3 py-2">
                                      {isImage && item.public_url ? (
                                        <a
                                          href={item.public_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          aria-label={`Preview ${item.path} in new tab`}
                                          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden hover:border-[#0C6460] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                        >
                                          <img
                                            src={item.public_url}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            onError={() =>
                                              setBrokenOrphanThumbs((prev) => {
                                                const next = new Set(prev);
                                                next.add(item.path);
                                                return next;
                                              })
                                            }
                                            className="w-full h-full object-cover"
                                          />
                                        </a>
                                      ) : item.public_url ? (
                                        <a
                                          href={item.public_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          aria-label={`Open ${item.path} in new tab`}
                                          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 text-[#0C6460] hover:bg-[#EFFDFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                        >
                                          {item.mime_type.toLowerCase().includes('image') ? (
                                            <ImageIcon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                          ) : (
                                            <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                          )}
                                        </a>
                                      ) : (
                                        <span className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
                                          <FileText className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                        </span>
                                      )}
                                    </td>
                                    <th
                                      scope="row"
                                      className="px-3 py-2 font-mono text-[11px] font-medium text-slate-900 max-w-[300px]"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="truncate" title={item.path}>
                                          {item.path}
                                        </span>
                                        {item.public_url && (
                                          <a
                                            href={item.public_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            aria-label={`Open ${item.path}`}
                                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 text-[#0C6460] hover:text-[#024526] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded"
                                          >
                                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                          </a>
                                        )}
                                      </div>
                                    </th>
                                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                                      {item.mime_type}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                                      {formatBytes(item.size_bytes)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-600 whitespace-nowrap">
                                      {item.created_at ? formatDate(item.created_at, true) : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <AdminPaginationBar
                        totalItems={filteredOrphans.length}
                        page={orphanSlice.page}
                        pageSize={orphanSlice.pageSize}
                        onPageChange={setOrphanPage}
                        onPageSizeChange={setOrphanPageSize}
                        pageSizeOptions={[10, 25, 50, 100]}
                        itemLabel="orphaned objects"
                        ariaLabel="Storage orphan objects pagination"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 2: SEO & AI DISCOVERY METRICS */}
      {activeTab === 'seo' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-seo`} className="space-y-6">
          <AdminKpiGrid columns={4} ariaLabel="SEO and AI discovery completeness gauges">
            <AdminKpiCard
              label="Meta Title Coverage"
              value={data ? `${data.seo.meta_title_coverage_pct}%` : '—'}
              hint="Published entities with valid titles"
              icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone={data && data.seo.meta_title_coverage_pct >= 95 ? 'emerald' : 'amber'}
              loading={loading}
            />
            <AdminKpiCard
              label="Meta Description Coverage"
              value={data ? `${data.seo.meta_description_coverage_pct}%` : '—'}
              hint="Summaries ≥ 25 characters"
              icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone={data && data.seo.meta_description_coverage_pct >= 90 ? 'emerald' : 'amber'}
              loading={loading}
            />
            <AdminKpiCard
              label="WebP OpenGraph Coverage"
              value={data ? `${data.seo.webp_og_coverage_pct}%` : '—'}
              hint={
                data?.seo.default_og_image_ok
                  ? 'Default site OG WebP configured'
                  : 'Check site default OG image'
              }
              icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone={data && data.seo.webp_og_coverage_pct >= 90 ? 'teal' : 'amber'}
              loading={loading}
            />
            <AdminKpiCard
              label="Dynamic Sitemap URLs"
              value={data ? formatNumber(data.seo.sitemap_url_count) : '—'}
              hint="Live /sitemap.xml indexable routes"
              icon={<Bot className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="forest"
              loading={loading}
            />
          </AdminKpiGrid>

          {data && (
            <>
              {/* AI Discovery & Machine-Readable Endpoints Health Grid */}
              <AdminSectionCard
                title="AI Search & Agentic Discovery Endpoints"
                description="Live status of /robots.txt AI crawlers, /sitemap.xml, /llms.txt, UCP manifest, and the 9-tool Model Context Protocol server."
                icon={<Bot className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">/robots.txt</span>
                      <AdminStatusPill
                        label={
                          data.seo.ai_discovery.robots_ai_bots_policy === 'allowed'
                            ? 'AI Bots Allowed'
                            : 'AI Bots Blocked'
                        }
                        tone={
                          data.seo.ai_discovery.robots_ai_bots_policy === 'allowed'
                            ? 'emerald'
                            : 'amber'
                        }
                        dot
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      Controls GPTBot, ClaudeBot, PerplexityBot, and Google-Extended crawling.
                    </p>
                    <a
                      href={data.seo.ai_discovery.robots_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                    >
                      Open /robots.txt
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">/sitemap.xml</span>
                      <AdminStatusPill
                        label={`${formatNumber(data.seo.sitemap_url_count)} URLs`}
                        tone="teal"
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      Dynamically compiled from published Services, Academy, Events, News, Gallery &amp; Careers.
                    </p>
                    <a
                      href={data.seo.ai_discovery.sitemap_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                    >
                      Open /sitemap.xml
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">/llms.txt</span>
                      <AdminStatusPill label="Live AI Feed" tone="emerald" dot />
                    </div>
                    <p className="text-xs text-slate-600">
                      Structured institutional briefing for ChatGPT, Perplexity, Claude, and Gemini citations.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <a
                        href={data.seo.ai_discovery.llms_summary_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                      >
                        /llms.txt
                        <ExternalLink className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                      <a
                        href={data.seo.ai_discovery.llms_full_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                      >
                        /llms-full.txt
                        <ExternalLink className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">/api/mcp</span>
                      <AdminStatusPill
                        label={`${data.seo.ai_discovery.mcp_tool_count} MCP Tools`}
                        tone="forest"
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      JSON-RPC 2.0 MCP server + UCP discovery manifest for external AI assistants.
                    </p>
                    <a
                      href={data.seo.ai_discovery.mcp_manifest_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                    >
                      /.well-known/mcp.json
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </div>
                </div>

                {/* Published Indexable Inventory */}
                <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-center tabular-nums">
                  {Object.entries(data.seo.published_counts).map(([key, count]) => (
                    <div key={key} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-lg font-bold text-slate-900">{formatNumber(count)}</p>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 truncate">
                        {key.replace(/_/g, ' ')}
                      </p>
                    </div>
                  ))}
                </div>
              </AdminSectionCard>

              {/* Actionable SEO Route Audit & Checklist */}
              <AdminSectionCard
                title={`Actionable SEO Route Audit & Checklist (${formatNumber(filteredSeoGaps.length)} of ${formatNumber(data.seo.total_gaps)} Item${data.seo.total_gaps === 1 ? '' : 's'})`}
                description="Automatically detected missing meta summaries, short excerpts, or unoptimized OpenGraph images across published content."
                padding="none"
              >
                {data.seo.gaps.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" strokeWidth={1.75} aria-hidden="true" />
                    <p className="text-sm font-bold text-slate-900">100% SEO &amp; OpenGraph Checklist Cleared</p>
                    <p className="text-xs text-slate-600">
                      Every published service, Academy programme, event, article, album, and career listing meets title, description, and WebP OG standards.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Search & Filters Toolbar */}
                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
                      <div className="flex-1 min-w-[200px]">
                        <label htmlFor={`${fid}-seo-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Search Audit Items
                        </label>
                        <div className="relative">
                          <Search
                            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <input
                            id={`${fid}-seo-search`}
                            type="search"
                            value={seoSearch}
                            onChange={(e) => {
                              setSeoSearch(e.target.value);
                              setSeoPage(1);
                            }}
                            placeholder="Title, issue, entity type, route…"
                            className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor={`${fid}-seo-sev`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Severity
                        </label>
                        <select
                          id={`${fid}-seo-sev`}
                          value={seoSeverityFilter}
                          onChange={(e) => {
                            setSeoSeverityFilter(e.target.value as 'all' | 'warning' | 'info');
                            setSeoPage(1);
                          }}
                          className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <option value="all">All Severities</option>
                          <option value="warning">Action Needed</option>
                          <option value="info">Recommendation</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor={`${fid}-seo-entity`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Content Type
                        </label>
                        <select
                          id={`${fid}-seo-entity`}
                          value={seoEntityFilter}
                          onChange={(e) => {
                            setSeoEntityFilter(e.target.value);
                            setSeoPage(1);
                          }}
                          className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <option value="all">All Content Types</option>
                          {seoEntityTypes.map((et) => (
                            <option key={et} value={et}>
                              {et.replace(/_/g, ' ')}
                            </option>
                          ))}
                        </select>
                      </div>

                      {(seoSearch || seoSeverityFilter !== 'all' || seoEntityFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSeoSearch('');
                            setSeoSeverityFilter('all');
                            setSeoEntityFilter('all');
                            setSeoPage(1);
                          }}
                          className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    {filteredSeoGaps.length === 0 ? (
                      <AdminEmptyState
                        icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                        title="No SEO audit items match your filter"
                        description="Adjust the search query, severity, or content type filter."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <caption className="visually-hidden">Actionable SEO Route Audit Checklist</caption>
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                              <th scope="col" className="px-4 py-3">Severity</th>
                              <th scope="col" className="px-3 py-3">Content Type</th>
                              <th scope="col" className="px-3 py-3">Title &amp; Finding</th>
                              <th scope="col" className="px-4 py-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {seoSlice.items.map((gap, idx) => (
                              <tr
                                key={`${gap.entity_type}-${gap.title}-${idx}`}
                                className="hover:bg-slate-50/70"
                              >
                                <td className="px-4 py-3 whitespace-nowrap align-top">
                                  <AdminStatusPill
                                    label={gap.severity === 'warning' ? 'Action Needed' : 'Recommendation'}
                                    tone={gap.severity === 'warning' ? 'amber' : 'sky'}
                                  />
                                </td>
                                <td className="px-3 py-3 font-mono text-[11px] uppercase text-slate-600 whitespace-nowrap align-top">
                                  {gap.entity_type.replace(/_/g, ' ')}
                                </td>
                                <th scope="row" className="px-3 py-3 font-normal align-top">
                                  <p className="font-semibold text-slate-900">{gap.title}</p>
                                  <p className="text-slate-600 mt-0.5">{gap.issue}</p>
                                </th>
                                <td className="px-4 py-3 text-right whitespace-nowrap align-top">
                                  <Link
                                    to={gap.admin_route}
                                    className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                                  >
                                    Resolve
                                  </Link>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <AdminPaginationBar
                      totalItems={filteredSeoGaps.length}
                      page={seoSlice.page}
                      pageSize={seoSlice.pageSize}
                      onPageChange={setSeoPage}
                      onPageSizeChange={setSeoPageSize}
                      pageSizeOptions={[10, 25, 50, 100]}
                      itemLabel="SEO audit items"
                      ariaLabel="SEO checklist pagination"
                      className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
                    />
                  </>
                )}
              </AdminSectionCard>
            </>
          )}
        </div>
      )}

      {/* TAB 3: PERFORMANCE & CORE WEB VITALS */}
      {activeTab === 'vitals' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-vitals`} className="space-y-6">
          {/* 5 CWV Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {(['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const).map((metricName) => {
              const summary = data?.performance.metrics[metricName];
              const meta = VITAL_META[metricName];
              const status: VitalStatus = summary?.status ?? 'no_data';

              return (
                <div
                  key={metricName}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-slate-900">{meta.label}</span>
                      <AdminStatusPill
                        label={vitalStatusLabel(status)}
                        tone={vitalStatusTone(status)}
                        dot={status !== 'no_data'}
                      />
                    </div>
                    <p className="text-[11px] text-slate-600">{meta.fullName}</p>
                  </div>

                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[11px] font-semibold uppercase text-slate-500">p75</span>
                      <span className="text-2xl font-bold text-slate-900">
                        {formatVitalValue(metricName, summary?.p75 ?? null)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-xs text-slate-600">
                      <span>p50 (median)</span>
                      <span className="font-semibold text-slate-800">
                        {formatVitalValue(metricName, summary?.p50 ?? null)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between text-[11px] text-slate-500">
                      <span>Samples</span>
                      <span>{formatNumber(summary?.sample_count ?? 0)}</span>
                    </div>
                  </div>

                  {/* Stacked Rating Distribution Bar */}
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      {summary && summary.sample_count > 0 && (
                        <>
                          <div
                            className="bg-emerald-600 h-full"
                            style={{ width: `${summary.good_pct}%` }}
                            title={`Good: ${summary.good_pct}%`}
                          />
                          <div
                            className="bg-amber-500 h-full"
                            style={{ width: `${summary.needs_improvement_pct}%` }}
                            title={`Needs Improvement: ${summary.needs_improvement_pct}%`}
                          />
                          <div
                            className="bg-red-600 h-full"
                            style={{ width: `${summary.poor_pct}%` }}
                            title={`Poor: ${summary.poor_pct}%`}
                          />
                        </>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 flex items-center justify-between">
                      <span>Good: {meta.goodThreshold}</span>
                      <span>Poor: {meta.poorThreshold}</span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Device Split & Per-Route p75 Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <AdminSectionCard
              className="lg:col-span-4"
              title="Telemetry Device Split"
              description={`Across ${formatNumber(data?.performance.total_samples ?? 0)} Core Web Vitals samples in the last ${data?.days ?? 30} days.`}
              icon={<Activity className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <div className="space-y-3">
                {[
                  { key: 'desktop', label: 'Desktop', icon: Laptop },
                  { key: 'mobile', label: 'Mobile', icon: Smartphone },
                  { key: 'tablet', label: 'Tablet', icon: Tablet },
                ].map((dev) => {
                  const Icon = dev.icon;
                  const count = Number(data?.performance.device_split[dev.key] ?? 0);
                  const share =
                    totalDeviceSamples > 0 ? Math.round((count / totalDeviceSamples) * 100) : 0;
                  return (
                    <div key={dev.key} className="space-y-1 text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <Icon className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          {dev.label}
                        </span>
                        <span className="text-slate-600">
                          {formatNumber(count)} ({share}%)
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0C6460]"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </AdminSectionCard>

            <AdminSectionCard
              className="lg:col-span-8"
              title={`Per-Route Core Web Vitals (p75) (${formatNumber(filteredRouteVitals.length)})`}
              description="Field performance grouped by route path and color-coded against Google CWV thresholds."
              padding="none"
            >
              {!data || data.performance.per_route.length === 0 ? (
                <AdminEmptyState
                  icon={<Gauge className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                  title="No field Web Vitals samples recorded yet"
                  description="First-party PerformanceObserver telemetry posts anonymous LCP, INP, CLS, FCP, and TTFB readings automatically as visitors navigate the public website."
                />
              ) : (
                <>
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
                    <div className="flex-1 min-w-[180px]">
                      <label htmlFor={`${fid}-vitals-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Search Route
                      </label>
                      <div className="relative">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <input
                          id={`${fid}-vitals-search`}
                          type="search"
                          value={vitalsSearch}
                          onChange={(e) => {
                            setVitalsSearch(e.target.value);
                            setVitalsPage(1);
                          }}
                          placeholder="Filter path (e.g. /events)…"
                          className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor={`${fid}-vitals-health`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Health Status
                      </label>
                      <select
                        id={`${fid}-vitals-health`}
                        value={vitalsHealthFilter}
                        onChange={(e) => {
                          setVitalsHealthFilter(e.target.value as VitalsHealthFilter);
                          setVitalsPage(1);
                        }}
                        className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <option value="all">All Statuses</option>
                        <option value="good">Good</option>
                        <option value="needs-improvement">Needs Improvement</option>
                        <option value="poor">Poor</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor={`${fid}-vitals-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Sort By
                      </label>
                      <select
                        id={`${fid}-vitals-sort`}
                        value={vitalsSort}
                        onChange={(e) => {
                          setVitalsSort(e.target.value as VitalsSortOption);
                          setVitalsPage(1);
                        }}
                        className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <option value="samples_desc">Most Samples</option>
                        <option value="lcp_desc">Slowest LCP</option>
                        <option value="inp_desc">Slowest INP</option>
                        <option value="cls_desc">Highest CLS</option>
                        <option value="ttfb_desc">Slowest TTFB</option>
                        <option value="path_asc">Route Path (A–Z)</option>
                      </select>
                    </div>

                    {(vitalsSearch || vitalsHealthFilter !== 'all' || vitalsSort !== 'samples_desc') && (
                      <button
                        type="button"
                        onClick={() => {
                          setVitalsSearch('');
                          setVitalsHealthFilter('all');
                          setVitalsSort('samples_desc');
                          setVitalsPage(1);
                        }}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {filteredRouteVitals.length === 0 ? (
                    <AdminEmptyState
                      icon={<Gauge className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="No routes match your filter"
                      description="Clear the path search or health status filter to view all sampled routes."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                            <th scope="col" className="px-4 py-3">Route Path</th>
                            <th scope="col" className="px-3 py-3 text-right">Samples</th>
                            <th scope="col" className="px-3 py-3 text-right">LCP p75</th>
                            <th scope="col" className="px-3 py-3 text-right">INP p75</th>
                            <th scope="col" className="px-3 py-3 text-right">CLS p75</th>
                            <th scope="col" className="px-3 py-3 text-right">FCP p75</th>
                            <th scope="col" className="px-4 py-3 text-right">TTFB p75</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                          {vitalsSlice.items.map((row) => (
                            <tr key={row.path} className="hover:bg-slate-50/80">
                              <th scope="row" className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                                {row.path}
                              </th>
                              <td className="px-3 py-2.5 text-right text-slate-700">
                                {formatNumber(row.samples)}
                              </td>
                              <td className={`px-3 py-2.5 text-right ${routeVitalCellClass('LCP', row.lcp_p75)}`}>
                                {formatVitalValue('LCP', row.lcp_p75)}
                              </td>
                              <td className={`px-3 py-2.5 text-right ${routeVitalCellClass('INP', row.inp_p75)}`}>
                                {formatVitalValue('INP', row.inp_p75)}
                              </td>
                              <td className={`px-3 py-2.5 text-right ${routeVitalCellClass('CLS', row.cls_p75)}`}>
                                {formatVitalValue('CLS', row.cls_p75)}
                              </td>
                              <td className={`px-3 py-2.5 text-right ${routeVitalCellClass('FCP', row.fcp_p75)}`}>
                                {formatVitalValue('FCP', row.fcp_p75)}
                              </td>
                              <td className={`px-4 py-2.5 text-right ${routeVitalCellClass('TTFB', row.ttfb_p75)}`}>
                                {formatVitalValue('TTFB', row.ttfb_p75)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <AdminPaginationBar
                    totalItems={filteredRouteVitals.length}
                    page={vitalsSlice.page}
                    pageSize={vitalsSlice.pageSize}
                    onPageChange={setVitalsPage}
                    onPageSizeChange={setVitalsPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel="routes"
                    ariaLabel="Route vitals pagination"
                    className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
                  />
                </>
              )}
            </AdminSectionCard>
          </div>
        </div>
      )}

      {/* TAB 4: CTA FUNNELS & SEO FUNNELS */}
      {activeTab === 'funnels' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-funnels`} className="space-y-6">
          <AdminKpiGrid columns={4} ariaLabel="Conversion funnel headline metrics">
            <AdminKpiCard
              label="Tracked Telemetry Events"
              value={formatNumber(data?.funnels.total_events ?? 0)}
              hint={`Last ${data?.days ?? 30} days`}
              icon={<MousePointerClick className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="teal"
              loading={loading}
            />
            <AdminKpiCard
              label="Event Registrations"
              value={formatNumber(data?.funnels.cta_registration_funnel.db_totals.registrations ?? 0)}
              hint={`${formatNumber(data?.funnels.cta_registration_funnel.db_totals.paid_or_waived ?? 0)} paid or waived`}
              icon={<TrendingUp className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="forest"
              loading={loading}
            />
            <AdminKpiCard
              label="Checked-In Delegates"
              value={formatNumber(data?.funnels.cta_registration_funnel.db_totals.attendees_checked_in ?? 0)}
              hint={`of ${formatNumber(data?.funnels.cta_registration_funnel.db_totals.attendees_total ?? 0)} enrolled attendees`}
              icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="emerald"
              loading={loading}
            />
            <AdminKpiCard
              label="Advisory & RFP Inquiries"
              value={formatNumber(data?.funnels.cta_registration_funnel.db_totals.inquiries ?? 0)}
              hint={`Captured in last ${data?.days ?? 30} days`}
              icon={<Filter className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="amber"
              loading={loading}
            />
          </AdminKpiGrid>

          {data && (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* (A) SEO & AI Discovery Funnel */}
                <AdminSectionCard
                  className="xl:col-span-6"
                  title="SEO & AI Discovery Funnel"
                  description="Channel acquisition mix (Organic Search, AI Search, Direct, Social, Referral, Campaign) through conversion."
                  icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  <div className="space-y-5">
                    {/* Traffic Source Split */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Acquisition Source Split
                      </p>
                      <div className="space-y-2">
                        {data.funnels.seo_discovery_funnel.traffic_sources.map((src) => {
                          const meta = SOURCE_LABELS[src.source] ?? {
                            label: src.source,
                            barClass: 'bg-slate-600',
                          };
                          return (
                            <div key={src.source} className="space-y-1 text-xs tabular-nums">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-800">{meta.label}</span>
                                <span className="text-slate-600 shrink-0">
                                  <strong>{formatNumber(src.views)}</strong> views ({src.share_pct}%)
                                </span>
                              </div>
                              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${meta.barClass}`}
                                  style={{ width: `${src.views > 0 ? Math.max(3, src.share_pct) : 0}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Organic + AI Conversion Funnel Bars */}
                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Organic &amp; AI Search Progression
                      </p>
                      {data.funnels.seo_discovery_funnel.stages.map((stage, idx) => (
                        <div key={stage.key} className="space-y-1 text-xs tabular-nums">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">
                              {idx + 1}. {stage.label}
                            </span>
                            <span className="font-mono text-slate-700">
                              <strong>{formatNumber(stage.count)}</strong> ({stage.conversion_from_top_pct}%)
                            </span>
                          </div>
                          <div className="h-3.5 rounded-lg bg-slate-100 overflow-hidden border border-slate-200/80">
                            <div
                              className="h-full rounded-lg bg-[#0C6460]"
                              style={{
                                width: `${stage.count > 0 ? Math.max(4, stage.conversion_from_top_pct) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </AdminSectionCard>

                {/* (B) CTA-to-Attendance Funnel */}
                <AdminSectionCard
                  className="xl:col-span-6"
                  title="CTA-to-Attendance Conversion Funnel"
                  description="End-to-end participant journey from initial page view and CTA click to settled payment and on-site check-in."
                  icon={<TrendingUp className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  <div className="space-y-3">
                    {data.funnels.cta_registration_funnel.stages.map((stage, idx) => {
                      const barTones = [
                        'bg-slate-800',
                        'bg-[#0C6460]',
                        'bg-teal-700',
                        'bg-sky-700',
                        'bg-[#024526]',
                        'bg-emerald-700',
                        'bg-[#B45309]',
                      ];
                      return (
                        <div key={stage.key} className="space-y-1 text-xs tabular-nums">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {idx + 1}. {stage.label}
                            </span>
                            <span className="font-mono text-slate-700">
                              <strong>{formatNumber(stage.count)}</strong>{' '}
                              <span className="text-slate-500">({stage.conversion_pct}%)</span>
                            </span>
                          </div>
                          <div className="h-4 rounded-lg bg-slate-100 overflow-hidden border border-slate-200">
                            <div
                              className={`h-full rounded-lg ${barTones[idx % barTones.length]}`}
                              style={{
                                width: `${stage.count > 0 ? Math.max(4, Math.min(100, stage.conversion_pct)) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </AdminSectionCard>
              </div>

              {/* Top CTAs & Top SEO Landing Pages Tables */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <AdminSectionCard
                  className="xl:col-span-6"
                  title={`Top Performing CTAs (${formatNumber(filteredTopCtas.length)})`}
                  description="Highest-clicked buttons and links instrumented with data-cta attributes."
                  padding="none"
                >
                  {data.funnels.cta_registration_funnel.top_ctas.length === 0 ? (
                    <AdminEmptyState
                      icon={<MousePointerClick className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="No CTA click events yet"
                      description="Clicks on hero buttons, event registration buttons, ads, and inquiry CTAs appear here in real time."
                    />
                  ) : (
                    <>
                      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[160px]">
                          <label htmlFor={`${fid}-cta-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Search CTAs
                          </label>
                          <div className="relative">
                            <Search
                              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <input
                              id={`${fid}-cta-search`}
                              type="search"
                              value={ctaSearch}
                              onChange={(e) => {
                                setCtaSearch(e.target.value);
                                setCtaPage(1);
                              }}
                              placeholder="CTA label, ID, page…"
                              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-cta-path`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Page
                          </label>
                          <select
                            id={`${fid}-cta-path`}
                            value={ctaPathFilter}
                            onChange={(e) => {
                              setCtaPathFilter(e.target.value);
                              setCtaPage(1);
                            }}
                            className="min-h-[44px] max-w-[160px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="all">All Pages</option>
                            {ctaPaths.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-cta-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Sort By
                          </label>
                          <select
                            id={`${fid}-cta-sort`}
                            value={ctaSort}
                            onChange={(e) => {
                              setCtaSort(e.target.value as CtaSortOption);
                              setCtaPage(1);
                            }}
                            className="min-h-[44px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="clicks_desc">Clicks (High–Low)</option>
                            <option value="clicks_asc">Clicks (Low–High)</option>
                            <option value="share_desc">Share % (High–Low)</option>
                            <option value="label_asc">Label (A–Z)</option>
                          </select>
                        </div>

                        {(ctaSearch || ctaPathFilter !== 'all' || ctaSort !== 'clicks_desc') && (
                          <button
                            type="button"
                            onClick={() => {
                              setCtaSearch('');
                              setCtaPathFilter('all');
                              setCtaSort('clicks_desc');
                              setCtaPage(1);
                            }}
                            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {filteredTopCtas.length === 0 ? (
                        <AdminEmptyState
                          icon={<MousePointerClick className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                          title="No CTAs match your filter"
                          description="Clear the CTA search or page filter to see all tracked CTA clicks."
                        />
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                                <th scope="col" className="px-4 py-3">CTA Label &amp; ID</th>
                                <th scope="col" className="px-3 py-3">Page</th>
                                <th scope="col" className="px-3 py-3 text-right">Clicks</th>
                                <th scope="col" className="px-4 py-3 text-right">Share</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                              {ctaSlice.items.map((cta) => (
                                <tr key={`${cta.cta_id}-${cta.cta_label}`} className="hover:bg-slate-50/80">
                                  <th scope="row" className="px-4 py-2.5">
                                    <p className="font-semibold text-slate-900">{cta.cta_label}</p>
                                    <p className="text-[11px] font-mono text-slate-500">{cta.cta_id}</p>
                                  </th>
                                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                                    {cta.sample_path}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                                    {formatNumber(cta.clicks)}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-semibold text-[#0C6460]">
                                    {cta.share_pct}%
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <AdminPaginationBar
                        totalItems={filteredTopCtas.length}
                        page={ctaSlice.page}
                        pageSize={ctaSlice.pageSize}
                        onPageChange={setCtaPage}
                        onPageSizeChange={setCtaPageSize}
                        pageSizeOptions={[10, 25, 50, 100]}
                        itemLabel="CTAs"
                        ariaLabel="Top CTAs pagination"
                        className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
                      />
                    </>
                  )}
                </AdminSectionCard>

                <AdminSectionCard
                  className="xl:col-span-6"
                  title={`Top SEO & Discovery Landing Pages (${formatNumber(filteredLandingPages.length)})`}
                  description="Most-visited public routes ranked by total page views, organic/AI search landings, and CTA CTR."
                  padding="none"
                >
                  {data.funnels.seo_discovery_funnel.top_landing_pages.length === 0 ? (
                    <AdminEmptyState
                      icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="No landing page views recorded yet"
                      description="Consent-aware route views from organic search, AI citations, and direct visits populate this table."
                    />
                  ) : (
                    <>
                      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[160px]">
                          <label htmlFor={`${fid}-lp-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Search Route
                          </label>
                          <div className="relative">
                            <Search
                              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <input
                              id={`${fid}-lp-search`}
                              type="search"
                              value={lpSearch}
                              onChange={(e) => {
                                setLpSearch(e.target.value);
                                setLpPage(1);
                              }}
                              placeholder="Filter landing route…"
                              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-lp-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Traffic Filter
                          </label>
                          <select
                            id={`${fid}-lp-filter`}
                            value={lpFilter}
                            onChange={(e) => {
                              setLpFilter(e.target.value as LandingPageFilter);
                              setLpPage(1);
                            }}
                            className="min-h-[44px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="all">All Routes</option>
                            <option value="organic_ai">With Organic / AI Views</option>
                            <option value="with_cta">With CTA Clicks</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor={`${fid}-lp-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Sort By
                          </label>
                          <select
                            id={`${fid}-lp-sort`}
                            value={lpSort}
                            onChange={(e) => {
                              setLpSort(e.target.value as LandingPageSortOption);
                              setLpPage(1);
                            }}
                            className="min-h-[44px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <option value="views_desc">Total Views (High–Low)</option>
                            <option value="organic_desc">Organic / AI (High–Low)</option>
                            <option value="ctr_desc">CTR % (High–Low)</option>
                            <option value="clicks_desc">CTA Clicks (High–Low)</option>
                            <option value="path_asc">Route Path (A–Z)</option>
                          </select>
                        </div>

                        {(lpSearch || lpFilter !== 'all' || lpSort !== 'views_desc') && (
                          <button
                            type="button"
                            onClick={() => {
                              setLpSearch('');
                              setLpFilter('all');
                              setLpSort('views_desc');
                              setLpPage(1);
                            }}
                            className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {filteredLandingPages.length === 0 ? (
                        <AdminEmptyState
                          icon={<Globe className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                          title="No landing pages match your filter"
                          description="Clear the route search or traffic filter to see all discovery landing pages."
                        />
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                                <th scope="col" className="px-4 py-3">Landing Route</th>
                                <th scope="col" className="px-3 py-3 text-right">Views</th>
                                <th scope="col" className="px-3 py-3 text-right">Organic / AI</th>
                                <th scope="col" className="px-3 py-3 text-right">CTA Clicks</th>
                                <th scope="col" className="px-4 py-3 text-right">CTR</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                              {lpSlice.items.map((lp) => (
                                <tr key={lp.path} className="hover:bg-slate-50/80">
                                  <th scope="row" className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                                    {lp.path}
                                  </th>
                                  <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                                    {formatNumber(lp.page_views)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right text-[#024526] font-semibold">
                                    {formatNumber(lp.organic_ai_views)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right text-slate-700">
                                    {formatNumber(lp.cta_clicks)}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-semibold text-[#0C6460]">
                                    {lp.ctr_pct}%
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <AdminPaginationBar
                        totalItems={filteredLandingPages.length}
                        page={lpSlice.page}
                        pageSize={lpSlice.pageSize}
                        onPageChange={setLpPage}
                        onPageSizeChange={setLpPageSize}
                        pageSizeOptions={[10, 25, 50, 100]}
                        itemLabel="landing pages"
                        ariaLabel="Top landing pages pagination"
                        className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
                      />
                    </>
                  )}
                </AdminSectionCard>
              </div>
            </>
          )}
        </div>
      )}
      <ConfirmDialog
        open={purgeConfirmOpen}
        onClose={() => setPurgeConfirmOpen(false)}
        onConfirm={handlePurgeSelectedOrphans}
        busy={purgingOrphans}
        variant="danger"
        title="Purge Selected Orphaned Storage Files"
        message={`Permanently delete ${formatNumber(orphanMetrics.selectedCount)} unreferenced object(s) (${formatBytes(orphanMetrics.selectedBytes)}) from the tsl-media Supabase Storage bucket? This action cannot be undone.`}
        confirmLabel="Purge Selected Orphans"
      />
    </div>
  );
}

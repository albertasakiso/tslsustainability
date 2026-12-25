import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  FileJson,
  HardDrive,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { TableRow } from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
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
} from '../../../components/admin/AdminPrimitives';
import {
  callAdminApi,
  formatDate,
  formatNumber,
} from '../../../components/admin/adminUtils';

type BackupRow = TableRow<'system_backups'>;
type DiffFilterOption = 'all' | 'changed' | 'added' | 'removed' | 'unchanged';
type DiffSortOption = 'table_asc' | 'delta_desc' | 'incoming_desc' | 'current_desc';
type HistoryFilterOption = 'all' | 'restored' | 'never_restored';
type HistorySortOption = 'created_desc' | 'created_asc' | 'rows_desc' | 'size_desc' | 'label_asc';

const DEFAULT_SCHEMA_VERSION = '018';
const EXPECTED_ALLOWLIST_TABLES = 37;

interface SnapshotEnvelope {
  schema_version: string;
  exported_at: string;
  label?: string;
  sha256: string;
  table_counts?: Record<string, number>;
  total_rows?: number;
  tables?: string[];
  data: Record<string, Record<string, unknown>[]>;
}

interface TableDiffEntry {
  table: string;
  incoming_rows: number;
  current_rows: number;
  delta: number;
  present_in_snapshot: boolean;
}

interface ValidateResponse {
  ok: boolean;
  valid: boolean;
  integrity_ok: boolean;
  schema_version: string;
  current_schema_version: string;
  exported_at: string;
  label: string | null;
  sha256: string;
  expected_sha256: string;
  total_incoming_rows: number;
  warnings: string[];
  ignored_tables: string[];
  table_diff: TableDiffEntry[];
}

interface RestoreResultEntry {
  table: string;
  rows_restored: number;
  status: 'ok' | 'skipped' | 'error';
  error?: string;
}

interface RestoreReport {
  ok: boolean;
  restored_at: string;
  sha256: string;
  total_rows_restored: number;
  restored_tables: number;
  results: RestoreResultEntry[];
  errors: { table: string; error: string }[];
}

function formatBytes(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupRestoreManager() {
  const { isSuperAdmin, notify } = useAdmin();
  const fid = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [schemaVersion, setSchemaVersion] = useState(DEFAULT_SCHEMA_VERSION);
  const [allowlistedTables, setAllowlistedTables] = useState<string[]>([]);
  const [liveTableCounts, setLiveTableCounts] = useState<Record<string, number>>({});
  const [totalLiveRows, setTotalLiveRows] = useState(0);
  const [backups, setBackups] = useState<BackupRow[]>([]);

  // Snapshot Table Diff search, filter, sort & pagination
  const [diffSearch, setDiffSearch] = useState('');
  const [diffFilter, setDiffFilter] = useState<DiffFilterOption>('all');
  const [diffSort, setDiffSort] = useState<DiffSortOption>('table_asc');
  const [diffPage, setDiffPage] = useState(1);
  const [diffPageSize, setDiffPageSize] = useState(10);

  // Backup & Restore History search, filter, sort & pagination
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterOption>('all');
  const [historySort, setHistorySort] = useState<HistorySortOption>('created_desc');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);

  // Export state
  const [exportLabel, setExportLabel] = useState('');
  const [exportNotes, setExportNotes] = useState('');
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{
    filename: string;
    byte_size: number;
    snapshot: SnapshotEnvelope;
  } | null>(null);

  // Restore / Dry-run validation state
  const [uploadedFilename, setUploadedFilename] = useState('');
  const [uploadedSnapshot, setUploadedSnapshot] = useState<SnapshotEnvelope | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<ValidateResponse | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreReport, setRestoreReport] = useState<RestoreReport | null>(null);

  const loadList = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await callAdminApi<
        Record<string, unknown> & {
          schema_version?: string;
          allowlisted_tables?: string[];
          live_table_counts?: Record<string, number>;
          total_live_rows?: number;
          backups?: BackupRow[];
        }
      >('/api/backup-restore', { action: 'list', limit: 100 });

      if (!res.ok || !res.data) {
        notify('error', res.error || 'Unable to load backup history.');
        return;
      }

      setSchemaVersion(String(res.data.schema_version ?? DEFAULT_SCHEMA_VERSION));
      setAllowlistedTables(Array.isArray(res.data.allowlisted_tables) ? res.data.allowlisted_tables : []);
      setLiveTableCounts((res.data.live_table_counts as Record<string, number>) ?? {});
      setTotalLiveRows(Number(res.data.total_live_rows ?? 0));
      setBackups(Array.isArray(res.data.backups) ? (res.data.backups as BackupRow[]) : []);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, notify]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const downloadSnapshotFile = (snapshot: SnapshotEnvelope, filename?: string) => {
    const stamp = (snapshot.exported_at || new Date().toISOString())
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    const outName = filename || `tsl-snapshot-${stamp}.json`;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return outName;
  };

  const handleExportSnapshot = async () => {
    if (!isSuperAdmin) {
      notify('error', 'Only Super Administrators may export database snapshots.');
      return;
    }
    setExporting(true);
    try {
      const res = await callAdminApi<
        Record<string, unknown> & {
          backup?: BackupRow;
          byte_size?: number;
          snapshot?: SnapshotEnvelope;
        }
      >('/api/backup-restore', {
        action: 'export',
        label: exportLabel.trim() || undefined,
        notes: exportNotes.trim() || null,
      });

      if (!res.ok || !res.data?.snapshot) {
        notify('error', res.error || 'Snapshot export failed.');
        return;
      }

      const snapshot = res.data.snapshot;
      const filename = downloadSnapshotFile(snapshot);
      setLastExport({
        filename,
        byte_size: Number(res.data.byte_size ?? 0),
        snapshot,
      });
      setExportLabel('');
      setExportNotes('');
      notify(
        'success',
        `Exported ${formatNumber(snapshot.total_rows ?? 0)} rows (${formatBytes(res.data.byte_size)}) with SHA-256 checksum.`
      );
      await loadList();
    } finally {
      setExporting(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setValidation(null);
    setRestoreReport(null);
    setUploadedSnapshot(null);
    setUploadedFilename(file.name);

    try {
      if (file.size > 15 * 1024 * 1024) {
        throw new Error('Snapshot exceeds the 15 MB verification ceiling.');
      }
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as SnapshotEnvelope;
      if (!parsed || typeof parsed !== 'object' || !parsed.data || !parsed.sha256) {
        throw new Error(
          'Invalid snapshot JSON structure. Expected schema_version, exported_at, sha256, and data keys.'
        );
      }

      setUploadedSnapshot(parsed);
      setValidating(true);

      const res = await callAdminApi<Record<string, unknown> & ValidateResponse>(
        '/api/backup-restore',
        {
          action: 'validate',
          snapshot: parsed,
        }
      );
      setValidating(false);

      if (!res.ok || !res.data) {
        setParseError(res.error || 'Dry-run validation failed.');
        notify('error', res.error || 'Dry-run validation failed.');
        return;
      }

      const valData = res.data as unknown as ValidateResponse;
      setValidation(valData);
      setDiffPage(1);
      if (valData.integrity_ok) {
        notify('success', 'SHA-256 cryptographic checksum confirmed. Review table diff before restoring.');
      } else {
        notify('error', 'SHA-256 integrity mismatch detected. Restore is blocked.');
      }
    } catch (err) {
      setValidating(false);
      const msg = err instanceof Error ? err.message : 'Unable to parse snapshot file.';
      setParseError(msg);
      notify('error', msg);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleExecuteRestore = async () => {
    if (!isSuperAdmin || !uploadedSnapshot || !validation?.integrity_ok) return;
    setRestoring(true);
    try {
      const res = await callAdminApi<Record<string, unknown> & RestoreReport>(
        '/api/backup-restore',
        {
          action: 'restore',
          snapshot: uploadedSnapshot,
          confirm_restore: true,
        }
      );

      if (!res.data) {
        notify('error', res.error || 'Restore request failed.');
        return;
      }

      const report = res.data as unknown as RestoreReport;
      setRestoreReport(report);
      setRestoreConfirmOpen(false);
      setConfirmPhrase('');

      if (report.ok) {
        notify(
          'success',
          `Restored ${formatNumber(report.total_rows_restored)} rows across ${report.restored_tables} tables.`
        );
      } else {
        notify(
          'error',
          `Restore completed with ${report.errors?.length ?? 0} table error(s). Review report below.`
        );
      }
      await loadList();
    } finally {
      setRestoring(false);
    }
  };

  const liveTableEntries = useMemo(() => {
    return allowlistedTables.map((table) => ({
      table,
      rows: liveTableCounts[table] ?? 0,
    }));
  }, [allowlistedTables, liveTableCounts]);

  const protectedTableCount = allowlistedTables.length || EXPECTED_ALLOWLIST_TABLES;

  const filteredTableDiff = useMemo(() => {
    const raw = validation?.table_diff ?? [];
    const q = diffSearch.trim().toLowerCase();
    const matched = raw.filter((row) => {
      if (diffFilter === 'changed' && row.delta === 0) return false;
      if (diffFilter === 'added' && row.delta <= 0) return false;
      if (diffFilter === 'removed' && row.delta >= 0) return false;
      if (diffFilter === 'unchanged' && row.delta !== 0) return false;
      if (!q) return true;
      return row.table.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => {
      switch (diffSort) {
        case 'delta_desc':
          return Math.abs(b.delta) - Math.abs(a.delta);
        case 'incoming_desc':
          return b.incoming_rows - a.incoming_rows;
        case 'current_desc':
          return b.current_rows - a.current_rows;
        case 'table_asc':
        default:
          return a.table.localeCompare(b.table);
      }
    });
  }, [validation?.table_diff, diffSearch, diffFilter, diffSort]);

  const diffSlice = useMemo(
    () => paginateItems(filteredTableDiff, diffPage, diffPageSize),
    [filteredTableDiff, diffPage, diffPageSize]
  );

  const filteredBackups = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const matched = backups.filter((row) => {
      if (historyFilter === 'restored' && !row.restored_at) return false;
      if (historyFilter === 'never_restored' && Boolean(row.restored_at)) return false;
      if (!q) return true;
      return `${row.label} ${row.notes ?? ''} ${row.schema_version} ${row.sha256_hash}`
        .toLowerCase()
        .includes(q);
    });
    return [...matched].sort((a, b) => {
      const aTime = Date.parse(a.created_at || '') || 0;
      const bTime = Date.parse(b.created_at || '') || 0;
      switch (historySort) {
        case 'created_asc':
          return aTime - bTime;
        case 'rows_desc':
          return Number(b.total_rows ?? 0) - Number(a.total_rows ?? 0);
        case 'size_desc':
          return Number(b.byte_size ?? 0) - Number(a.byte_size ?? 0);
        case 'label_asc':
          return a.label.localeCompare(b.label);
        case 'created_desc':
        default:
          return bTime - aTime;
      }
    });
  }, [backups, historySearch, historyFilter, historySort]);

  const historySlice = useMemo(
    () => paginateItems(filteredBackups, historyPage, historyPageSize),
    [filteredBackups, historyPage, historyPageSize]
  );

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto my-12 rounded-2xl border border-slate-200 bg-white p-8 shadow-xs text-center space-y-4">
        <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-red-50 text-red-700 mx-auto">
          <ShieldAlert className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h1 className="text-lg font-bold text-slate-900">Super Administrator Clearance Required</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Database snapshot export and integrity restore operations are strictly restricted to Super
          Administrators and validated server-side by staff role.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[
          { label: 'Admin', to: '/admin' },
          { label: 'Backup & Restore' },
        ]}
        eyebrow="Disaster Recovery & Continuity"
        title="Enterprise Backup & Integrity Restore"
        description={`Export SHA-256 signed JSON snapshots across ${protectedTableCount} allowlisted application tables and run dry-run checksum and row-diff validation before executing chunked FK-ordered upserts.`}
        badge={<AdminStatusPill label={`Schema v${schemaVersion}`} tone="forest" />}
        actions={
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadList()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Refresh Ledger
          </button>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="Backup and restore summary metrics">
        <AdminKpiCard
          label="Protected Tables"
          value={formatNumber(protectedTableCount)}
          hint={`${protectedTableCount}-table FK-ordered allowlist (auth & secrets excluded)`}
          icon={<Database className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          loading={loading}
        />
        <AdminKpiCard
          label="Live Application Rows"
          value={formatNumber(totalLiveRows)}
          hint="Across all exportable tables"
          icon={<HardDrive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          loading={loading}
        />
        <AdminKpiCard
          label="Recorded Snapshots"
          value={formatNumber(backups.length)}
          hint={backups[0] ? `Latest: ${formatDate(backups[0].created_at, true)}` : 'No snapshots yet'}
          icon={<History className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Admin Lockout Protection"
          value="Enforced"
          hint="auth.*, roles & API secrets never overwritten"
          icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
        />
      </AdminKpiGrid>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: ONE-CLICK FULL SNAPSHOT EXPORT */}
        <AdminSectionCard
          className="xl:col-span-5"
          title="Export Full Snapshot (.json)"
          description="Generates a canonical, SHA-256 fingerprinted JSON backup logged in system_backups and audit_logs."
          icon={<Download className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
        >
          <div className="space-y-4">
            <div>
              <label htmlFor={`${fid}-blabel`} className="block text-xs font-semibold text-slate-700 mb-1">
                Snapshot Label (Optional)
              </label>
              <input
                id={`${fid}-blabel`}
                type="text"
                value={exportLabel}
                onChange={(e) => setExportLabel(e.target.value)}
                placeholder="Pre-Summit Milestone Snapshot…"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <div>
              <label htmlFor={`${fid}-bnotes`} className="block text-xs font-semibold text-slate-700 mb-1">
                Operator Notes (Optional)
              </label>
              <textarea
                id={`${fid}-bnotes`}
                rows={2}
                value={exportNotes}
                onChange={(e) => setExportNotes(e.target.value)}
                placeholder="Reason for export or deployment reference…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportSnapshot()}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              {exporting ? 'Building & Signing Snapshot…' : 'Export Full Snapshot (.json)'}
            </button>

            {lastExport && (
              <div
                role="status"
                className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
                    Snapshot Signed &amp; Downloaded
                  </span>
                  <button
                    type="button"
                    onClick={() => downloadSnapshotFile(lastExport.snapshot, lastExport.filename)}
                    className="inline-flex items-center min-h-[44px] px-2 font-semibold text-[#0C6460] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Re-download
                  </button>
                </div>
                <p className="font-mono text-[11px] text-emerald-900 break-all" translate="no">
                  SHA-256: {lastExport.snapshot.sha256}
                </p>
                <div className="flex flex-wrap gap-3 text-emerald-900 tabular-nums">
                  <span>
                    <strong>Rows:</strong> {formatNumber(lastExport.snapshot.total_rows ?? 0)}
                  </span>
                  <span>
                    <strong>Size:</strong> {formatBytes(lastExport.byte_size)}
                  </span>
                  <span>
                    <strong>Tables:</strong> {Object.keys(lastExport.snapshot.table_counts ?? {}).length}
                  </span>
                </div>
                {lastExport.snapshot.table_counts && (
                  <details className="pt-1">
                    <summary className="cursor-pointer font-semibold text-emerald-950">
                      View per-table row breakdown
                    </summary>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto bg-white/80 p-2.5 rounded-lg border border-emerald-200 font-mono text-[11px] tabular-nums">
                      {Object.entries(lastExport.snapshot.table_counts).map(([tbl, cnt]) => (
                        <div key={tbl} className="flex items-center justify-between gap-2">
                          <span className="truncate text-slate-700">{tbl}</span>
                          <span className="font-bold text-slate-900">{formatNumber(cnt)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

            {/* Live Table Scope Preview */}
            <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-800">
                Allowlisted Application Tables ({liveTableEntries.length})
              </summary>
              <p className="text-[11px] text-slate-600 mt-1.5 mb-2">
                Excludes <code className="font-mono">auth.*</code>, <code className="font-mono">user_profiles</code>,{' '}
                <code className="font-mono">roles</code>, <code className="font-mono">role_permissions</code>,{' '}
                <code className="font-mono">audit_logs</code>, and provider <code className="font-mono">secret_config</code>.
              </p>
              <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto font-mono text-[11px] tabular-nums">
                {liveTableEntries.map((item) => (
                  <div
                    key={item.table}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-200"
                  >
                    <span className="truncate text-slate-700">{item.table}</span>
                    <span className="font-bold text-slate-900">{formatNumber(item.rows)}</span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </AdminSectionCard>

        {/* RIGHT: SAFE RESTORE WITH DRY-RUN VALIDATION */}
        <AdminSectionCard
          className="xl:col-span-7"
          title="Safe Restore with Dry-Run Validation"
          description="Upload a previously exported .json snapshot to verify its SHA-256 signature and review row differences before restoring."
          icon={<RotateCcw className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
        >
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              id={`${fid}-upload`}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleFileUpload(e)}
              className="sr-only"
            />

            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white border border-slate-200 text-[#0C6460] shrink-0">
                  <FileJson className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {uploadedFilename || 'Select a TSL Snapshot (.json)'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Dry-run validation checks SHA-256 integrity without writing a single database row.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={validating || restoring}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {validating ? 'Validating…' : 'Upload & Dry-Run Validate'}
              </button>
            </div>

            {parseError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{parseError}</span>
              </div>
            )}

            {validation && (
              <div className="space-y-4">
                {/* Integrity Pass/Fail Banner */}
                <div
                  role="status"
                  className={`p-4 rounded-xl border space-y-2 text-xs ${
                    validation.integrity_ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-red-50 border-red-200 text-red-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                      {validation.integrity_ok ? (
                        <FileCheck2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-red-700" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {validation.integrity_ok
                        ? 'SHA-256 Integrity Confirmed — Safe to Restore'
                        : 'SHA-256 Integrity Check Failed — Restore Blocked'}
                    </span>
                    <AdminStatusPill
                      label={`Schema v${validation.schema_version}`}
                      tone={
                        validation.schema_version === validation.current_schema_version
                          ? 'emerald'
                          : 'amber'
                      }
                    />
                  </div>
                  <p className="font-mono text-[11px] break-all" translate="no">
                    Computed: {validation.sha256}
                  </p>
                  {!validation.integrity_ok && (
                    <p className="font-mono text-[11px] break-all" translate="no">
                      Expected: {validation.expected_sha256}
                    </p>
                  )}
                  <p className="tabular-nums">
                    Exported {formatDate(validation.exported_at, true)} ·{' '}
                    <strong>{formatNumber(validation.total_incoming_rows)}</strong> incoming rows
                  </p>
                </div>

                {validation.warnings.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                    <p className="font-bold">Validation Notices:</p>
                    <ul className="list-disc list-inside space-y-0.5">
                      {validation.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Side-by-Side Table Diff Search, Filter, Sort & Pagination */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-end gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="flex-1 min-w-[160px]">
                      <label htmlFor={`${fid}-diff-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Search Table Diff ({formatNumber(filteredTableDiff.length)})
                      </label>
                      <div className="relative">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <input
                          id={`${fid}-diff-search`}
                          type="search"
                          value={diffSearch}
                          onChange={(e) => {
                            setDiffSearch(e.target.value);
                            setDiffPage(1);
                          }}
                          placeholder="Filter table name…"
                          className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor={`${fid}-diff-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Delta Filter
                      </label>
                      <select
                        id={`${fid}-diff-filter`}
                        value={diffFilter}
                        onChange={(e) => {
                          setDiffFilter(e.target.value as DiffFilterOption);
                          setDiffPage(1);
                        }}
                        className="min-h-[44px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <option value="all">All Tables</option>
                        <option value="changed">Changed Only</option>
                        <option value="added">Net Increase (+)</option>
                        <option value="removed">Net Decrease (−)</option>
                        <option value="unchanged">Unchanged (0)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor={`${fid}-diff-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Sort By
                      </label>
                      <select
                        id={`${fid}-diff-sort`}
                        value={diffSort}
                        onChange={(e) => {
                          setDiffSort(e.target.value as DiffSortOption);
                          setDiffPage(1);
                        }}
                        className="min-h-[44px] px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <option value="table_asc">Table Name (A–Z)</option>
                        <option value="delta_desc">Largest Delta</option>
                        <option value="incoming_desc">Snapshot Rows (High–Low)</option>
                        <option value="current_desc">Live Rows (High–Low)</option>
                      </select>
                    </div>

                    {(diffSearch || diffFilter !== 'all' || diffSort !== 'table_asc') && (
                      <button
                        type="button"
                        onClick={() => {
                          setDiffSearch('');
                          setDiffFilter('all');
                          setDiffSort('table_asc');
                          setDiffPage(1);
                        }}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {filteredTableDiff.length === 0 ? (
                    <AdminEmptyState
                      icon={<Database className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                      title="No tables match your diff filter"
                      description="Clear the search or delta filter to view all snapshot tables."
                    />
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-xs text-left">
                        <caption className="visually-hidden">Snapshot Table Diff Summary</caption>
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                            <th scope="col" className="px-3.5 py-2.5">Table</th>
                            <th scope="col" className="px-3 py-2.5 text-right">Snapshot Rows</th>
                            <th scope="col" className="px-3 py-2.5 text-right">Current Live Rows</th>
                            <th scope="col" className="px-3.5 py-2.5 text-right">Delta</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                          {diffSlice.items.map((row) => (
                            <tr key={row.table} className="hover:bg-slate-50/80">
                              <th scope="row" className="px-3.5 py-2 font-mono font-medium text-slate-900">
                                {row.table}
                              </th>
                              <td className="px-3 py-2 text-right font-semibold text-slate-900">
                                {formatNumber(row.incoming_rows)}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-700">
                                {formatNumber(row.current_rows)}
                              </td>
                              <td className="px-3.5 py-2 text-right font-mono font-semibold">
                                <span
                                  className={
                                    row.delta > 0
                                      ? 'text-emerald-800'
                                      : row.delta < 0
                                        ? 'text-[#B45309]'
                                        : 'text-slate-500'
                                  }
                                >
                                  {row.delta > 0 ? `+${formatNumber(row.delta)}` : formatNumber(row.delta)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <AdminPaginationBar
                    totalItems={filteredTableDiff.length}
                    page={diffSlice.page}
                    pageSize={diffSlice.pageSize}
                    onPageChange={setDiffPage}
                    onPageSizeChange={setDiffPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel="tables"
                    ariaLabel="Snapshot table diff pagination"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!validation.integrity_ok || restoring}
                    onClick={() => {
                      setConfirmPhrase('');
                      setRestoreConfirmOpen(true);
                    }}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
                  >
                    <RotateCcw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Execute Chunked Restore
                  </button>
                </div>
              </div>
            )}

            {/* Post-Restore Execution Report */}
            {restoreReport && (
              <div
                role="status"
                className={`p-4 rounded-xl border space-y-3 text-xs ${
                  restoreReport.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-sm">
                    Restore Report ({formatDate(restoreReport.restored_at, true)})
                  </p>
                  <AdminStatusPill
                    label={restoreReport.ok ? 'Completed Cleanly' : `${restoreReport.errors.length} Error(s)`}
                    tone={restoreReport.ok ? 'emerald' : 'rose'}
                  />
                </div>
                <p className="tabular-nums">
                  Upserted <strong>{formatNumber(restoreReport.total_rows_restored)}</strong> rows across{' '}
                  <strong>{restoreReport.restored_tables}</strong> tables.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto bg-white/90 p-3 rounded-lg border border-slate-200 font-mono text-[11px] tabular-nums">
                  {restoreReport.results.map((r) => (
                    <div key={r.table} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-800">{r.table}</span>
                      <span
                        className={
                          r.status === 'error'
                            ? 'text-red-700 font-bold'
                            : r.status === 'ok'
                              ? 'text-emerald-800 font-bold'
                              : 'text-slate-500'
                        }
                      >
                        {r.status === 'error'
                          ? 'ERR'
                          : r.status === 'skipped'
                            ? '0'
                            : `${formatNumber(r.rows_restored)} ok`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </AdminSectionCard>
      </div>

      {/* CHRONOLOGICAL SYSTEM BACKUPS LEDGER */}
      <AdminSectionCard
        title={`Backup & Restore History Ledger (${formatNumber(filteredBackups.length)})`}
        description="Immutable record of exported snapshots, SHA-256 fingerprints, row counts, and restore timestamps."
        icon={<History className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
        padding="none"
      >
        {/* History Search, Filter & Sort Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[200px]">
            <label htmlFor={`${fid}-hist-search`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Search History
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id={`${fid}-hist-search`}
                type="search"
                value={historySearch}
                onChange={(e) => {
                  setHistorySearch(e.target.value);
                  setHistoryPage(1);
                }}
                placeholder="Label, notes, schema version, checksum…"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${fid}-hist-filter`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Restore Status
            </label>
            <select
              id={`${fid}-hist-filter`}
              value={historyFilter}
              onChange={(e) => {
                setHistoryFilter(e.target.value as HistoryFilterOption);
                setHistoryPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="all">All Snapshots</option>
              <option value="restored">Restored Before</option>
              <option value="never_restored">Exported Only</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${fid}-hist-sort`} className="block text-[11px] font-semibold text-slate-600 mb-1">
              Sort By
            </label>
            <select
              id={`${fid}-hist-sort`}
              value={historySort}
              onChange={(e) => {
                setHistorySort(e.target.value as HistorySortOption);
                setHistoryPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="created_desc">Newest Exported</option>
              <option value="created_asc">Oldest Exported</option>
              <option value="rows_desc">Most Rows</option>
              <option value="size_desc">Largest Size</option>
              <option value="label_asc">Label (A–Z)</option>
            </select>
          </div>

          {(historySearch || historyFilter !== 'all' || historySort !== 'created_desc') && (
            <button
              type="button"
              onClick={() => {
                setHistorySearch('');
                setHistoryFilter('all');
                setHistorySort('created_desc');
                setHistoryPage(1);
              }}
              className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Reset
            </button>
          )}
        </div>

        {filteredBackups.length === 0 && !loading ? (
          <AdminEmptyState
            icon={<Database className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            title={backups.length === 0 ? 'No snapshots recorded yet' : 'No snapshots match your filter'}
            description={
              backups.length === 0
                ? 'Export your first full JSON snapshot above to populate the continuity ledger.'
                : 'Clear the history search or status filter to view all recorded snapshots.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <caption className="visually-hidden">Backup and Restore History Ledger</caption>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th scope="col" className="px-4 py-3">Snapshot Label</th>
                  <th scope="col" className="px-3 py-3">Schema</th>
                  <th scope="col" className="px-3 py-3 text-right">Rows</th>
                  <th scope="col" className="px-3 py-3 text-right">Size</th>
                  <th scope="col" className="px-3 py-3">SHA-256 Checksum</th>
                  <th scope="col" className="px-3 py-3">Exported</th>
                  <th scope="col" className="px-4 py-3">Last Restored</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                {historySlice.items.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <th scope="row" className="px-4 py-3 font-semibold text-slate-900">
                      <p>{row.label}</p>
                      {row.notes && (
                        <p className="text-[11px] font-normal text-slate-600 truncate max-w-xs">
                          {row.notes}
                        </p>
                      )}
                    </th>
                    <td className="px-3 py-3">
                      <AdminStatusPill label={`v${row.schema_version}`} tone="teal" />
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-900">
                      {formatNumber(row.total_rows)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {formatBytes(row.byte_size)}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-700" translate="no">
                      {row.sha256_hash.slice(0, 16)}…
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {formatDate(row.created_at, true)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {row.restored_at ? (
                        <AdminStatusPill label={formatDate(row.restored_at, true)} tone="emerald" />
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPaginationBar
          totalItems={filteredBackups.length}
          page={historySlice.page}
          pageSize={historySlice.pageSize}
          onPageChange={setHistoryPage}
          onPageSizeChange={setHistoryPageSize}
          pageSizeOptions={[10, 25, 50, 100]}
          itemLabel="snapshots"
          ariaLabel="Backup and restore history pagination"
          className="border-0 border-t border-slate-200 rounded-none shadow-none bg-slate-50/50"
        />
      </AdminSectionCard>

      {/* RESTORE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={restoreConfirmOpen}
        onClose={() => setRestoreConfirmOpen(false)}
        onConfirm={handleExecuteRestore}
        busy={restoring}
        variant="warning"
        confirmDisabled={
          !validation?.integrity_ok || confirmPhrase.trim().toUpperCase() !== 'RESTORE'
        }
        title="Confirm Snapshot Restore"
        message={`Upsert ${formatNumber(validation?.total_incoming_rows ?? 0)} rows across allowlisted tables from "${uploadedFilename}"? Staff accounts, RBAC roles, and provider API secrets remain untouched.`}
        confirmLabel="Execute Restore"
      >
        <div className="space-y-2 pt-1">
          <label
            htmlFor={`${fid}-confirm-phrase`}
            className="block text-xs font-semibold text-slate-700"
          >
            Type <code className="font-mono font-bold text-[#92400E]">RESTORE</code> to unlock execution:
          </label>
          <input
            id={`${fid}-confirm-phrase`}
            type="text"
            autoComplete="off"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder="RESTORE"
            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

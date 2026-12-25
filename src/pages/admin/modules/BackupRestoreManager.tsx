import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileJson,
  HardDrive,
  History,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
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
  asRecord,
  callAdminApi,
  formatDate,
  formatNumber,
} from '../../../components/admin/adminUtils';

type BackupRow = TableRow<'system_backups'>;
type DiffFilterOption = 'all' | 'changed' | 'added' | 'removed' | 'unchanged';
type DiffSortOption = 'table_asc' | 'delta_desc' | 'incoming_desc' | 'current_desc';
type HistoryFilterOption = 'all' | 'restored' | 'never_restored';
type HistorySortOption = 'created_desc' | 'created_asc' | 'rows_desc' | 'size_desc' | 'label_asc';
type OffsiteProviderKey = 'r2' | 's3' | 's3_compatible';
type OffsiteScheduleKey = 'weekly' | 'manual';

const DEFAULT_SCHEMA_VERSION = '021';
const EXPECTED_ALLOWLIST_TABLES = 38;
const MIN_PASSPHRASE_LENGTH = 8;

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

interface EncryptedSnapshotEnvelope {
  format?: string;
  version?: number | string;
  encrypted?: boolean;
  cipher?: string;
  algorithm?: string;
  kdf?: string;
  iterations?: number;
  salt?: string;
  iv?: string;
  auth_tag?: string;
  tag?: string;
  ciphertext?: string;
  sha256?: string;
  exported_at?: string;
  schema_version?: string;
  label?: string;
  table_counts?: Record<string, number>;
  total_rows?: number;
  [key: string]: unknown;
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

interface OffsiteBackupConfigState {
  enabled: boolean;
  provider: OffsiteProviderKey;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  schedule: OffsiteScheduleKey;
  encrypt_snapshots: boolean;
  last_pushed_at: string | null;
  last_object_key: string | null;
  last_status: string | null;
}

interface OffsiteSecretStatus {
  access_key_id: boolean;
  secret_access_key: boolean;
  backup_passphrase: boolean;
  previews: {
    access_key_id?: string | null;
    secret_access_key?: string | null;
    backup_passphrase?: string | null;
  };
}

interface OffsiteActionFeedback {
  kind: 'test' | 'push';
  ok: boolean;
  message: string;
  detail?: string | null;
  timestamp: string;
}

const DEFAULT_OFFSITE_CONFIG: OffsiteBackupConfigState = {
  enabled: false,
  provider: 'r2',
  endpoint: '',
  region: 'auto',
  bucket: '',
  prefix: 'tsl-backups/',
  schedule: 'weekly',
  encrypt_snapshots: true,
  last_pushed_at: null,
  last_object_key: null,
  last_status: null,
};

function formatBytes(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function isEncryptedEnvelopeObject(obj: unknown): obj is EncryptedSnapshotEnvelope {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const rec = obj as Record<string, unknown>;
  if (rec.format === 'tsl-encrypted-backup-v1') return true;
  if (rec.encrypted === true) return true;
  if (typeof rec.ciphertext === 'string' && typeof rec.iv === 'string') return true;
  if (typeof rec.cipher === 'string' && rec.cipher.toLowerCase().includes('aes-256-gcm')) {
    return true;
  }
  if (typeof rec.algorithm === 'string' && rec.algorithm.toLowerCase().includes('aes-256-gcm')) {
    return true;
  }
  if (typeof rec.format === 'string' && rec.format.toLowerCase().includes('enc')) {
    return true;
  }
  return false;
}

function parseOffsiteProvider(raw: unknown): OffsiteProviderKey {
  if (raw === 's3' || raw === 's3_compatible' || raw === 'r2') return raw;
  return 'r2';
}

function normalizeOffsiteConfig(raw: unknown): OffsiteBackupConfigState {
  const rec = asRecord(raw);
  const provider = parseOffsiteProvider(rec.provider);
  const regionRaw = typeof rec.region === 'string' ? rec.region.trim() : '';
  return {
    enabled: Boolean(rec.enabled),
    provider,
    endpoint: typeof rec.endpoint === 'string' ? rec.endpoint : '',
    region: regionRaw || (provider === 'r2' ? 'auto' : ''),
    bucket: typeof rec.bucket === 'string' ? rec.bucket : '',
    prefix: typeof rec.prefix === 'string' && rec.prefix.trim() ? rec.prefix : 'tsl-backups/',
    schedule: rec.schedule === 'manual' ? 'manual' : 'weekly',
    encrypt_snapshots: rec.encrypt_snapshots !== false,
    last_pushed_at: typeof rec.last_pushed_at === 'string' ? rec.last_pushed_at : null,
    last_object_key: typeof rec.last_object_key === 'string' ? rec.last_object_key : null,
    last_status: typeof rec.last_status === 'string' ? rec.last_status : null,
  };
}

function parseSecretStatus(data: Record<string, unknown>): OffsiteSecretStatus {
  const configuredKeys = Array.isArray(data.configured_secrets)
    ? data.configured_secrets.map((v) => String(v))
    : Array.isArray(data.configured_keys)
      ? data.configured_keys.map((v) => String(v))
      : [];
  const secretsObj = asRecord(
    data.secrets_configured ??
      data.secrets_status ??
      data.secrets ??
      data.secret_status ??
      data.credentials_status
  );
  const previewsObj = asRecord(
    data.masked ?? data.secret_previews ?? data.previews ?? secretsObj.previews
  );

  const readPreview = (key: string): string | null => {
    const val = previewsObj[key];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  };

  return {
    access_key_id: Boolean(
      secretsObj.access_key_id ??
        data.has_access_key_id ??
        data.access_key_configured ??
        secretsObj.has_access_key_id ??
        readPreview('access_key_id') ??
        configuredKeys.includes('access_key_id')
    ),
    secret_access_key: Boolean(
      secretsObj.secret_access_key ??
        data.has_secret_access_key ??
        data.secret_key_configured ??
        secretsObj.has_secret_access_key ??
        readPreview('secret_access_key') ??
        configuredKeys.includes('secret_access_key')
    ),
    backup_passphrase: Boolean(
      (secretsObj.backup_passphrase ??
        data.has_backup_passphrase ??
        data.has_encryption_passphrase ??
        data.passphrase_configured ??
        secretsObj.has_backup_passphrase ??
        secretsObj.encryption_passphrase ??
        secretsObj.passphrase ??
        readPreview('backup_passphrase')) ||
        configuredKeys.includes('backup_passphrase') ||
        configuredKeys.includes('encryption_passphrase') ||
        configuredKeys.includes('passphrase')
    ),
    previews: {
      access_key_id: readPreview('access_key_id'),
      secret_access_key: readPreview('secret_access_key'),
      backup_passphrase: readPreview('backup_passphrase'),
    },
  };
}

function getProviderLabel(provider: OffsiteProviderKey): string {
  switch (provider) {
    case 's3':
      return 'AWS S3';
    case 's3_compatible':
      return 'S3-Compatible';
    case 'r2':
    default:
      return 'Cloudflare R2';
  }
}

function getOffsiteStatusTone(status: string | null): 'emerald' | 'rose' | 'amber' | 'slate' {
  if (!status) return 'slate';
  const s = status.toLowerCase();
  if (
    s.includes('uploaded') ||
    s.includes('ok') ||
    s.includes('success') ||
    s.includes('completed') ||
    s.includes('pushed')
  ) {
    return 'emerald';
  }
  if (s.includes('fail') || s.includes('error')) return 'rose';
  return 'amber';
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

  // Export state (supports plain .json and AES-256-GCM .tslbackup.enc)
  const [exportLabel, setExportLabel] = useState('');
  const [exportNotes, setExportNotes] = useState('');
  const [encryptExport, setEncryptExport] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [exportPassphraseConfirm, setExportPassphraseConfirm] = useState('');
  const [showExportPassphrase, setShowExportPassphrase] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{
    filename: string;
    byte_size: number;
    encrypted: boolean;
    sha256: string;
    total_rows: number;
    table_counts?: Record<string, number>;
    rawContent: string;
    mimeType: string;
  } | null>(null);

  // Restore / Dry-run validation state (supports .json and .tslbackup.enc)
  const [uploadedFilename, setUploadedFilename] = useState('');
  const [uploadedSnapshot, setUploadedSnapshot] = useState<SnapshotEnvelope | null>(null);
  const [uploadedEncryptedPayload, setUploadedEncryptedPayload] =
    useState<EncryptedSnapshotEnvelope | null>(null);
  const [isUploadedEncrypted, setIsUploadedEncrypted] = useState(false);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [showRestorePassphrase, setShowRestorePassphrase] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<ValidateResponse | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreReport, setRestoreReport] = useState<RestoreReport | null>(null);

  // Off-Site Encrypted S3 / Cloudflare R2 Backups state
  const [offsiteLoading, setOffsiteLoading] = useState(true);
  const [offsiteConfig, setOffsiteConfig] = useState<OffsiteBackupConfigState>(
    DEFAULT_OFFSITE_CONFIG
  );
  const [offsiteSecretsSaved, setOffsiteSecretsSaved] = useState<OffsiteSecretStatus>({
    access_key_id: false,
    secret_access_key: false,
    backup_passphrase: false,
    previews: {},
  });
  const [offsiteAccessKeyDraft, setOffsiteAccessKeyDraft] = useState('');
  const [offsiteSecretKeyDraft, setOffsiteSecretKeyDraft] = useState('');
  const [offsitePassphraseDraft, setOffsitePassphraseDraft] = useState('');
  const [showOffsiteAccessKey, setShowOffsiteAccessKey] = useState(false);
  const [showOffsiteSecretKey, setShowOffsiteSecretKey] = useState(false);
  const [showOffsitePassphrase, setShowOffsitePassphrase] = useState(false);
  const [savingOffsite, setSavingOffsite] = useState(false);
  const [testingOffsite, setTestingOffsite] = useState(false);
  const [pushingOffsite, setPushingOffsite] = useState(false);
  const [offsiteFeedback, setOffsiteFeedback] = useState<OffsiteActionFeedback | null>(null);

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
      setAllowlistedTables(
        Array.isArray(res.data.allowlisted_tables) ? res.data.allowlisted_tables : []
      );
      setLiveTableCounts((res.data.live_table_counts as Record<string, number>) ?? {});
      setTotalLiveRows(Number(res.data.total_live_rows ?? 0));
      setBackups(Array.isArray(res.data.backups) ? (res.data.backups as BackupRow[]) : []);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, notify]);

  const loadOffsiteConfig = useCallback(async () => {
    if (!isSuperAdmin) {
      setOffsiteLoading(false);
      return;
    }
    setOffsiteLoading(true);
    try {
      const res = await callAdminApi<Record<string, unknown>>('/api/backup-restore', {
        action: 'get_offsite_config',
      });

      if (res.ok && res.data) {
        const rawConfig = res.data.config ?? res.data.offsite_backup_config ?? res.data;
        setOffsiteConfig(normalizeOffsiteConfig(rawConfig));
        setOffsiteSecretsSaved(parseSecretStatus(res.data));
        return;
      }

      // Graceful fallback reading site_settings.offsite_backup_config directly
      const { data: settingsData, error: fallbackErr } = await supabase
        .from('site_settings')
        .select('offsite_backup_config')
        .limit(1)
        .maybeSingle();

      if (!fallbackErr && settingsData?.offsite_backup_config) {
        setOffsiteConfig(normalizeOffsiteConfig(settingsData.offsite_backup_config));
      }
    } finally {
      setOffsiteLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadList();
    void loadOffsiteConfig();
  }, [loadList, loadOffsiteConfig]);

  const triggerTextDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportPassphraseTooShort =
    encryptExport && exportPassphrase.length < MIN_PASSPHRASE_LENGTH;
  const exportPassphraseMismatch =
    encryptExport &&
    exportPassphraseConfirm.length > 0 &&
    exportPassphrase !== exportPassphraseConfirm;
  const canSubmitExport =
    !exporting &&
    (!encryptExport ||
      (exportPassphrase.length >= MIN_PASSPHRASE_LENGTH &&
        exportPassphrase === exportPassphraseConfirm));

  const handleExportSnapshot = async () => {
    if (!isSuperAdmin) {
      notify('error', 'Only Super Administrators may export database snapshots.');
      return;
    }
    if (encryptExport) {
      if (exportPassphrase.length < MIN_PASSPHRASE_LENGTH) {
        notify(
          'error',
          `Encryption passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
        );
        return;
      }
      if (exportPassphrase !== exportPassphraseConfirm) {
        notify('error', 'Encryption passphrase confirmation does not match.');
        return;
      }
    }

    setExporting(true);
    try {
      const payload: Record<string, unknown> = {
        action: 'export',
        label: exportLabel.trim() || undefined,
        notes: exportNotes.trim() || null,
      };
      if (encryptExport) {
        payload.encrypt = true;
        payload.passphrase = exportPassphrase;
      }

      const res = await callAdminApi<
        Record<string, unknown> & {
          backup?: BackupRow;
          byte_size?: number;
          encrypted?: boolean;
          filename?: string;
          snapshot?: SnapshotEnvelope;
          encrypted_envelope?: EncryptedSnapshotEnvelope | string;
          encrypted_snapshot?: EncryptedSnapshotEnvelope | string;
          encrypted_payload?: EncryptedSnapshotEnvelope | string;
          sha256?: string;
          total_rows?: number;
          table_counts?: Record<string, number>;
        }
      >('/api/backup-restore', payload);

      if (!res.ok || !res.data) {
        notify('error', res.error || 'Snapshot export failed.');
        return;
      }

      const data = res.data;
      const encSource =
        data.encrypted_envelope ??
        data.encrypted_snapshot ??
        data.encrypted_payload ??
        (isEncryptedEnvelopeObject(data.snapshot) ? data.snapshot : undefined);
      const isEncResult = Boolean(encryptExport || data.encrypted || encSource);

      const exportedStamp = String(
        data.snapshot?.exported_at ??
          (typeof encSource === 'object' && encSource ? encSource.exported_at : undefined) ??
          data.backup?.created_at ??
          new Date().toISOString()
      )
        .replace(/[:.]/g, '-')
        .slice(0, 19);

      if (isEncResult) {
        if (!encSource) {
          notify('error', 'Encrypted snapshot payload was missing from server response.');
          return;
        }
        const rawContent =
          typeof encSource === 'string'
            ? encSource
            : JSON.stringify(encSource, null, 2);
        const filename =
          typeof data.filename === 'string' && data.filename.trim()
            ? data.filename.trim()
            : `tsl-snapshot-${exportedStamp}.tslbackup.enc`;
        const mimeType = 'application/octet-stream';
        triggerTextDownload(rawContent, filename, mimeType);

        const sha = String(
          data.sha256 ??
            data.backup?.sha256_hash ??
            (typeof encSource === 'object' && encSource ? encSource.sha256 : '') ??
            ''
        );
        const totalRows = Number(
          data.total_rows ??
            data.backup?.total_rows ??
            (typeof encSource === 'object' && encSource ? encSource.total_rows : 0) ??
            0
        );
        const tableCounts =
          data.table_counts ??
          (data.backup?.table_counts as Record<string, number> | undefined) ??
          (typeof encSource === 'object' && encSource ? encSource.table_counts : undefined);
        const byteSize = Number(
          data.byte_size ?? data.backup?.byte_size ?? new Blob([rawContent]).size
        );

        setLastExport({
          filename,
          byte_size: byteSize,
          encrypted: true,
          sha256: sha,
          total_rows: totalRows,
          table_counts: tableCounts,
          rawContent,
          mimeType,
        });
        setExportLabel('');
        setExportNotes('');
        setExportPassphrase('');
        setExportPassphraseConfirm('');
        setShowExportPassphrase(false);
        notify(
          'success',
          `Exported AES-256-GCM encrypted archive (${formatNumber(totalRows)} rows, ${formatBytes(byteSize)}).`
        );
        await loadList();
        return;
      }

      if (!data.snapshot) {
        notify('error', 'Snapshot export response did not include snapshot data.');
        return;
      }

      const snapshot = data.snapshot;
      const rawContent = JSON.stringify(snapshot, null, 2);
      const filename =
        typeof data.filename === 'string' && data.filename.trim()
          ? data.filename.trim()
          : `tsl-snapshot-${exportedStamp}.json`;
      const mimeType = 'application/json;charset=utf-8';
      triggerTextDownload(rawContent, filename, mimeType);

      setLastExport({
        filename,
        byte_size: Number(data.byte_size ?? new Blob([rawContent]).size),
        encrypted: false,
        sha256: snapshot.sha256,
        total_rows: Number(snapshot.total_rows ?? 0),
        table_counts: snapshot.table_counts,
        rawContent,
        mimeType,
      });
      setExportLabel('');
      setExportNotes('');
      notify(
        'success',
        `Exported ${formatNumber(snapshot.total_rows ?? 0)} rows (${formatBytes(data.byte_size)}) with SHA-256 checksum.`
      );
      await loadList();
    } finally {
      setExporting(false);
    }
  };

  const runDryRunValidation = async (params: {
    snapshot?: SnapshotEnvelope;
    encryptedPayload?: EncryptedSnapshotEnvelope;
    passphrase?: string;
  }) => {
    setParseError(null);
    setValidation(null);
    setRestoreReport(null);
    setValidating(true);

    try {
      const requestBody: Record<string, unknown> = params.encryptedPayload
        ? {
            action: 'validate',
            encrypted_envelope: params.encryptedPayload,
            passphrase: params.passphrase ?? '',
          }
        : {
            action: 'validate',
            snapshot: params.snapshot,
          };

      const res = await callAdminApi<Record<string, unknown> & ValidateResponse>(
        '/api/backup-restore',
        requestBody
      );

      if (!res.ok || !res.data) {
        const errMsg = res.error || 'Dry-run validation failed.';
        setParseError(errMsg);
        notify('error', errMsg);
        return;
      }

      const valData = res.data as unknown as ValidateResponse;
      setValidation(valData);
      setDiffPage(1);
      if (valData.integrity_ok) {
        notify(
          'success',
          params.encryptedPayload
            ? 'Encrypted snapshot decrypted and SHA-256 checksum confirmed. Review table diff before restoring.'
            : 'SHA-256 cryptographic checksum confirmed. Review table diff before restoring.'
        );
      } else {
        notify('error', 'SHA-256 integrity mismatch detected. Restore is blocked.');
      }
    } finally {
      setValidating(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setValidation(null);
    setRestoreReport(null);
    setUploadedSnapshot(null);
    setUploadedEncryptedPayload(null);
    setIsUploadedEncrypted(false);
    setRestorePassphrase('');
    setShowRestorePassphrase(false);
    setUploadedFilename(file.name);

    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Snapshot exceeds the 20 MB upload ceiling.');
      }
      const rawText = await file.text();
      const hasEncExtension =
        /\.tslbackup\.enc$/i.test(file.name) || /\.enc$/i.test(file.name);

      let parsed: unknown = null;
      let jsonParsedOk = false;
      try {
        parsed = JSON.parse(rawText);
        jsonParsedOk = true;
      } catch {
        jsonParsedOk = false;
      }

      if (hasEncExtension || (jsonParsedOk && isEncryptedEnvelopeObject(parsed))) {
        if (!jsonParsedOk || !isEncryptedEnvelopeObject(parsed)) {
          throw new Error(
            'Invalid encrypted archive structure. Expected a TSL AES-256-GCM .tslbackup.enc envelope.'
          );
        }
        setIsUploadedEncrypted(true);
        setUploadedEncryptedPayload(parsed);
        notify(
          'info',
          'Encrypted snapshot detected. Enter the decryption passphrase to run dry-run validation.'
        );
        return;
      }

      if (!jsonParsedOk || !parsed || typeof parsed !== 'object') {
        throw new Error(
          'Unable to parse file. Upload a valid TSL .json or AES-256-GCM .tslbackup.enc snapshot.'
        );
      }

      const plainSnapshot = parsed as SnapshotEnvelope;
      if (!plainSnapshot.data || !plainSnapshot.sha256) {
        throw new Error(
          'Invalid snapshot JSON structure. Expected schema_version, exported_at, sha256, and data keys.'
        );
      }

      setUploadedSnapshot(plainSnapshot);
      await runDryRunValidation({ snapshot: plainSnapshot });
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

  const handleValidateEncrypted = async () => {
    if (!uploadedEncryptedPayload) return;
    if (!restorePassphrase.trim()) {
      setParseError('Enter the decryption passphrase to validate this encrypted snapshot.');
      return;
    }
    await runDryRunValidation({
      encryptedPayload: uploadedEncryptedPayload,
      passphrase: restorePassphrase,
    });
  };

  const handleExecuteRestore = async () => {
    if (!isSuperAdmin || !validation?.integrity_ok) return;
    if (!isUploadedEncrypted && !uploadedSnapshot) return;
    if (isUploadedEncrypted && (!uploadedEncryptedPayload || !restorePassphrase.trim())) return;

    setRestoring(true);
    try {
      const requestBody: Record<string, unknown> = isUploadedEncrypted
        ? {
            action: 'restore',
            encrypted_envelope: uploadedEncryptedPayload,
            passphrase: restorePassphrase,
            confirm_restore: true,
          }
        : {
            action: 'restore',
            snapshot: uploadedSnapshot,
            confirm_restore: true,
          };

      const res = await callAdminApi<Record<string, unknown> & RestoreReport>(
        '/api/backup-restore',
        requestBody
      );

      if (!res.data) {
        notify('error', res.error || 'Restore request failed.');
        return;
      }

      const report = res.data as unknown as RestoreReport;
      setRestoreReport(report);
      setRestoreConfirmOpen(false);
      setConfirmPhrase('');
      setRestorePassphrase('');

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

  // --- Off-Site S3 / Cloudflare R2 Backup Actions ---
  const handleSaveOffsiteConfig = async () => {
    if (!isSuperAdmin) {
      notify('error', 'Only Super Administrators may update off-site backup settings.');
      return;
    }
    if (
      offsitePassphraseDraft.trim().length > 0 &&
      offsitePassphraseDraft.trim().length < MIN_PASSPHRASE_LENGTH
    ) {
      notify(
        'error',
        `Off-site encryption passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`
      );
      return;
    }

    setSavingOffsite(true);
    try {
      const secrets: Record<string, string> = {};
      if (offsiteAccessKeyDraft.trim()) {
        secrets.access_key_id = offsiteAccessKeyDraft.trim();
      }
      if (offsiteSecretKeyDraft.trim()) {
        secrets.secret_access_key = offsiteSecretKeyDraft.trim();
      }
      if (offsitePassphraseDraft.trim()) {
        secrets.backup_passphrase = offsitePassphraseDraft.trim();
      }

      const payload: Record<string, unknown> = {
        action: 'save_offsite_config',
        config: {
          enabled: offsiteConfig.enabled,
          provider: offsiteConfig.provider,
          endpoint: offsiteConfig.endpoint.trim(),
          region:
            offsiteConfig.region.trim() || (offsiteConfig.provider === 'r2' ? 'auto' : ''),
          bucket: offsiteConfig.bucket.trim(),
          prefix: offsiteConfig.prefix.trim() || 'tsl-backups/',
          schedule: offsiteConfig.schedule,
          encrypt_snapshots: offsiteConfig.encrypt_snapshots,
        },
        ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
      };

      const res = await callAdminApi<Record<string, unknown>>('/api/backup-restore', payload);

      if (!res.ok) {
        notify('error', res.error || 'Unable to save off-site S3 / R2 backup configuration.');
        return;
      }

      setOffsiteAccessKeyDraft('');
      setOffsiteSecretKeyDraft('');
      setOffsitePassphraseDraft('');
      setShowOffsiteAccessKey(false);
      setShowOffsiteSecretKey(false);
      setShowOffsitePassphrase(false);

      if (res.data) {
        const rawConfig = res.data.config ?? res.data.offsite_backup_config;
        if (rawConfig) {
          setOffsiteConfig(normalizeOffsiteConfig(rawConfig));
        }
        setOffsiteSecretsSaved(parseSecretStatus(res.data));
      }
      notify('success', 'Off-site encrypted backup configuration saved.');
      await loadOffsiteConfig();
    } finally {
      setSavingOffsite(false);
    }
  };

  const handleTestOffsiteConnection = async () => {
    if (!isSuperAdmin) return;
    setTestingOffsite(true);
    try {
      const testPayload: Record<string, unknown> = {
        action: 'test_offsite_connection',
        ...(offsiteConfig.endpoint.trim() ? { endpoint: offsiteConfig.endpoint.trim() } : {}),
        ...(offsiteConfig.region.trim() ? { region: offsiteConfig.region.trim() } : {}),
        ...(offsiteConfig.bucket.trim() ? { bucket: offsiteConfig.bucket.trim() } : {}),
        ...(offsiteAccessKeyDraft.trim() ? { access_key_id: offsiteAccessKeyDraft.trim() } : {}),
        ...(offsiteSecretKeyDraft.trim()
          ? { secret_access_key: offsiteSecretKeyDraft.trim() }
          : {}),
      };
      const res = await callAdminApi<Record<string, unknown>>('/api/backup-restore', testPayload);
      const timestamp = new Date().toISOString();
      const statusCode =
        typeof res.data?.status_code === 'number'
          ? res.data.status_code
          : typeof res.data?.http_status === 'number'
            ? res.data.http_status
            : null;
      const latencyMs =
        typeof res.data?.latency_ms === 'number' ? res.data.latency_ms : null;
      const detailParts: string[] = [];
      if (statusCode !== null && statusCode > 0) detailParts.push(`HTTP ${statusCode}`);
      if (latencyMs !== null && latencyMs >= 0) detailParts.push(`${latencyMs} ms`);
      const detail = detailParts.length > 0 ? detailParts.join(' · ') : null;

      if (res.ok) {
        const msg = String(
          res.data?.message ??
            `Connected to ${getProviderLabel(offsiteConfig.provider)} bucket "${offsiteConfig.bucket || 'configured bucket'}".`
        );
        setOffsiteFeedback({
          kind: 'test',
          ok: true,
          message: msg,
          detail,
          timestamp,
        });
        notify('success', msg);
      } else {
        const errMsg = String(
          res.data?.message ?? res.error ?? 'S3 / R2 connection test failed.'
        );
        setOffsiteFeedback({
          kind: 'test',
          ok: false,
          message: errMsg,
          detail,
          timestamp,
        });
        notify('error', errMsg);
      }
    } finally {
      setTestingOffsite(false);
    }
  };

  const handlePushOffsiteBackup = async () => {
    if (!isSuperAdmin) return;
    setPushingOffsite(true);
    try {
      const pushPayload: Record<string, unknown> = {
        action: 'push_offsite_backup',
        ...(offsitePassphraseDraft.trim() ? { passphrase: offsitePassphraseDraft.trim() } : {}),
      };
      const res = await callAdminApi<Record<string, unknown>>('/api/backup-restore', pushPayload);
      const timestamp = new Date().toISOString();
      if (res.ok && res.data) {
        if (res.data.config) {
          setOffsiteConfig(normalizeOffsiteConfig(res.data.config));
        }
        const objectKey = String(res.data.object_key ?? res.data.last_object_key ?? '');
        const byteSize = Number(res.data.byte_size ?? 0);
        const latencyMs =
          typeof res.data.latency_ms === 'number' ? res.data.latency_ms : null;
        const msg = String(
          res.data.message ??
            `Encrypted backup uploaded${objectKey ? ` to ${objectKey}` : ''}${byteSize > 0 ? ` (${formatBytes(byteSize)})` : ''}.`
        );
        const detailParts: string[] = [];
        if (objectKey) detailParts.push(`Object key: ${objectKey}`);
        if (latencyMs !== null && latencyMs >= 0) detailParts.push(`${latencyMs} ms`);
        setOffsiteFeedback({
          kind: 'push',
          ok: true,
          message: msg,
          detail: detailParts.length > 0 ? detailParts.join(' · ') : null,
          timestamp,
        });
        notify('success', msg);
        await Promise.all([loadOffsiteConfig(), loadList()]);
      } else {
        if (res.data?.config) {
          setOffsiteConfig(normalizeOffsiteConfig(res.data.config));
        }
        const errMsg = String(
          res.data?.message ?? res.error ?? 'Off-site encrypted backup upload failed.'
        );
        setOffsiteFeedback({
          kind: 'push',
          ok: false,
          message: errMsg,
          timestamp,
        });
        notify('error', errMsg);
        await loadOffsiteConfig();
      }
    } finally {
      setPushingOffsite(false);
    }
  };

  const liveTableEntries = useMemo(() => {
    return allowlistedTables.map((table) => ({
      table,
      rows: liveTableCounts[table] ?? 0,
    }));
  }, [allowlistedTables, liveTableCounts]);

  const protectedTableCount = allowlistedTables.length || EXPECTED_ALLOWLIST_TABLES;
  const offsiteBusy = savingOffsite || testingOffsite || pushingOffsite;
  const offsiteConfiguredForPush =
    Boolean(offsiteConfig.endpoint.trim()) &&
    Boolean(offsiteConfig.bucket.trim()) &&
    offsiteSecretsSaved.access_key_id &&
    offsiteSecretsSaved.secret_access_key;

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
          Database snapshot export, encrypted off-site backups, and integrity restore operations are
          strictly restricted to Super Administrators and validated server-side by staff role.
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
        description={`Export SHA-256 signed JSON or AES-256-GCM encrypted snapshots across ${protectedTableCount} allowlisted application tables, sync encrypted archives to S3 / Cloudflare R2, and run dry-run validation before executing chunked FK-ordered upserts.`}
        badge={<AdminStatusPill label={`Schema v${schemaVersion}`} tone="forest" />}
        actions={
          <button
            type="button"
            disabled={loading || offsiteLoading}
            onClick={() => {
              void loadList();
              void loadOffsiteConfig();
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading || offsiteLoading ? 'motion-safe:animate-spin' : ''}`}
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
          hint={
            backups[0]
              ? `Latest: ${formatDate(backups[0].created_at, true)}`
              : 'No snapshots yet'
          }
          icon={<History className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Off-Site S3 / R2 Vault"
          value={offsiteConfig.enabled ? getProviderLabel(offsiteConfig.provider) : 'Standby'}
          hint={
            offsiteConfig.last_pushed_at
              ? `Last push: ${formatDate(offsiteConfig.last_pushed_at, true)}`
              : 'auth.*, roles & API secrets never overwritten'
          }
          icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={offsiteConfig.enabled ? 'emerald' : 'slate'}
          loading={offsiteLoading}
        />
      </AdminKpiGrid>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: ONE-CLICK FULL SNAPSHOT EXPORT (PLAIN .JSON OR AES-256-GCM .TSLBACKUP.ENC) */}
        <AdminSectionCard
          className="xl:col-span-5"
          title="Export Full Snapshot (.json / .tslbackup.enc)"
          description="Generates a canonical, SHA-256 fingerprinted JSON or AES-256-GCM encrypted backup logged in system_backups and audit_logs."
          icon={<Download className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
        >
          <div className="space-y-4">
            <div>
              <label
                htmlFor={`${fid}-blabel`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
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
              <label
                htmlFor={`${fid}-bnotes`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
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

            {/* AES-256-GCM Encryption Toggle & Passphrase */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={encryptExport}
                    onChange={(e) => {
                      setEncryptExport(e.target.checked);
                      if (!e.target.checked) {
                        setExportPassphrase('');
                        setExportPassphraseConfirm('');
                        setShowExportPassphrase(false);
                      }
                    }}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  <Lock className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Encrypt Snapshot (AES-256-GCM)</span>
                </label>
                <AdminStatusPill
                  label={encryptExport ? '.tslbackup.enc' : 'Plain .json'}
                  tone={encryptExport ? 'forest' : 'slate'}
                />
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Encrypts snapshot data server-side using AES-256-GCM with PBKDF2-SHA256 key
                derivation before download. Store the passphrase in your password vault; lost
                passphrases cannot be recovered.
              </p>

              {encryptExport && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor={`${fid}-exp-pass`}
                        className="text-xs font-semibold text-slate-700"
                      >
                        Encryption Passphrase
                      </label>
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          exportPassphrase.length >= MIN_PASSPHRASE_LENGTH
                            ? 'text-emerald-800'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {exportPassphrase.length >= MIN_PASSPHRASE_LENGTH
                          ? 'Length OK'
                          : `${exportPassphrase.length}/${MIN_PASSPHRASE_LENGTH} min chars`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id={`${fid}-exp-pass`}
                        type={showExportPassphrase ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={exportPassphrase}
                        onChange={(e) => setExportPassphrase(e.target.value)}
                        aria-invalid={exportPassphrase.length > 0 && exportPassphraseTooShort}
                        placeholder="Enter at least 8 characters (12+ recommended)…"
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowExportPassphrase((v) => !v)}
                        aria-label={
                          showExportPassphrase
                            ? 'Hide encryption passphrase'
                            : 'Show encryption passphrase'
                        }
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {showExportPassphrase ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-exp-pass-confirm`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Confirm Passphrase
                    </label>
                    <input
                      id={`${fid}-exp-pass-confirm`}
                      type={showExportPassphrase ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={exportPassphraseConfirm}
                      onChange={(e) => setExportPassphraseConfirm(e.target.value)}
                      aria-invalid={exportPassphraseMismatch}
                      placeholder="Re-enter encryption passphrase…"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                    {exportPassphraseMismatch && (
                      <p className="text-[11px] font-semibold text-red-700 mt-1" role="alert">
                        Passphrase confirmation does not match.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!canSubmitExport}
              onClick={() => void handleExportSnapshot()}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              {exporting ? (
                <Loader2
                  className="w-4 h-4 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : encryptExport ? (
                <Lock className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              {exporting
                ? encryptExport
                  ? 'Building & Encrypting Snapshot…'
                  : 'Building & Signing Snapshot…'
                : encryptExport
                  ? 'Export Encrypted Snapshot (.tslbackup.enc)'
                  : 'Export Full Snapshot (.json)'}
            </button>

            {lastExport && (
              <div
                role="status"
                className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {lastExport.encrypted
                      ? 'Encrypted Snapshot Signed & Downloaded'
                      : 'Snapshot Signed & Downloaded'}
                  </span>
                  <div className="flex items-center gap-2">
                    {lastExport.encrypted && (
                      <AdminStatusPill label="AES-256-GCM" tone="forest" />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        triggerTextDownload(
                          lastExport.rawContent,
                          lastExport.filename,
                          lastExport.mimeType
                        )
                      }
                      className="inline-flex items-center min-h-[44px] px-2 font-semibold text-[#0C6460] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      Re-download
                    </button>
                  </div>
                </div>
                {lastExport.sha256 && (
                  <p className="font-mono text-[11px] text-emerald-900 break-all" translate="no">
                    SHA-256: {lastExport.sha256}
                  </p>
                )}
                <div className="flex flex-wrap gap-3 text-emerald-900 tabular-nums">
                  <span>
                    <strong>File:</strong> <code className="font-mono">{lastExport.filename}</code>
                  </span>
                  <span>
                    <strong>Rows:</strong> {formatNumber(lastExport.total_rows)}
                  </span>
                  <span>
                    <strong>Size:</strong> {formatBytes(lastExport.byte_size)}
                  </span>
                  {lastExport.table_counts && (
                    <span>
                      <strong>Tables:</strong> {Object.keys(lastExport.table_counts).length}
                    </span>
                  )}
                </div>
                {lastExport.table_counts && (
                  <details className="pt-1">
                    <summary className="cursor-pointer font-semibold text-emerald-950">
                      View per-table row breakdown
                    </summary>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto bg-white/80 p-2.5 rounded-lg border border-emerald-200 font-mono text-[11px] tabular-nums">
                      {Object.entries(lastExport.table_counts).map(([tbl, cnt]) => (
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
                Excludes <code className="font-mono">auth.*</code>,{' '}
                <code className="font-mono">user_profiles</code>,{' '}
                <code className="font-mono">roles</code>,{' '}
                <code className="font-mono">role_permissions</code>,{' '}
                <code className="font-mono">alumni_otp_sessions</code>,{' '}
                <code className="font-mono">audit_logs</code>, and provider{' '}
                <code className="font-mono">secret_config</code>.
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

        {/* RIGHT: SAFE RESTORE WITH DRY-RUN VALIDATION (.JSON & .TSLBACKUP.ENC) */}
        <AdminSectionCard
          className="xl:col-span-7"
          title="Safe Restore with Dry-Run Validation"
          description="Upload a plain .json or AES-256-GCM .tslbackup.enc snapshot to check its SHA-256 signature and review row differences before restoring."
          icon={<RotateCcw className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
        >
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              id={`${fid}-upload`}
              type="file"
              accept=".json,.enc,.tslbackup.enc,application/json"
              onChange={(e) => void handleFileUpload(e)}
              className="sr-only"
            />

            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white border border-slate-200 text-[#0C6460] shrink-0">
                  {isUploadedEncrypted ? (
                    <Lock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <FileJson className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {uploadedFilename || 'Select a TSL Snapshot (.json or .tslbackup.enc)'}
                    </p>
                    {isUploadedEncrypted && (
                      <AdminStatusPill label="AES-256-GCM Encrypted" tone="forest" />
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Dry-run validation checks decryption and SHA-256 integrity without writing a
                    single database row.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={validating || restoring}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                {validating ? (
                  <Loader2
                    className="w-4 h-4 motion-safe:animate-spin"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                {validating ? 'Validating…' : 'Select Snapshot File'}
              </button>
            </div>

            {/* Decryption Passphrase Panel when an encrypted .tslbackup.enc payload is loaded */}
            {isUploadedEncrypted && uploadedEncryptedPayload && (
              <div className="rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC]/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#024526]">
                    <KeyRound className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Encrypted Archive Detected — Decryption Passphrase Required
                  </span>
                  <AdminStatusPill label="PBKDF2-SHA256" tone="teal" />
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`${fid}-restore-pass`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Decryption Passphrase
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`${fid}-restore-pass`}
                        type={showRestorePassphrase ? 'text' : 'password'}
                        autoComplete="off"
                        value={restorePassphrase}
                        onChange={(e) => setRestorePassphrase(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleValidateEncrypted();
                          }
                        }}
                        placeholder="Enter snapshot decryption passphrase…"
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRestorePassphrase((v) => !v)}
                        aria-label={
                          showRestorePassphrase
                            ? 'Hide decryption passphrase'
                            : 'Show decryption passphrase'
                        }
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {showRestorePassphrase ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={validating || restoring || !restorePassphrase.trim()}
                    onClick={() => void handleValidateEncrypted()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {validating ? (
                      <Loader2
                        className="w-4 h-4 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <FileCheck2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {validating ? 'Decrypting & Checking…' : 'Decrypt & Run Dry-Run'}
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertTriangle
                  className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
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
                        <FileCheck2
                          className="w-4 h-4 text-emerald-700"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldAlert
                          className="w-4 h-4 text-red-700"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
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
                      <label
                        htmlFor={`${fid}-diff-search`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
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
                      <label
                        htmlFor={`${fid}-diff-filter`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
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
                      <label
                        htmlFor={`${fid}-diff-sort`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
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
                                  {row.delta > 0
                                    ? `+${formatNumber(row.delta)}`
                                    : formatNumber(row.delta)}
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
                    label={
                      restoreReport.ok
                        ? 'Completed Cleanly'
                        : `${restoreReport.errors.length} Error(s)`
                    }
                    tone={restoreReport.ok ? 'emerald' : 'rose'}
                  />
                </div>
                <p className="tabular-nums">
                  Upserted <strong>{formatNumber(restoreReport.total_rows_restored)}</strong> rows
                  across <strong>{restoreReport.restored_tables}</strong> tables.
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

      {/* OFF-SITE ENCRYPTED S3 / CLOUDFLARE R2 BACKUPS + MANAGED PITR RECOMMENDATION */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <AdminSectionCard
          className="xl:col-span-8"
          title="Off-Site Encrypted S3 / Cloudflare R2 Backups"
          description="Archive AES-256-GCM encrypted snapshots to independent object storage using AWS SigV4 authentication. Credentials are stored server-side and never returned in plaintext."
          icon={<Cloud className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <AdminStatusPill
                label={offsiteConfig.enabled ? 'Enabled' : 'Disabled'}
                tone={offsiteConfig.enabled ? 'emerald' : 'slate'}
                dot
              />
              <label className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={offsiteConfig.enabled}
                  onChange={(e) =>
                    setOffsiteConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#0C6460]"
                />
                Enable Off-Site Backups
              </label>
            </div>
          }
          footer={
            <>
              <span className="text-xs text-slate-600 tabular-nums">
                {offsiteConfig.last_pushed_at
                  ? `Last off-site push: ${formatDate(offsiteConfig.last_pushed_at, true)}`
                  : 'No off-site push recorded yet'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={offsiteBusy}
                  onClick={() => void handleTestOffsiteConnection()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {testingOffsite ? (
                    <Loader2
                      className="w-3.5 h-3.5 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <Server className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {testingOffsite ? 'Testing Connection…' : 'Test S3/R2 Connection'}
                </button>

                <button
                  type="button"
                  disabled={offsiteBusy || !offsiteConfiguredForPush}
                  onClick={() => void handlePushOffsiteBackup()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-emerald-100/70 rounded-lg disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {pushingOffsite ? (
                    <Loader2
                      className="w-3.5 h-3.5 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {pushingOffsite ? 'Encrypting & Uploading…' : 'Push Encrypted Backup Now'}
                </button>

                <button
                  type="button"
                  disabled={offsiteBusy}
                  onClick={() => void handleSaveOffsiteConfig()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {savingOffsite ? (
                    <Loader2
                      className="w-3.5 h-3.5 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {savingOffsite ? 'Saving Config…' : 'Save Off-Site Config'}
                </button>
              </div>
            </>
          }
        >
          <div className="space-y-5">
            {/* Server Secret Status Strip */}
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-700 mr-1">
                Stored Vault Credentials:
              </span>
              <AdminStatusPill
                label={offsiteSecretsSaved.access_key_id ? 'Access Key ID: Saved' : 'Access Key ID: Not set'}
                tone={offsiteSecretsSaved.access_key_id ? 'emerald' : 'slate'}
                dot
              />
              <AdminStatusPill
                label={
                  offsiteSecretsSaved.secret_access_key
                    ? 'Secret Access Key: Saved'
                    : 'Secret Access Key: Not set'
                }
                tone={offsiteSecretsSaved.secret_access_key ? 'emerald' : 'slate'}
                dot
              />
              <AdminStatusPill
                label={
                  offsiteSecretsSaved.backup_passphrase
                    ? 'Encryption Passphrase: Saved'
                    : 'Encryption Passphrase: Not set'
                }
                tone={offsiteSecretsSaved.backup_passphrase ? 'emerald' : 'slate'}
                dot
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${fid}-s3-provider`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Object Storage Provider
                </label>
                <select
                  id={`${fid}-s3-provider`}
                  value={offsiteConfig.provider}
                  onChange={(e) => {
                    const nextProv = parseOffsiteProvider(e.target.value);
                    setOffsiteConfig((prev) => ({
                      ...prev,
                      provider: nextProv,
                      region:
                        nextProv === 'r2' && !prev.region.trim()
                          ? 'auto'
                          : prev.region,
                    }));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="r2">Cloudflare R2 (Recommended — Zero Egress)</option>
                  <option value="s3">Amazon S3</option>
                  <option value="s3_compatible">S3-Compatible Object Storage</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${fid}-s3-region`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Region
                </label>
                <input
                  id={`${fid}-s3-region`}
                  type="text"
                  spellCheck={false}
                  value={offsiteConfig.region}
                  onChange={(e) =>
                    setOffsiteConfig((prev) => ({ ...prev, region: e.target.value }))
                  }
                  placeholder={offsiteConfig.provider === 'r2' ? 'auto' : 'eu-west-1'}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor={`${fid}-s3-endpoint`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Endpoint URL
                </label>
                <input
                  id={`${fid}-s3-endpoint`}
                  type="url"
                  spellCheck={false}
                  value={offsiteConfig.endpoint}
                  onChange={(e) =>
                    setOffsiteConfig((prev) => ({ ...prev, endpoint: e.target.value }))
                  }
                  placeholder={
                    offsiteConfig.provider === 'r2'
                      ? 'https://<account-id>.r2.cloudflarestorage.com'
                      : 'https://s3.eu-west-1.amazonaws.com'
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-s3-bucket`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Bucket Name
                </label>
                <input
                  id={`${fid}-s3-bucket`}
                  type="text"
                  spellCheck={false}
                  value={offsiteConfig.bucket}
                  onChange={(e) =>
                    setOffsiteConfig((prev) => ({ ...prev, bucket: e.target.value }))
                  }
                  placeholder="tsl-offsite-backups"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              <div>
                <label
                  htmlFor={`${fid}-s3-prefix`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Object Key Prefix
                </label>
                <input
                  id={`${fid}-s3-prefix`}
                  type="text"
                  spellCheck={false}
                  value={offsiteConfig.prefix}
                  onChange={(e) =>
                    setOffsiteConfig((prev) => ({ ...prev, prefix: e.target.value }))
                  }
                  placeholder="tsl-backups/"
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>

              {/* Masked Access Key ID */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor={`${fid}-s3-ak`}
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <KeyRound
                      className="w-3.5 h-3.5 text-slate-600 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Access Key ID</span>
                  </label>
                  <div className="flex items-center gap-2">
                    {offsiteSecretsSaved.previews.access_key_id && (
                      <span className="font-mono text-[11px] text-slate-500" translate="no">
                        {offsiteSecretsSaved.previews.access_key_id}
                      </span>
                    )}
                    <AdminStatusPill
                      label={offsiteSecretsSaved.access_key_id ? 'Saved' : 'Not set'}
                      tone={offsiteSecretsSaved.access_key_id ? 'emerald' : 'slate'}
                      dot
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id={`${fid}-s3-ak`}
                    type={showOffsiteAccessKey ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={offsiteAccessKeyDraft}
                    onChange={(e) => setOffsiteAccessKeyDraft(e.target.value)}
                    placeholder={
                      offsiteSecretsSaved.access_key_id
                        ? 'Leave blank to keep saved key…'
                        : 'Enter S3 / R2 Access Key ID…'
                    }
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOffsiteAccessKey((v) => !v)}
                    aria-label={
                      showOffsiteAccessKey ? 'Hide Access Key ID' : 'Show Access Key ID'
                    }
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {showOffsiteAccessKey ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Masked Secret Access Key */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor={`${fid}-s3-sk`}
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <KeyRound
                      className="w-3.5 h-3.5 text-slate-600 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Secret Access Key</span>
                  </label>
                  <AdminStatusPill
                    label={offsiteSecretsSaved.secret_access_key ? 'Saved' : 'Not set'}
                    tone={offsiteSecretsSaved.secret_access_key ? 'emerald' : 'slate'}
                    dot
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id={`${fid}-s3-sk`}
                    type={showOffsiteSecretKey ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={offsiteSecretKeyDraft}
                    onChange={(e) => setOffsiteSecretKeyDraft(e.target.value)}
                    placeholder={
                      offsiteSecretsSaved.secret_access_key
                        ? 'Leave blank to keep saved secret…'
                        : 'Enter S3 / R2 Secret Access Key…'
                    }
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOffsiteSecretKey((v) => !v)}
                    aria-label={
                      showOffsiteSecretKey
                        ? 'Hide Secret Access Key'
                        : 'Show Secret Access Key'
                    }
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {showOffsiteSecretKey ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Off-Site Encryption & Weekly Schedule Controls */}
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={offsiteConfig.encrypt_snapshots}
                      onChange={(e) =>
                        setOffsiteConfig((prev) => ({
                          ...prev,
                          encrypt_snapshots: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    <span>Encrypt Off-Site Snapshots (AES-256-GCM)</span>
                  </label>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor={`${fid}-s3-pass`}
                        className="text-xs font-semibold text-slate-700"
                      >
                        Off-Site Encryption Passphrase
                      </label>
                      <AdminStatusPill
                        label={
                          offsiteSecretsSaved.backup_passphrase ? 'Saved' : 'Not set'
                        }
                        tone={offsiteSecretsSaved.backup_passphrase ? 'emerald' : 'slate'}
                        dot
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id={`${fid}-s3-pass`}
                        type={showOffsitePassphrase ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={offsitePassphraseDraft}
                        onChange={(e) => setOffsitePassphraseDraft(e.target.value)}
                        placeholder={
                          offsiteSecretsSaved.backup_passphrase
                            ? 'Leave blank to keep saved passphrase…'
                            : 'Minimum 8 characters (12+ recommended)…'
                        }
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOffsitePassphrase((v) => !v)}
                        aria-label={
                          showOffsitePassphrase
                            ? 'Hide off-site encryption passphrase'
                            : 'Show off-site encryption passphrase'
                        }
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {showOffsitePassphrase ? (
                          <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">
                        Weekly Scheduled Push
                      </p>
                      <AdminStatusPill
                        label={offsiteConfig.schedule === 'weekly' ? 'Weekly Active' : 'Manual Only'}
                        tone={offsiteConfig.schedule === 'weekly' ? 'teal' : 'slate'}
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      When enabled alongside Off-Site Backups, the automated cron runner uploads a
                      fresh encrypted snapshot once every 7 days and triggers configured ops alerts.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={offsiteConfig.schedule === 'weekly'}
                      onChange={(e) =>
                        setOffsiteConfig((prev) => ({
                          ...prev,
                          schedule: e.target.checked ? 'weekly' : 'manual',
                        }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Run automated weekly off-site backup push
                  </label>
                </div>
              </div>
            </div>

            {/* Last-Run Off-Site Status Display */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Last Pushed
                </p>
                <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {offsiteConfig.last_pushed_at
                    ? formatDate(offsiteConfig.last_pushed_at, true)
                    : 'Not pushed yet'}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Last Object Key
                </p>
                <p
                  className="font-mono text-[11px] font-semibold text-slate-900 mt-0.5 truncate"
                  title={offsiteConfig.last_object_key ?? ''}
                  translate="no"
                >
                  {offsiteConfig.last_object_key || '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Last Status
                </p>
                <div className="mt-1">
                  <AdminStatusPill
                    label={offsiteConfig.last_status || 'Idle'}
                    tone={getOffsiteStatusTone(offsiteConfig.last_status)}
                    dot
                  />
                </div>
              </div>
            </div>

            {offsiteFeedback && (
              <div
                role={offsiteFeedback.ok ? 'status' : 'alert'}
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  offsiteFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                {offsiteFeedback.ok ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold">
                    {offsiteFeedback.kind === 'test'
                      ? 'S3 / R2 Connection Check'
                      : 'Off-Site Backup Upload'}{' '}
                    · {formatDate(offsiteFeedback.timestamp, true)}
                  </p>
                  <p className="leading-relaxed">{offsiteFeedback.message}</p>
                  {offsiteFeedback.detail && (
                    <p className="font-mono text-[11px] opacity-85 break-all" translate="no">
                      {offsiteFeedback.detail}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </AdminSectionCard>

        {/* MANAGED INFRASTRUCTURE & PITR RECOMMENDATION CALLOUT */}
        <aside
          aria-label="Managed Infrastructure and PITR Recommendation"
          className="xl:col-span-4 rounded-2xl border border-[#0C6460]/30 bg-[#EFFDFC]/70 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#0C6460] text-white shrink-0">
              <ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0C6460]">
                Managed Infrastructure &amp; PITR Recommendation
              </p>
              <h2 className="text-base font-bold text-[#024526] mt-0.5">
                Upgrade to Supabase Pro ($25/month)
              </h2>
            </div>
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">
            Encrypted off-site S3 / Cloudflare R2 snapshots protect application records against
            account-level loss. For full production resilience, pair them with{' '}
            <strong className="text-[#024526]">Supabase Pro ($25/month)</strong>:
          </p>

          <ul className="space-y-2.5 text-xs text-slate-800">
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                <strong>Point-in-Time Recovery (PITR):</strong> Roll back PostgreSQL to any second
                in the retention window, including auth, roles, and payment ledger state.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                <strong>Automated Daily Database Backups:</strong> Managed physical backups run
                independently of application serverless limits.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="w-4 h-4 text-[#0C6460] shrink-0 mt-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                <strong>Uninterrupted Uptime:</strong> Eliminates free-tier 7-day inactivity
                pausing and expands database and media storage ceilings.
              </span>
            </li>
          </ul>

          <div className="pt-2 border-t border-[#0C6460]/15 text-[11px] text-slate-700 leading-relaxed">
            Recommended continuity posture: Supabase Pro daily backups + PITR for rapid recovery,
            plus weekly AES-256-GCM snapshots pushed to Cloudflare R2 for independent off-site
            retention.
          </div>
        </aside>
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
            <label
              htmlFor={`${fid}-hist-search`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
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
            <label
              htmlFor={`${fid}-hist-filter`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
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
            <label
              htmlFor={`${fid}-hist-sort`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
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
            title={
              backups.length === 0
                ? 'No snapshots recorded yet'
                : 'No snapshots match your filter'
            }
            description={
              backups.length === 0
                ? 'Export your first full JSON or encrypted snapshot above to populate the continuity ledger.'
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
            Type <code className="font-mono font-bold text-[#92400E]">RESTORE</code> to unlock
            execution:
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

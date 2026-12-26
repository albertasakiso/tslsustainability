import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Json } from '../src/lib/database.types';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import { s3HeadBucket, s3PutObject, validateS3EndpointUrl } from './_lib/s3Upload';
import { maskSecretPreview, readVaultSecrets, writeVaultSecrets } from './_lib/secretVault';
import {
  applyCors,
  getAdminSupabase,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAdminRequest,
} from './_lib/supabase';

/**
 * Dependency-safe FK-ordered allowlist of application tables eligible for
 * Super-Admin snapshot export & chunked upsert restore.
 *
 * STRICTLY EXCLUDED (never exported, never restored):
 * - auth.*
 * - user_profiles, roles, role_permissions (prevents admin lockout / privilege escalation)
 * - payment_providers, notification_providers (contains encrypted/API secret_config & internal vaults)
 * - captcha_challenges, form_rate_limits, alumni_otp_sessions (ephemeral anti-abuse & OTP state)
 * - audit_logs, system_backups, sms_dispatch_logs, payment_fraud_events (immutable compliance & backup ledgers)
 */
export const BACKUP_TABLE_ALLOWLIST = [
  'site_settings',
  'cms_sections',
  'services',
  'academy_programs',
  'badge_templates',
  'certificate_templates',
  'partners_sponsors',
  'team_members',
  'events',
  'course_materials',
  'registration_qr_links',
  'promo_codes',
  'event_waitlist',
  'ad_campaigns',
  'notification_templates',
  'news_articles',
  'newsletter_issues',
  'gallery_albums',
  'gallery_media',
  'career_openings',
  'contacts',
  'event_registrations',
  'registration_attendees',
  'event_feedback_surveys',
  'invoices',
  'invoice_payments',
  'payment_receipts',
  'credit_notes',
  'payment_challenges',
  'payment_transactions',
  'attendance_logs',
  'issued_certificates',
  'marketing_campaigns',
  'campaign_deliveries',
  'inquiries',
  'career_applications',
  'accessibility_feedback',
  'cookie_consents',
  'opt_out_logs',
  'email_anti_abuse_settings',
] as const;

const ALLOWLIST_SET = new Set<string>(BACKUP_TABLE_ALLOWLIST);
const GENERATED_COLUMNS_TO_STRIP = new Set<string>(['search_vector']);
const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024; // 15 MB snapshot ceiling
export const SCHEMA_VERSION = '023';
const PBKDF2_ITERATIONS = 210_000;
const ENCRYPTED_FORMAT = 'tsl-encrypted-backup-v1';

export interface OffsiteBackupConfig {
  enabled: boolean;
  provider: 'r2' | 's3' | 's3_compatible';
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  schedule: 'manual' | 'daily' | 'weekly';
  encrypt_snapshots: boolean;
  last_pushed_at: string | null;
  last_object_key: string | null;
  last_status: string | null;
}

export const DEFAULT_OFFSITE_BACKUP_CONFIG: OffsiteBackupConfig = {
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

export function parseOffsiteBackupConfig(raw: unknown): OffsiteBackupConfig {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const providerRaw = String(obj.provider ?? 'r2').toLowerCase();
  const provider: OffsiteBackupConfig['provider'] =
    providerRaw === 's3' || providerRaw === 's3_compatible' ? providerRaw : 'r2';
  const scheduleRaw = String(obj.schedule ?? 'weekly').toLowerCase();
  const schedule: OffsiteBackupConfig['schedule'] =
    scheduleRaw === 'manual' || scheduleRaw === 'daily' ? scheduleRaw : 'weekly';

  return {
    enabled: Boolean(obj.enabled),
    provider,
    endpoint: typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '',
    region: typeof obj.region === 'string' && obj.region.trim() ? obj.region.trim() : 'auto',
    bucket: typeof obj.bucket === 'string' ? obj.bucket.trim() : '',
    prefix:
      typeof obj.prefix === 'string' && obj.prefix.trim()
        ? obj.prefix.trim().replace(/^\/+/, '')
        : 'tsl-backups/',
    schedule,
    encrypt_snapshots:
      typeof obj.encrypt_snapshots === 'boolean' ? obj.encrypt_snapshots : true,
    last_pushed_at: typeof obj.last_pushed_at === 'string' ? obj.last_pushed_at : null,
    last_object_key: typeof obj.last_object_key === 'string' ? obj.last_object_key : null,
    last_status: typeof obj.last_status === 'string' ? obj.last_status : null,
  };
}

const snapshotSchema = z.object({
  schema_version: z.string().trim().min(1).max(32),
  exported_at: z.string().trim().min(1).max(64),
  label: z.string().trim().max(160).optional(),
  sha256: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Invalid SHA-256 checksum format.'),
  table_counts: z.record(z.string(), z.number().int().min(0)).optional(),
  total_rows: z.number().int().min(0).optional(),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

const encryptedEnvelopeSchema = z.object({
  format: z.literal(ENCRYPTED_FORMAT),
  kdf: z.literal('pbkdf2-sha256'),
  iterations: z.number().int().min(100_000).max(1_000_000),
  cipher: z.literal('aes-256-gcm'),
  salt: z.string().min(16),
  iv: z.string().min(12),
  tag: z.string().min(16),
  ciphertext: z.string().min(8),
  schema_version: z.string().optional(),
  exported_at: z.string().optional(),
  label: z.string().optional(),
  sha256: z.string().optional(),
});

export type SnapshotEnvelope = z.infer<typeof snapshotSchema> & { tables?: string[] };
export type EncryptedBackupEnvelope = z.infer<typeof encryptedEnvelopeSchema>;

const listBackupsSchema = z.object({
  action: z.literal('list'),
  limit: z.number().int().min(1).max(100).default(30),
});

const exportBackupSchema = z.object({
  action: z.literal('export'),
  label: z.string().trim().min(2).max(160).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  encrypt: z.boolean().optional().default(false),
  passphrase: z.string().max(256).optional(),
});

const validateBackupSchema = z
  .object({
    action: z.enum(['validate', 'dry_run']),
    snapshot: snapshotSchema.optional(),
    encrypted_envelope: encryptedEnvelopeSchema.optional(),
    passphrase: z.string().max(256).optional(),
  })
  .refine((v) => Boolean(v.snapshot || v.encrypted_envelope), {
    message: 'Provide either a plaintext snapshot or an encrypted_envelope with passphrase.',
  });

const restoreBackupSchema = z
  .object({
    action: z.literal('restore'),
    snapshot: snapshotSchema.optional(),
    encrypted_envelope: encryptedEnvelopeSchema.optional(),
    passphrase: z.string().max(256).optional(),
    confirm_restore: z.literal(true),
    tables: z.array(z.string().trim().min(1)).optional(),
  })
  .refine((v) => Boolean(v.snapshot || v.encrypted_envelope), {
    message: 'Provide either a plaintext snapshot or an encrypted_envelope with passphrase.',
  });

const getOffsiteConfigSchema = z.object({
  action: z.literal('get_offsite_config'),
});

const offsiteConfigFieldsSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(['r2', 's3', 's3_compatible']).optional(),
  endpoint: z.string().trim().max(400).optional(),
  region: z.string().trim().max(64).optional(),
  bucket: z.string().trim().max(160).optional(),
  prefix: z.string().trim().max(160).optional(),
  schedule: z.enum(['manual', 'daily', 'weekly']).optional(),
  encrypt_snapshots: z.boolean().optional(),
});

const saveOffsiteConfigSchema = z.object({
  action: z.literal('save_offsite_config'),
  config: offsiteConfigFieldsSchema.optional(),
  secrets: z
    .object({
      access_key_id: z.string().max(256).optional().nullable(),
      secret_access_key: z.string().max(512).optional().nullable(),
      backup_passphrase: z.string().max(256).optional().nullable(),
    })
    .optional(),
  // Also accept flat fields for ergonomic admin UI callers
  enabled: z.boolean().optional(),
  provider: z.enum(['r2', 's3', 's3_compatible']).optional(),
  endpoint: z.string().trim().max(400).optional(),
  region: z.string().trim().max(64).optional(),
  bucket: z.string().trim().max(160).optional(),
  prefix: z.string().trim().max(160).optional(),
  schedule: z.enum(['manual', 'daily', 'weekly']).optional(),
  encrypt_snapshots: z.boolean().optional(),
  access_key_id: z.string().max(256).optional().nullable(),
  secret_access_key: z.string().max(512).optional().nullable(),
  backup_passphrase: z.string().max(256).optional().nullable(),
});

const testOffsiteConnectionSchema = z.object({
  action: z.literal('test_offsite_connection'),
  endpoint: z.string().trim().max(400).optional(),
  region: z.string().trim().max(64).optional(),
  bucket: z.string().trim().max(160).optional(),
  access_key_id: z.string().max(256).optional(),
  secret_access_key: z.string().max(512).optional(),
});

const pushOffsiteBackupSchema = z.object({
  action: z.literal('push_offsite_backup'),
  label: z.string().trim().max(160).optional(),
  passphrase: z.string().max(256).optional(),
});

const backupRequestSchema = z.union([
  listBackupsSchema,
  exportBackupSchema,
  validateBackupSchema,
  restoreBackupSchema,
  getOffsiteConfigSchema,
  saveOffsiteConfigSchema,
  testOffsiteConnectionSchema,
  pushOffsiteBackupSchema,
]);

function stripGeneratedColumns(row: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!GENERATED_COLUMNS_TO_STRIP.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

/**
 * Produces deterministic SHA-256 hash over canonical allowlist-ordered table data
 * so export -> JSON round-trip -> validate -> restore hashes identically.
 */
function computeCanonicalDataSha256(
  data: Record<string, Record<string, unknown>[]>
): string {
  const canonical: Record<string, Record<string, unknown>[]> = {};
  for (const table of BACKUP_TABLE_ALLOWLIST) {
    if (Array.isArray(data[table])) {
      canonical[table] = data[table];
    }
  }
  return crypto.createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Pure `node:crypto` AES-256-GCM encryption (PBKDF2-SHA256, 210,000 iterations)
 * for `.tslbackup.enc` encrypted archives.
 */
export function encryptSnapshotEnvelope(
  snapshot: SnapshotEnvelope,
  passphrase: string
): EncryptedBackupEnvelope {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(snapshot), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    format: ENCRYPTED_FORMAT,
    kdf: 'pbkdf2-sha256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    schema_version: snapshot.schema_version,
    exported_at: snapshot.exported_at,
    label: snapshot.label,
    sha256: snapshot.sha256,
  };
}

export function decryptSnapshotEnvelope(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): SnapshotEnvelope {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Decryption passphrase is required for encrypted backup archives.');
  }
  try {
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const key = crypto.pbkdf2Sync(passphrase, salt, envelope.iterations, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    );
    const parsedJson = JSON.parse(decrypted) as unknown;
    const validated = snapshotSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Decrypted archive is not a valid TSL snapshot envelope.');
    }
    return validated.data;
  } catch (err) {
    if (err instanceof Error && err.message.includes('TSL snapshot envelope')) {
      throw err;
    }
    throw new Error(
      'Decryption failed: passphrase is incorrect or the encrypted backup archive was modified.'
    );
  }
}

async function fetchAllTableRows(
  client: SupabaseClient,
  tableName: string
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from(tableName)
      .select('*')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed reading "${tableName}": ${error.message}`);
    }

    const batch = (data ?? []) as Record<string, unknown>[];
    for (const row of batch) {
      rows.push(stripGeneratedColumns(row));
    }

    if (batch.length < pageSize) break;
    offset += pageSize;
    if (offset >= 50_000) break;
  }

  return rows;
}

async function fetchCurrentRowCounts(client: SupabaseClient): Promise<Record<string, number>> {
  const entries = await Promise.all(
    BACKUP_TABLE_ALLOWLIST.map(async (table) => {
      const { count } = await client.from(table).select('*', { count: 'exact', head: true });
      return [table, count ?? 0] as const;
    })
  );
  return Object.fromEntries(entries);
}

async function buildFullSnapshotEnvelope(label?: string): Promise<{
  snapshot: SnapshotEnvelope;
  tableCounts: Record<string, number>;
  totalRows: number;
  sha256: string;
  exportedAt: string;
}> {
  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const exportedAt = new Date().toISOString();
  const effectiveLabel =
    label || `TSL Full Snapshot (${exportedAt.slice(0, 16).replace('T', ' ')} UTC)`;

  const dataMap: Record<string, Record<string, unknown>[]> = {};
  const tableCounts: Record<string, number> = {};
  let totalRows = 0;

  for (let i = 0; i < BACKUP_TABLE_ALLOWLIST.length; i += 6) {
    const chunk = BACKUP_TABLE_ALLOWLIST.slice(i, i + 6);
    const results = await Promise.all(
      chunk.map(async (table) => ({
        table,
        rows: await fetchAllTableRows(untyped, table),
      }))
    );
    for (const item of results) {
      dataMap[item.table] = item.rows;
      tableCounts[item.table] = item.rows.length;
      totalRows += item.rows.length;
    }
  }

  const orderedData: Record<string, Record<string, unknown>[]> = {};
  for (const table of BACKUP_TABLE_ALLOWLIST) {
    orderedData[table] = dataMap[table] ?? [];
  }

  const sha256 = computeCanonicalDataSha256(orderedData);
  const snapshot: SnapshotEnvelope = {
    schema_version: SCHEMA_VERSION,
    exported_at: exportedAt,
    label: effectiveLabel,
    sha256,
    table_counts: tableCounts,
    total_rows: totalRows,
    tables: [...BACKUP_TABLE_ALLOWLIST],
    data: orderedData,
  };

  return { snapshot, tableCounts, totalRows, sha256, exportedAt };
}

/**
 * Reusable off-site encrypted S3 / Cloudflare R2 push helper invoked by both
 * `POST /api/backup-restore` (`push_offsite_backup`) and `api/cron-jobs.ts` weekly schedules.
 */
export async function runOffsiteBackupPush(
  actor: { id: string | null; email: string },
  options: { label?: string; passphrase?: string; source?: 'manual' | 'cron' } = {}
): Promise<{
  ok: boolean;
  error?: string;
  object_key?: string;
  bucket?: string;
  byte_size?: number;
  encrypted?: boolean;
  sha256?: string;
  etag?: string | null;
  latency_ms?: number;
  backup?: Record<string, unknown> | null;
  config?: OffsiteBackupConfig;
}> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;

  const [{ data: siteRow }, vault] = await Promise.all([
    supabase
      .from('site_settings')
      .select('offsite_backup_config')
      .eq('singleton_key', 'default')
      .maybeSingle(),
    readVaultSecrets('backup_s3', supabase),
  ]);

  const config = parseOffsiteBackupConfig(siteRow?.offsite_backup_config);
  const accessKeyId = (vault.access_key_id || process.env.BACKUP_S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (
    vault.secret_access_key ||
    process.env.BACKUP_S3_SECRET_ACCESS_KEY ||
    ''
  ).trim();

  if (!config.endpoint || !config.bucket || !accessKeyId || !secretAccessKey) {
    return {
      ok: false,
      error:
        'Off-site S3/R2 configuration is incomplete. Save endpoint, bucket, Access Key ID, and Secret Access Key first.',
      config,
    };
  }

  const epCheck = validateS3EndpointUrl(config.endpoint);
  if (!epCheck.ok) {
    return { ok: false, error: epCheck.error, config };
  }

  const built = await buildFullSnapshotEnvelope(
    options.label ||
      `TSL Off-Site Snapshot (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC)`
  );

  let uploadBody: Buffer;
  let contentType = 'application/json; charset=utf-8';
  let ext = 'json';
  let isEncrypted = false;

  if (config.encrypt_snapshots) {
    const effectivePassphrase = (
      options.passphrase ||
      vault.backup_passphrase ||
      process.env.BACKUP_ENCRYPTION_PASSPHRASE ||
      ''
    ).trim();
    if (effectivePassphrase.length < 8) {
      return {
        ok: false,
        error:
          'Encryption is enabled for off-site backups, but no passphrase (>= 8 chars) is saved or supplied.',
        config,
      };
    }
    const encryptedEnv = encryptSnapshotEnvelope(built.snapshot, effectivePassphrase);
    uploadBody = Buffer.from(JSON.stringify(encryptedEnv), 'utf8');
    contentType = 'application/octet-stream';
    ext = 'tslbackup.enc';
    isEncrypted = true;
  } else {
    uploadBody = Buffer.from(JSON.stringify(built.snapshot), 'utf8');
  }

  const stamp = built.exportedAt.replace(/[:.]/g, '-').slice(0, 19);
  const normalizedPrefix = config.prefix
    ? config.prefix.endsWith('/')
      ? config.prefix
      : `${config.prefix}/`
    : 'tsl-backups/';
  const objectKey = `${normalizedPrefix}tsl-snapshot-${stamp}-v${SCHEMA_VERSION}.${ext}`;

  const uploadRes = await s3PutObject({
    endpoint: config.endpoint,
    region: config.region,
    bucket: config.bucket,
    key: objectKey,
    accessKeyId,
    secretAccessKey,
    body: uploadBody,
    contentType,
    metadata: {
      schema_version: SCHEMA_VERSION,
      sha256: built.sha256,
      encrypted: String(isEncrypted),
      source: options.source ?? 'manual',
    },
  });

  const nowIso = new Date().toISOString();
  const nextConfig: OffsiteBackupConfig = {
    ...config,
    last_pushed_at: uploadRes.ok ? nowIso : config.last_pushed_at,
    last_object_key: uploadRes.ok ? objectKey : config.last_object_key,
    last_status: uploadRes.ok
      ? `Uploaded ${(uploadBody.byteLength / 1024).toFixed(1)} KB (${isEncrypted ? 'AES-256-GCM' : 'JSON'})`
      : `Failed: ${uploadRes.error || 'Upload error'}`,
  };

  await supabase
    .from('site_settings')
    .update({ offsite_backup_config: nextConfig as unknown as Json })
    .eq('singleton_key', 'default');

  if (!uploadRes.ok) {
    return {
      ok: false,
      error: uploadRes.error || 'Off-site backup upload failed.',
      latency_ms: uploadRes.latencyMs,
      config: nextConfig,
    };
  }

  const { data: backupRow } = await untyped
    .from('system_backups')
    .insert({
      label: built.snapshot.label,
      backup_type: 'offsite_s3',
      schema_version: SCHEMA_VERSION,
      table_counts: built.tableCounts,
      total_rows: built.totalRows,
      byte_size: uploadBody.byteLength,
      sha256_hash: built.sha256,
      status: 'completed',
      notes: `Uploaded to ${config.provider.toUpperCase()} bucket "${config.bucket}" at key "${objectKey}" (${isEncrypted ? 'AES-256-GCM encrypted' : 'plaintext JSON'}).`,
      created_by: actor.id,
    })
    .select('*')
    .single();

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'system_backup.offsite_push',
    entityType: 'system_backups',
    entityId: String(backupRow?.id ?? ''),
    summary: `Pushed ${isEncrypted ? 'AES-256-GCM encrypted ' : ''}off-site backup (${built.totalRows} rows, ${(uploadBody.byteLength / 1024).toFixed(1)} KB) to ${config.bucket}/${objectKey}`,
    metadata: {
      provider: config.provider,
      bucket: config.bucket,
      object_key: objectKey,
      encrypted: isEncrypted,
      sha256: built.sha256,
      byte_size: uploadBody.byteLength,
      latency_ms: uploadRes.latencyMs,
    },
  });

  await dispatchOpsAlert(supabase, 'offsite_backup_completed', {
    title: 'Off-Site Backup Uploaded',
    summary: `Snapshot (${built.totalRows} rows across ${BACKUP_TABLE_ALLOWLIST.length} tables) uploaded to ${config.provider.toUpperCase()} bucket "${config.bucket}".`,
    severity: 'info',
    fields: {
      Bucket: config.bucket,
      ObjectKey: objectKey,
      Encryption: isEncrypted ? 'AES-256-GCM (PBKDF2 210k)' : 'Plaintext JSON',
      SizeKB: (uploadBody.byteLength / 1024).toFixed(1),
      SHA256: `${built.sha256.slice(0, 16)}...`,
      Trigger: options.source ?? 'manual',
    },
  });

  return {
    ok: true,
    object_key: objectKey,
    bucket: config.bucket,
    byte_size: uploadBody.byteLength,
    encrypted: isEncrypted,
    sha256: built.sha256,
    etag: uploadRes.etag,
    latency_ms: uploadRes.latencyMs,
    backup: (backupRow as Record<string, unknown> | null) ?? null,
    config: nextConfig,
  };
}

async function handleList(limit: number, res: VercelResponse): Promise<void> {
  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const [{ data, error }, liveCounts] = await Promise.all([
    untyped
      .from('system_backups')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit),
    fetchCurrentRowCounts(untyped),
  ]);

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  const totalLiveRows = Object.values(liveCounts).reduce((acc, n) => acc + n, 0);

  sendJson(res, 200, {
    ok: true,
    schema_version: SCHEMA_VERSION,
    allowlisted_tables: [...BACKUP_TABLE_ALLOWLIST],
    live_table_counts: liveCounts,
    total_live_rows: totalLiveRows,
    backups: data ?? [],
  });
}

async function handleExport(
  actor: { id: string; email: string },
  payload: z.infer<typeof exportBackupSchema>,
  res: VercelResponse
): Promise<void> {
  if (payload.encrypt) {
    const pass = (payload.passphrase || '').trim();
    if (pass.length < 8) {
      sendJson(res, 400, {
        ok: false,
        error: 'Provide an encryption passphrase of at least 8 characters when encrypt is enabled.',
      });
      return;
    }
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const built = await buildFullSnapshotEnvelope(payload.label);
  const stamp = built.exportedAt.slice(0, 10);

  if (payload.encrypt && payload.passphrase) {
    const encryptedEnvelope = encryptSnapshotEnvelope(built.snapshot, payload.passphrase.trim());
    const byteSize = Buffer.byteLength(JSON.stringify(encryptedEnvelope), 'utf8');
    const filename = `tsl-backup-${stamp}-v${SCHEMA_VERSION}.tslbackup.enc`;

    const { data: backupRow, error: insErr } = await untyped
      .from('system_backups')
      .insert({
        label: built.snapshot.label,
        backup_type: 'encrypted_snapshot',
        schema_version: SCHEMA_VERSION,
        table_counts: built.tableCounts,
        total_rows: built.totalRows,
        byte_size: byteSize,
        sha256_hash: built.sha256,
        status: 'completed',
        notes: payload.notes ?? 'AES-256-GCM (PBKDF2-SHA256 210k) encrypted download.',
        created_by: actor.id,
      })
      .select('*')
      .single();

    if (insErr) {
      sendJson(res, 500, { ok: false, error: insErr.message });
      return;
    }

    await logAuditEvent({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'system_backup.export_encrypted',
      entityType: 'system_backups',
      entityId: String(backupRow?.id ?? ''),
      summary: `Exported AES-256-GCM encrypted snapshot "${built.snapshot.label}" (${built.totalRows} rows across ${BACKUP_TABLE_ALLOWLIST.length} tables, ${(byteSize / 1024).toFixed(1)} KB)`,
      metadata: {
        sha256_hash: built.sha256,
        total_rows: built.totalRows,
        byte_size: byteSize,
        encrypted: true,
      },
    });

    sendJson(res, 200, {
      ok: true,
      encrypted: true,
      filename,
      backup: backupRow,
      byte_size: byteSize,
      encrypted_envelope: encryptedEnvelope,
    });
    return;
  }

  const byteSize = Buffer.byteLength(JSON.stringify(built.snapshot), 'utf8');
  const filename = `tsl-backup-${stamp}-v${SCHEMA_VERSION}.json`;

  const { data: backupRow, error: insErr } = await untyped
    .from('system_backups')
    .insert({
      label: built.snapshot.label,
      backup_type: 'full_snapshot',
      schema_version: SCHEMA_VERSION,
      table_counts: built.tableCounts,
      total_rows: built.totalRows,
      byte_size: byteSize,
      sha256_hash: built.sha256,
      status: 'completed',
      notes: payload.notes ?? null,
      created_by: actor.id,
    })
    .select('*')
    .single();

  if (insErr) {
    sendJson(res, 500, { ok: false, error: insErr.message });
    return;
  }

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'system_backup.export',
    entityType: 'system_backups',
    entityId: String(backupRow?.id ?? ''),
    summary: `Exported full snapshot "${built.snapshot.label}" (${built.totalRows} rows across ${BACKUP_TABLE_ALLOWLIST.length} tables, ${(byteSize / 1024).toFixed(1)} KB)`,
    metadata: {
      sha256_hash: built.sha256,
      total_rows: built.totalRows,
      byte_size: byteSize,
      encrypted: false,
    },
  });

  sendJson(res, 200, {
    ok: true,
    encrypted: false,
    filename,
    backup: backupRow,
    byte_size: byteSize,
    snapshot: built.snapshot,
  });
}

function resolveIncomingSnapshot(payload: {
  snapshot?: SnapshotEnvelope;
  encrypted_envelope?: EncryptedBackupEnvelope;
  passphrase?: string;
}): { ok: true; snapshot: SnapshotEnvelope; wasEncrypted: boolean } | { ok: false; error: string } {
  if (payload.encrypted_envelope) {
    try {
      const decrypted = decryptSnapshotEnvelope(
        payload.encrypted_envelope,
        (payload.passphrase || '').trim()
      );
      return { ok: true, snapshot: decrypted, wasEncrypted: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to decrypt backup archive.',
      };
    }
  }
  if (payload.snapshot) {
    return { ok: true, snapshot: payload.snapshot, wasEncrypted: false };
  }
  return { ok: false, error: 'Snapshot payload is missing.' };
}

async function handleValidate(
  payload: z.infer<typeof validateBackupSchema>,
  res: VercelResponse
): Promise<void> {
  const resolved = resolveIncomingSnapshot(payload);
  if (!resolved.ok) {
    sendJson(res, 400, { ok: false, code: 'decryption_failed', error: resolved.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const { snapshot, wasEncrypted } = resolved;

  const warnings: string[] = [];
  const unknownTables = Object.keys(snapshot.data).filter((t) => !ALLOWLIST_SET.has(t));
  if (unknownTables.length > 0) {
    warnings.push(
      `Snapshot contains ${unknownTables.length} non-allowlisted table(s) that will be strictly ignored during restore: ${unknownTables.join(', ')}.`
    );
  }
  if (snapshot.schema_version !== SCHEMA_VERSION) {
    warnings.push(
      `Snapshot schema_version is "${snapshot.schema_version}" (current platform schema is "${SCHEMA_VERSION}"). Review table diff before restoring.`
    );
  }

  const computedHash = computeCanonicalDataSha256(snapshot.data);
  const integrityOk = timingSafeHexEqual(computedHash, snapshot.sha256);
  if (!integrityOk) {
    warnings.push(
      'SHA-256 integrity mismatch: snapshot data has been modified or corrupted since export. Restore is blocked.'
    );
  }

  const currentCounts = await fetchCurrentRowCounts(untyped);
  let totalIncomingRows = 0;
  const tableDiff = BACKUP_TABLE_ALLOWLIST.map((table) => {
    const incoming = Array.isArray(snapshot.data[table]) ? snapshot.data[table].length : 0;
    const current = currentCounts[table] ?? 0;
    totalIncomingRows += incoming;
    return {
      table,
      incoming_rows: incoming,
      current_rows: current,
      delta: incoming - current,
      present_in_snapshot: Array.isArray(snapshot.data[table]),
    };
  });

  sendJson(res, 200, {
    ok: true,
    valid: integrityOk,
    integrity_ok: integrityOk,
    encrypted: wasEncrypted,
    schema_version: snapshot.schema_version,
    current_schema_version: SCHEMA_VERSION,
    exported_at: snapshot.exported_at,
    label: snapshot.label ?? null,
    sha256: computedHash,
    expected_sha256: snapshot.sha256,
    total_incoming_rows: totalIncomingRows,
    warnings,
    ignored_tables: unknownTables,
    table_diff: tableDiff,
  });
}

async function handleRestore(
  actor: { id: string; email: string },
  payload: z.infer<typeof restoreBackupSchema>,
  res: VercelResponse
): Promise<void> {
  const resolved = resolveIncomingSnapshot(payload);
  if (!resolved.ok) {
    sendJson(res, 400, { ok: false, code: 'decryption_failed', error: resolved.error });
    return;
  }

  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const { snapshot, wasEncrypted } = resolved;

  const computedHash = computeCanonicalDataSha256(snapshot.data);
  if (!timingSafeHexEqual(computedHash, snapshot.sha256)) {
    sendJson(res, 400, {
      ok: false,
      code: 'integrity_mismatch',
      error: 'SHA-256 checksum validation failed. Refusing to restore modified snapshot.',
      computed_sha256: computedHash,
      expected_sha256: snapshot.sha256,
    });
    return;
  }

  const requestedSet =
    payload.tables && payload.tables.length > 0 ? new Set(payload.tables) : null;
  if (requestedSet) {
    const disallowed = [...requestedSet].filter((t) => !ALLOWLIST_SET.has(t));
    if (disallowed.length > 0) {
      sendJson(res, 400, {
        ok: false,
        error: `Non-allowlisted table(s) cannot be restored: ${disallowed.join(', ')}.`,
      });
      return;
    }
  }

  const results: {
    table: string;
    rows_restored: number;
    status: 'ok' | 'skipped' | 'error';
    error?: string;
  }[] = [];
  let totalRestored = 0;
  const errors: { table: string; error: string }[] = [];
  const CHUNK_SIZE = 200;

  for (const table of BACKUP_TABLE_ALLOWLIST) {
    if (requestedSet && !requestedSet.has(table)) {
      continue;
    }
    const rawRows = snapshot.data[table];
    if (!Array.isArray(rawRows) || rawRows.length === 0) {
      results.push({ table, rows_restored: 0, status: 'skipped' });
      continue;
    }

    let tableRestored = 0;
    let tableError: string | undefined;

    for (let i = 0; i < rawRows.length; i += CHUNK_SIZE) {
      const chunk = rawRows.slice(i, i + CHUNK_SIZE).map(stripGeneratedColumns);
      const { error } = await untyped
        .from(table)
        .upsert(chunk, { onConflict: 'id', ignoreDuplicates: false });

      if (error) {
        tableError = error.message;
        break;
      }
      tableRestored += chunk.length;
    }

    if (tableError) {
      errors.push({ table, error: tableError });
      results.push({ table, rows_restored: tableRestored, status: 'error', error: tableError });
    } else {
      totalRestored += tableRestored;
      results.push({ table, rows_restored: tableRestored, status: 'ok' });
    }
  }

  const restoredAt = new Date().toISOString();
  await untyped
    .from('system_backups')
    .update({ restored_at: restoredAt })
    .eq('sha256_hash', computedHash);

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'system_backup.restore',
    entityType: 'system_backups',
    entityId: computedHash.slice(0, 16),
    summary: `Restored ${wasEncrypted ? 'encrypted ' : ''}snapshot (${totalRestored} rows across ${results.filter((r) => r.status === 'ok').length} tables, ${errors.length} errors)`,
    metadata: {
      sha256_hash: computedHash,
      encrypted: wasEncrypted,
      total_rows_restored: totalRestored,
      error_count: errors.length,
      errors: errors.slice(0, 10),
    },
  });

  sendJson(res, errors.length === 0 ? 200 : 207, {
    ok: errors.length === 0,
    encrypted: wasEncrypted,
    restored_at: restoredAt,
    sha256: computedHash,
    total_rows_restored: totalRestored,
    restored_tables: results.filter((r) => r.status === 'ok').length,
    results,
    errors,
  });
}

async function handleGetOffsiteConfig(res: VercelResponse): Promise<void> {
  const supabase = getAdminSupabase();
  const [{ data: siteRow }, vault] = await Promise.all([
    supabase
      .from('site_settings')
      .select('offsite_backup_config')
      .eq('singleton_key', 'default')
      .maybeSingle(),
    readVaultSecrets('backup_s3', supabase),
  ]);

  const config = parseOffsiteBackupConfig(siteRow?.offsite_backup_config);
  const accessKeyId = (vault.access_key_id || process.env.BACKUP_S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (
    vault.secret_access_key ||
    process.env.BACKUP_S3_SECRET_ACCESS_KEY ||
    ''
  ).trim();
  const passphrase = (
    vault.backup_passphrase ||
    process.env.BACKUP_ENCRYPTION_PASSPHRASE ||
    ''
  ).trim();

  sendJson(res, 200, {
    ok: true,
    config,
    secrets_configured: {
      access_key_id: Boolean(accessKeyId),
      secret_access_key: Boolean(secretAccessKey),
      backup_passphrase: Boolean(passphrase),
    },
    masked: {
      access_key_id: maskSecretPreview(accessKeyId),
      secret_access_key: secretAccessKey ? '••••••••' : null,
      backup_passphrase: passphrase ? '••••••••' : null,
    },
  });
}

async function handleSaveOffsiteConfig(
  actor: { id: string; email: string },
  payload: z.infer<typeof saveOffsiteConfigSchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const { data: siteRow } = await supabase
    .from('site_settings')
    .select('offsite_backup_config')
    .eq('singleton_key', 'default')
    .maybeSingle();

  const current = parseOffsiteBackupConfig(siteRow?.offsite_backup_config);
  const cfgIn = payload.config ?? {};

  const endpointCandidate = cfgIn.endpoint ?? payload.endpoint ?? current.endpoint;
  if (endpointCandidate.trim()) {
    const epCheck = validateS3EndpointUrl(endpointCandidate);
    if (!epCheck.ok) {
      sendJson(res, 400, { ok: false, error: epCheck.error });
      return;
    }
  }

  const nextConfig: OffsiteBackupConfig = {
    enabled: cfgIn.enabled ?? payload.enabled ?? current.enabled,
    provider: cfgIn.provider ?? payload.provider ?? current.provider,
    endpoint: endpointCandidate.trim(),
    region: (cfgIn.region ?? payload.region ?? current.region).trim() || 'auto',
    bucket: (cfgIn.bucket ?? payload.bucket ?? current.bucket).trim(),
    prefix:
      (cfgIn.prefix ?? payload.prefix ?? current.prefix).trim().replace(/^\/+/, '') ||
      'tsl-backups/',
    schedule: cfgIn.schedule ?? payload.schedule ?? current.schedule,
    encrypt_snapshots:
      cfgIn.encrypt_snapshots ?? payload.encrypt_snapshots ?? current.encrypt_snapshots,
    last_pushed_at: current.last_pushed_at,
    last_object_key: current.last_object_key,
    last_status: current.last_status,
  };

  const { error: updErr } = await supabase
    .from('site_settings')
    .update({ offsite_backup_config: nextConfig as unknown as Json })
    .eq('singleton_key', 'default');

  if (updErr) {
    sendJson(res, 500, { ok: false, error: updErr.message });
    return;
  }

  const secretUpdates: Record<string, string | null | undefined> = {
    access_key_id: payload.secrets?.access_key_id ?? payload.access_key_id,
    secret_access_key: payload.secrets?.secret_access_key ?? payload.secret_access_key,
    backup_passphrase: payload.secrets?.backup_passphrase ?? payload.backup_passphrase,
  };

  const hasSecretChange = Object.values(secretUpdates).some((v) => v !== undefined);
  const savedVault = hasSecretChange
    ? await writeVaultSecrets('backup_s3', secretUpdates, supabase)
    : await readVaultSecrets('backup_s3', supabase);

  await logAuditEvent({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'system_backup.offsite_config_updated',
    entityType: 'site_settings',
    entityId: 'default',
    summary: `Updated off-site S3/R2 backup settings (enabled=${nextConfig.enabled}, provider=${nextConfig.provider}, schedule=${nextConfig.schedule})`,
    metadata: {
      enabled: nextConfig.enabled,
      provider: nextConfig.provider,
      bucket: nextConfig.bucket,
      schedule: nextConfig.schedule,
      encrypt_snapshots: nextConfig.encrypt_snapshots,
    },
  });

  const accessKeyId = (savedVault.access_key_id || process.env.BACKUP_S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (
    savedVault.secret_access_key ||
    process.env.BACKUP_S3_SECRET_ACCESS_KEY ||
    ''
  ).trim();
  const passphrase = (
    savedVault.backup_passphrase ||
    process.env.BACKUP_ENCRYPTION_PASSPHRASE ||
    ''
  ).trim();

  sendJson(res, 200, {
    ok: true,
    config: nextConfig,
    secrets_configured: {
      access_key_id: Boolean(accessKeyId),
      secret_access_key: Boolean(secretAccessKey),
      backup_passphrase: Boolean(passphrase),
    },
    masked: {
      access_key_id: maskSecretPreview(accessKeyId),
      secret_access_key: secretAccessKey ? '••••••••' : null,
      backup_passphrase: passphrase ? '••••••••' : null,
    },
  });
}

async function handleTestOffsiteConnection(
  payload: z.infer<typeof testOffsiteConnectionSchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const [{ data: siteRow }, vault] = await Promise.all([
    supabase
      .from('site_settings')
      .select('offsite_backup_config')
      .eq('singleton_key', 'default')
      .maybeSingle(),
    readVaultSecrets('backup_s3', supabase),
  ]);

  const saved = parseOffsiteBackupConfig(siteRow?.offsite_backup_config);
  const result = await s3HeadBucket({
    endpoint: (payload.endpoint || saved.endpoint || '').trim(),
    region: (payload.region || saved.region || 'auto').trim(),
    bucket: (payload.bucket || saved.bucket || '').trim(),
    accessKeyId: (
      payload.access_key_id ||
      vault.access_key_id ||
      process.env.BACKUP_S3_ACCESS_KEY_ID ||
      ''
    ).trim(),
    secretAccessKey: (
      payload.secret_access_key ||
      vault.secret_access_key ||
      process.env.BACKUP_S3_SECRET_ACCESS_KEY ||
      ''
    ).trim(),
  });

  sendJson(res, result.ok ? 200 : 400, {
    ok: result.ok,
    status_code: result.status,
    latency_ms: result.latencyMs,
    message: result.message,
    ...(result.ok ? {} : { error: result.message }),
  });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  // STRICT super_admin gate on EVERY method & action
  const auth = await verifyAdminRequest(req, ['super_admin']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  try {
    if (req.method === 'GET') {
      await handleList(30, res);
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
      return;
    }

    const parsed = parseBody(req, backupRequestSchema, MAX_SNAPSHOT_BYTES);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }

    switch (parsed.data.action) {
      case 'list':
        await handleList(parsed.data.limit, res);
        return;
      case 'export':
        await handleExport(auth.user, parsed.data, res);
        return;
      case 'validate':
      case 'dry_run':
        await handleValidate(parsed.data, res);
        return;
      case 'restore':
        await handleRestore(auth.user, parsed.data, res);
        return;
      case 'get_offsite_config':
        await handleGetOffsiteConfig(res);
        return;
      case 'save_offsite_config':
        await handleSaveOffsiteConfig(auth.user, parsed.data, res);
        return;
      case 'test_offsite_connection':
        await handleTestOffsiteConnection(parsed.data, res);
        return;
      case 'push_offsite_backup': {
        const pushRes = await runOffsiteBackupPush(auth.user, {
          label: parsed.data.label,
          passphrase: parsed.data.passphrase,
          source: 'manual',
        });
        sendJson(res, pushRes.ok ? 200 : 400, pushRes);
        return;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Backup/restore operation failed.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

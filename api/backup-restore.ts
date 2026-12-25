import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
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
 * - payment_providers, notification_providers (contains encrypted/API secret_config)
 * - captcha_challenges, form_rate_limits (ephemeral anti-abuse state)
 * - audit_logs, system_backups (immutable compliance & backup ledgers)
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
const SCHEMA_VERSION = '018';

const snapshotSchema = z.object({
  schema_version: z.string().trim().min(1).max(32),
  exported_at: z.string().trim().min(1).max(64),
  label: z.string().trim().max(160).optional(),
  sha256: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Invalid SHA-256 checksum format.'),
  table_counts: z.record(z.string(), z.number().int().min(0)).optional(),
  total_rows: z.number().int().min(0).optional(),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

const listBackupsSchema = z.object({
  action: z.literal('list'),
  limit: z.number().int().min(1).max(100).default(30),
});

const exportBackupSchema = z.object({
  action: z.literal('export'),
  label: z.string().trim().min(2).max(160).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const validateBackupSchema = z.object({
  action: z.literal('validate'),
  snapshot: snapshotSchema,
});

const restoreBackupSchema = z.object({
  action: z.literal('restore'),
  snapshot: snapshotSchema,
  confirm_restore: z.literal(true),
  tables: z.array(z.string().trim().min(1)).optional(),
});

const backupRequestSchema = z.discriminatedUnion('action', [
  listBackupsSchema,
  exportBackupSchema,
  validateBackupSchema,
  restoreBackupSchema,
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
    if (offset >= 50_000) break; // safety guard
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

async function handleList(
  limit: number,
  res: VercelResponse
): Promise<void> {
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
  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const exportedAt = new Date().toISOString();
  const label =
    payload.label ||
    `TSL Full Snapshot (${exportedAt.slice(0, 16).replace('T', ' ')} UTC)`;

  const dataMap: Record<string, Record<string, unknown>[]> = {};
  const tableCounts: Record<string, number> = {};
  let totalRows = 0;

  // Fetch in bounded parallel chunks of 6 to avoid connection pressure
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

  // Re-order keys strictly to BACKUP_TABLE_ALLOWLIST order
  const orderedData: Record<string, Record<string, unknown>[]> = {};
  for (const table of BACKUP_TABLE_ALLOWLIST) {
    orderedData[table] = dataMap[table] ?? [];
  }

  const sha256 = computeCanonicalDataSha256(orderedData);
  const snapshotEnvelope = {
    schema_version: SCHEMA_VERSION,
    exported_at: exportedAt,
    label,
    sha256,
    table_counts: tableCounts,
    total_rows: totalRows,
    tables: [...BACKUP_TABLE_ALLOWLIST],
    data: orderedData,
  };

  const byteSize = Buffer.byteLength(JSON.stringify(snapshotEnvelope), 'utf8');

  const { data: backupRow, error: insErr } = await untyped
    .from('system_backups')
    .insert({
      label,
      backup_type: 'full_snapshot',
      schema_version: SCHEMA_VERSION,
      table_counts: tableCounts,
      total_rows: totalRows,
      byte_size: byteSize,
      sha256_hash: sha256,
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
    summary: `Exported full snapshot "${label}" (${totalRows} rows across ${BACKUP_TABLE_ALLOWLIST.length} tables, ${(byteSize / 1024).toFixed(1)} KB)`,
    metadata: {
      sha256_hash: sha256,
      total_rows: totalRows,
      byte_size: byteSize,
    },
  });

  sendJson(res, 200, {
    ok: true,
    backup: backupRow,
    byte_size: byteSize,
    snapshot: snapshotEnvelope,
  });
}

async function handleValidate(
  payload: z.infer<typeof validateBackupSchema>,
  res: VercelResponse
): Promise<void> {
  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const { snapshot } = payload;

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
  const untyped = getAdminSupabase() as unknown as SupabaseClient;
  const { snapshot } = payload;

  const computedHash = computeCanonicalDataSha256(snapshot.data);
  if (!timingSafeHexEqual(computedHash, snapshot.sha256)) {
    sendJson(res, 400, {
      ok: false,
      code: 'integrity_mismatch',
      error: 'SHA-256 checksum verification failed. Refusing to restore modified snapshot.',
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

  const results: { table: string; rows_restored: number; status: 'ok' | 'skipped' | 'error'; error?: string }[] = [];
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
    summary: `Restored snapshot (${totalRestored} rows across ${results.filter((r) => r.status === 'ok').length} tables, ${errors.length} errors)`,
    metadata: {
      sha256_hash: computedHash,
      total_rows_restored: totalRestored,
      error_count: errors.length,
      errors: errors.slice(0, 10),
    },
  });

  sendJson(res, errors.length === 0 ? 200 : 207, {
    ok: errors.length === 0,
    restored_at: restoredAt,
    sha256: computedHash,
    total_rows_restored: totalRestored,
    restored_tables: results.filter((r) => r.status === 'ok').length,
    results,
    errors,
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
        await handleValidate(parsed.data, res);
        return;
      case 'restore':
        await handleRestore(auth.user, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Backup/restore operation failed.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

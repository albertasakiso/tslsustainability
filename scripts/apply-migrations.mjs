#!/usr/bin/env node
/**
 * TSL Sustainability & TSL Academy — Idempotent Migration Runner
 * Applies sorted SQL migrations from supabase/migrations/*.sql against
 * the configured Supabase PostgreSQL database, tracks checksums in
 * private.schema_migrations, and notifies PostgREST to reload its schema cache.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'supabase', 'migrations');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env.local'));
loadEnvFile(path.join(ROOT_DIR, '.env'));

const args = process.argv.slice(2);
const force = args.includes('--force');
const onlyIdx = args.indexOf('--only');
const onlyFile = onlyIdx !== -1 ? args[onlyIdx + 1] : null;

async function connectDatabase() {
  const candidates = [
    { name: 'SESSION_POOLER_URL', url: process.env.SESSION_POOLER_URL },
    { name: 'DIRECT_URL', url: process.env.DIRECT_URL },
    { name: 'DATABASE_URL', url: process.env.DATABASE_URL },
  ].filter((c) => Boolean(c.url));

  if (candidates.length === 0) {
    throw new Error(
      'No database connection URL found. Set SESSION_POOLER_URL, DIRECT_URL, or DATABASE_URL in .env.local.'
    );
  }

  let lastErr;
  for (const candidate of candidates) {
    const client = new Client({
      connectionString: candidate.url,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      console.log(`[db] Connected via ${candidate.name}`);
      return client;
    } catch (err) {
      lastErr = err;
      console.warn(`[db] Failed connecting via ${candidate.name}: ${err.message}`);
      try {
        await client.end();
      } catch {
        // ignore cleanup error
      }
    }
  }
  throw lastErr;
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function ensureTrackingTable(client) {
  await client.query(`
    CREATE SCHEMA IF NOT EXISTS private;
    CREATE TABLE IF NOT EXISTS private.schema_migrations (
      filename text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
    REVOKE ALL ON TABLE private.schema_migrations FROM PUBLIC, anon, authenticated;
  `);
}

async function run() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  }

  let files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  if (onlyFile) {
    files = files.filter((f) => f === onlyFile);
    if (files.length === 0) {
      throw new Error(`Migration file not found: ${onlyFile}`);
    }
  }

  if (files.length === 0) {
    console.log('[migrations] No .sql files found.');
    return;
  }

  const client = await connectDatabase();
  try {
    await ensureTrackingTable(client);

    const existingRes = await client.query(
      'SELECT filename, checksum, applied_at FROM private.schema_migrations'
    );
    const appliedMap = new Map(existingRes.rows.map((r) => [r.filename, r]));

    let appliedCount = 0;
    let skippedCount = 0;

    for (const filename of files) {
      const fullPath = path.join(MIGRATIONS_DIR, filename);
      const sql = fs.readFileSync(fullPath, 'utf8');
      const checksum = sha256(sql);
      const existing = appliedMap.get(filename);

      if (existing && existing.checksum === checksum && !force) {
        console.log(`[skip] ${filename} (unchanged, checksum ${checksum.slice(0, 12)})`);
        skippedCount += 1;
        continue;
      }

      console.log(
        `[apply] ${filename} (${existing ? 'updated/forced' : 'new'}, checksum ${checksum.slice(0, 12)})...`
      );
      const started = Date.now();
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `
          INSERT INTO private.schema_migrations (filename, checksum, applied_at)
          VALUES ($1, $2, now())
          ON CONFLICT (filename) DO UPDATE
            SET checksum = EXCLUDED.checksum,
                applied_at = now()
          `,
          [filename, checksum]
        );
        await client.query('COMMIT');
        appliedCount += 1;
        console.log(`[ok] ${filename} applied in ${Date.now() - started}ms`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[error] Failed applying ${filename}:`, err.message);
        if (err.detail) console.error('  detail:', err.detail);
        if (err.hint) console.error('  hint:', err.hint);
        if (err.where) console.error('  where:', err.where);
        throw err;
      }
    }

    // Trigger PostgREST schema cache reload so Data API exposes changes immediately
    await client.query("NOTIFY pgrst, 'reload schema';");
    console.log(
      `[done] Applied: ${appliedCount}, Skipped: ${skippedCount}. PostgREST schema cache reload notified.`
    );
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});

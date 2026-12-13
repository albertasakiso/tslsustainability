#!/usr/bin/env node
/**
 * TSL Sustainability & TSL Academy — Admin Account Bootstrap Script
 * Idempotently ensures the primary Super Admin account exists in Supabase Auth
 * (using the Admin REST API with SUPABASE_SECRET_KEY) and sets
 * public.user_profiles.role = 'super_admin'.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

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

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const ADMIN_EMAIL =
  process.env.TSL_BOOTSTRAP_ADMIN_EMAIL ||
  process.env.TSL_ADMIN_EMAIL ||
  'admin@tslsustainability.com';
const ADMIN_PASSWORD =
  process.env.TSL_BOOTSTRAP_ADMIN_PASSWORD ||
  process.env.TSL_ADMIN_PASSWORD ||
  '';
const ADMIN_FULL_NAME = 'TSL Platform Administrator';

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('[fatal] SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local');
  process.exit(1);
}

if (!ADMIN_PASSWORD) {
  console.error(
    '[fatal] TSL_BOOTSTRAP_ADMIN_PASSWORD (or TSL_ADMIN_PASSWORD) must be set in .env.local'
  );
  process.exit(1);
}

async function authAdminRequest(endpoint, options = {}) {
  const resp = await fetch(`${SUPABASE_URL}/auth/v1${endpoint}`, {
    ...options,
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: resp.ok, status: resp.status, data: json };
}

async function findUserByEmail(email) {
  let page = 1;
  while (page <= 10) {
    const res = await authAdminRequest(`/admin/users?page=${page}&per_page=100`);
    if (!res.ok) {
      throw new Error(`Failed listing auth users (HTTP ${res.status}): ${JSON.stringify(res.data)}`);
    }
    const users = res.data?.users || [];
    const match = users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
    if (match) return match;
    if (users.length < 100) break;
    page += 1;
  }
  return null;
}

async function connectDatabase() {
  const candidates = [
    process.env.SESSION_POOLER_URL,
    process.env.DIRECT_URL,
    process.env.DATABASE_URL,
  ].filter(Boolean);

  for (const url of candidates) {
    const client = new Client({
      connectionString: url,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      return client;
    } catch {
      try {
        await client.end();
      } catch {
        // ignore
      }
    }
  }
  throw new Error('Unable to connect to PostgreSQL.');
}

async function run() {
  let user = await findUserByEmail(ADMIN_EMAIL);

  if (!user) {
    console.log(`[auth] Creating super_admin user ${ADMIN_EMAIL}...`);
    const created = await authAdminRequest('/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: ADMIN_FULL_NAME },
        app_metadata: { role: 'super_admin' },
      }),
    });
    if (!created.ok) {
      throw new Error(
        `Failed creating admin user (HTTP ${created.status}): ${JSON.stringify(created.data)}`
      );
    }
    user = created.data;
    console.log(`[auth] Created user id=${user.id}`);
  } else {
    console.log(`[auth] Found existing user ${ADMIN_EMAIL} (id=${user.id}); ensuring confirmed password & app_metadata...`);
    const updated = await authAdminRequest(`/admin/users/${user.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        password: ADMIN_PASSWORD,
        email_confirm: true,
        user_metadata: { ...(user.user_metadata || {}), full_name: ADMIN_FULL_NAME },
        app_metadata: { ...(user.app_metadata || {}), role: 'super_admin' },
      }),
    });
    if (!updated.ok) {
      throw new Error(
        `Failed updating admin user (HTTP ${updated.status}): ${JSON.stringify(updated.data)}`
      );
    }
    user = updated.data;
  }

  const client = await connectDatabase();
  try {
    const res = await client.query(
      `
      INSERT INTO public.user_profiles (
        id, full_name, email, phone, organization, role, is_active
      )
      VALUES ($1, $2, $3, '+233 (0) 535 065 476', 'TSL Sustainability', 'super_admin', true)
      ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        organization = EXCLUDED.organization,
        role = 'super_admin',
        is_active = true
      RETURNING id, email, role, is_active
      `,
      [user.id, ADMIN_FULL_NAME, ADMIN_EMAIL]
    );
    console.log('[db] Upserted user_profiles:', res.rows[0]);
  } finally {
    await client.end();
  }

  // Verify live sign-in with publishable key works
  const pubKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (pubKey) {
    const loginResp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: pubKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    const loginData = await loginResp.json();
    if (!loginResp.ok || !loginData?.access_token) {
      throw new Error(
        `Admin password sign-in verification failed (HTTP ${loginResp.status}): ${JSON.stringify(loginData)}`
      );
    }
    console.log(`[auth] Verified live password login for ${ADMIN_EMAIL} (HTTP 200, JWT issued).`);
  }
}

run().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});

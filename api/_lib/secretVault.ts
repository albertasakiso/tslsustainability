import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../src/lib/database.types';
import { asStringRecord, getAdminSupabase } from './supabase';

export type VaultProviderKey = 'backup_s3' | 'ops_alerts' | 'turnstile_security';

const ENC_PREFIX = 'enc:v1:';

export function isVaultEncrypted(val: string | null | undefined): boolean {
  return typeof val === 'string' && val.trim().startsWith(ENC_PREFIX);
}

function deriveVaultKey(): Buffer {
  const seed = (
    process.env.SECRETS_ENCRYPTION_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!seed) {
    throw new Error('Server encryption key unavailable: SUPABASE_SECRET_KEY must be configured.');
  }
  return crypto.createHash('sha256').update(`tsl-vault-v1:${seed}`, 'utf8').digest();
}

export function encryptVaultValue(plaintext: string): string {
  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptVaultValue(stored: string): string {
  const trimmed = (stored || '').trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith(ENC_PREFIX)) {
    return trimmed;
  }
  const rest = trimmed.slice(ENC_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = deriveVaultKey();
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecretPreview(value: string): string | null {
  const clean = (value || '').trim();
  if (!clean) return null;
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

/**
 * Merges incoming secret fields onto an existing `secret_config` JSON object,
 * encrypting every non-empty incoming value with AES-256-GCM (`enc:v1:...`),
 * preserving existing values when omitted or blank, and deleting keys set to `null`.
 */
export function encryptSecretConfigMap(
  existingRaw: unknown,
  incoming: Record<string, string | null | undefined>
): Record<string, string> {
  const merged: Record<string, string> = { ...asStringRecord(existingRaw) };
  for (const [key, rawVal] of Object.entries(incoming)) {
    if (rawVal === undefined) continue;
    if (rawVal === null) {
      delete merged[key];
      continue;
    }
    const trimmed = rawVal.trim();
    if (!trimmed) continue;
    merged[key] = isVaultEncrypted(trimmed) ? trimmed : encryptVaultValue(trimmed);
  }
  return merged;
}

/**
 * Decrypts all non-empty entries in a `secret_config` JSON object into plaintext
 * in-memory for server-side API calls only. Supports transparent fallback for
 * legacy unencrypted entries until rotated.
 */
export function decryptSecretConfigMap(raw: unknown): Record<string, string> {
  const rawMap = asStringRecord(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawMap)) {
    const plain = decryptVaultValue(v);
    if (plain) out[k] = plain;
  }
  return out;
}

/**
 * Decrypts each secret value in memory and returns ONLY masked previews
 * (e.g. `sk_t••••0a77`) safe for Admin Configuration UI badges.
 * NEVER returns raw secret keys.
 */
export function getMaskedSecretPreviews(raw: unknown): Record<string, string | null> {
  const rawMap = asStringRecord(raw);
  const masked: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(rawMap)) {
    if (!v || !v.trim()) continue;
    const plain = decryptVaultValue(v);
    masked[k] = plain ? maskSecretPreview(plain) : null;
  }
  return masked;
}

/**
 * Counts how many stored secret entries across provider rows are AES-256-GCM
 * encrypted (`enc:v1:`) versus legacy plaintext values awaiting rotation.
 */
export function countEncryptionStatus(
  rows: ReadonlyArray<{ secret_config: unknown }>
): { encrypted: number; plaintext: number } {
  let encrypted = 0;
  let plaintext = 0;
  for (const row of rows) {
    const rawMap = asStringRecord(row.secret_config);
    for (const val of Object.values(rawMap)) {
      const trimmed = (val || '').trim();
      if (!trimmed) continue;
      if (isVaultEncrypted(trimmed)) {
        encrypted += 1;
      } else {
        plaintext += 1;
      }
    }
  }
  return { encrypted, plaintext };
}

/**
 * Reads server-only secrets for internal platform integrations (`backup_s3`, `ops_alerts`)
 * stored encrypted inside `public.notification_providers.secret_config` (which is strictly
 * excluded from browser column-level grants and backup allowlists).
 */
export async function readVaultSecrets(
  providerKey: VaultProviderKey,
  supabase?: SupabaseClient<Database>
): Promise<Record<string, string>> {
  const client = supabase ?? getAdminSupabase();
  const { data } = await client
    .from('notification_providers')
    .select('secret_config')
    .eq('provider_key', providerKey)
    .maybeSingle();

  const rawMap = asStringRecord(data?.secret_config);
  const decrypted: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawMap)) {
    const plain = decryptVaultValue(v);
    if (plain) decrypted[k] = plain;
  }
  return decrypted;
}

/**
 * Persists encrypted secrets for `backup_s3` or `ops_alerts` into `notification_providers`
 * with `is_active = false, is_default = false` so they are never selected as mail/SMS relays.
 * Empty string fields preserve existing values; pass `null` explicitly to clear a key.
 */
export async function writeVaultSecrets(
  providerKey: VaultProviderKey,
  updates: Record<string, string | null | undefined>,
  supabase?: SupabaseClient<Database>
): Promise<Record<string, string>> {
  const client = supabase ?? getAdminSupabase();
  const { data: existing } = await client
    .from('notification_providers')
    .select('id, secret_config')
    .eq('provider_key', providerKey)
    .maybeSingle();

  const currentEncrypted = asStringRecord(existing?.secret_config);
  const nextEncrypted: Record<string, string> = { ...currentEncrypted };

  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined) continue;
    if (v === null) {
      delete nextEncrypted[k];
      continue;
    }
    const trimmed = v.trim();
    if (!trimmed) continue; // Keep existing secret when admin leaves masked field blank
    nextEncrypted[k] = encryptVaultValue(trimmed);
  }

  const displayName =
    providerKey === 'backup_s3'
      ? 'Internal Off-Site S3/R2 Backup Vault'
      : providerKey === 'turnstile_security'
        ? 'Internal Cloudflare Turnstile Secret Vault'
        : 'Internal Real-Time Ops Alerting Vault';

  if (existing?.id) {
    const { error } = await client
      .from('notification_providers')
      .update({
        secret_config: nextEncrypted as Json,
        is_active: false,
        is_default: false,
      })
      .eq('id', existing.id);
    if (error) throw new Error(`Unable to update vault secrets (${providerKey}): ${error.message}`);
  } else {
    const { error } = await client.from('notification_providers').insert({
      channel: 'email',
      provider_key: providerKey,
      display_name: displayName,
      description: 'Server-only encrypted credential store managed via Admin APIs.',
      is_active: false,
      is_default: false,
      public_config: { internal_vault: true } as Json,
      secret_config: nextEncrypted as Json,
    });
    if (error) throw new Error(`Unable to initialize vault secrets (${providerKey}): ${error.message}`);
  }

  const plainOut: Record<string, string> = {};
  for (const [k, v] of Object.entries(nextEncrypted)) {
    const p = decryptVaultValue(v);
    if (p) plainOut[k] = p;
  }
  return plainOut;
}

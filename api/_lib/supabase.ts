import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { z } from 'zod';
import type { Database, Json } from '../../src/lib/database.types';

export const ADMIN_ROLES: readonly string[] = [
  'super_admin',
  'admin',
  'content_manager',
  'event_coordinator',
  'finance_officer',
  'marketing_officer',
] as const;

export const FINANCE_ROLES: readonly string[] = [
  'super_admin',
  'admin',
  'finance_officer',
] as const;

export const MARKETING_ROLES: readonly string[] = [
  'super_admin',
  'admin',
  'marketing_officer',
  'event_coordinator',
] as const;

export interface VerifiedAdmin {
  id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

export type AdminAuthResult =
  | { ok: true; user: VerifiedAdmin }
  | { ok: false; status: 401 | 403 | 500; error: string };

let cachedAdminClient: SupabaseClient<Database> | null = null;

/**
 * Returns the canonical public base URL without trailing slash.
 */
export function getSiteUrl(): string {
  const raw =
    process.env.SITE_URL ||
    process.env.VITE_SITE_URL ||
    'https://tslsustainability.com';
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Server-only Supabase client authenticated with SUPABASE_SECRET_KEY.
 * NEVER import this module from browser code (`src/`).
 */
export function getAdminSupabase(): SupabaseClient<Database> {
  if (cachedAdminClient) return cachedAdminClient;

  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();

  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();

  if (!url || !secretKey) {
    throw new Error(
      'Server Supabase configuration missing: SUPABASE_URL and SUPABASE_SECRET_KEY must be set.'
    );
  }

  cachedAdminClient = createClient<Database>(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return cachedAdminClient;
}

/**
 * Verifies a Supabase Bearer JWT and checks `public.user_profiles.role`
 * against the required admin roles (never trusts user_metadata).
 */
export async function verifyAdminRequest(
  req: VercelRequest,
  allowedRoles: readonly string[] = ADMIN_ROLES
): Promise<AdminAuthResult> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Empty Bearer token.' };
  }

  try {
    const supabase = getAdminSupabase();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);

    if (userErr || !userData?.user) {
      return { ok: false, status: 401, error: 'Invalid or expired access token.' };
    }

    const { data: profile, error: profileErr } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profileErr || !profile) {
      return { ok: false, status: 403, error: 'User profile not found.' };
    }

    if (!profile.is_active) {
      return { ok: false, status: 403, error: 'Admin account is deactivated.' };
    }

    if (!allowedRoles.includes(profile.role)) {
      return {
        ok: false,
        status: 403,
        error: `Insufficient role (${profile.role}). Allowed: ${allowedRoles.join(', ')}.`,
      };
    }

    return {
      ok: true,
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        role: profile.role,
        is_active: profile.is_active,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication verification failed.';
    return { ok: false, status: 500, error: message };
  }
}

/**
 * Verifies a Supabase Bearer JWT and confirms either `super_admin` role OR
 * an explicit grant in `public.role_permissions` for ANY of `permissionKeys`.
 */
export async function verifyAnyPermissionRequest(
  req: VercelRequest,
  permissionKeys: readonly string[]
): Promise<AdminAuthResult> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Empty Bearer token.' };
  }

  try {
    const supabase = getAdminSupabase();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);

    if (userErr || !userData?.user) {
      return { ok: false, status: 401, error: 'Invalid or expired access token.' };
    }

    const { data: profile, error: profileErr } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profileErr || !profile) {
      return { ok: false, status: 403, error: 'User profile not found.' };
    }

    if (!profile.is_active) {
      return { ok: false, status: 403, error: 'Admin account is deactivated.' };
    }

    if (profile.role === 'super_admin') {
      return {
        ok: true,
        user: {
          id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          role: profile.role,
          is_active: profile.is_active,
        },
      };
    }

    const untyped = supabase as unknown as SupabaseClient;
    const { data: permRows, error: permErr } = await untyped
      .from('role_permissions')
      .select('permission')
      .eq('role', profile.role)
      .in('permission', [...permissionKeys])
      .limit(1);

    if (permErr || !Array.isArray(permRows) || permRows.length === 0) {
      return {
        ok: false,
        status: 403,
        error: `Missing required permission (${permissionKeys.join(' or ')}) for role "${profile.role}".`,
      };
    }

    return {
      ok: true,
      user: {
        id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
        role: profile.role,
        is_active: profile.is_active,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Permission verification failed.';
    return { ok: false, status: 500, error: message };
  }
}

export async function verifyPermissionRequest(
  req: VercelRequest,
  permissionKey: string
): Promise<AdminAuthResult> {
  return verifyAnyPermissionRequest(req, [permissionKey]);
}

export function sendCalendar(
  res: VercelResponse,
  status: number,
  icsContent: string,
  filename?: string,
  cacheControl = 'public, max-age=300, stale-while-revalidate=600'
): void {
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  if (filename) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '-');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.status(status).send(icsContent);
}

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Simple in-memory fixed-window rate limiter per key (suitable for single-instance / edge burst protection).
 */
export function checkRateLimit(
  key: string,
  maxRequests = 20,
  windowMs = 60_000
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = rateLimitStore.get(key);

  if (!entry || now >= entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    // Prune stale buckets occasionally to bound memory
    if (rateLimitStore.size > 2000) {
      for (const [k, v] of rateLimitStore.entries()) {
        if (now >= v.resetAt) rateLimitStore.delete(k);
      }
    }
    return { allowed: true, remaining: maxRequests - 1, retryAfterSeconds: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.count),
    retryAfterSeconds: 0,
  };
}

export interface CorsOptions {
  methods?: string;
  headers?: string;
  exposeHeaders?: string;
  origin?: string;
}

/**
 * Applies CORS headers and immediately answers OPTIONS preflight requests.
 * Returns `true` when the request was handled as OPTIONS.
 */
export function applyCors(
  req: VercelRequest,
  res: VercelResponse,
  options: CorsOptions = {}
): boolean {
  res.setHeader('Access-Control-Allow-Origin', options.origin ?? '*');
  res.setHeader(
    'Access-Control-Allow-Methods',
    options.methods ?? 'GET, POST, OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    options.headers ?? 'Content-Type, Accept, Authorization'
  );
  if (options.exposeHeaders) {
    res.setHeader('Access-Control-Expose-Headers', options.exposeHeaders);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function sendJson(
  res: VercelResponse,
  status: number,
  payload: unknown,
  cacheControl = 'no-store'
): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.status(status).json(payload);
}

export function sendMarkdown(
  res: VercelResponse,
  status: number,
  markdown: string,
  cacheControl = 'public, max-age=300, stale-while-revalidate=600'
): void {
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept, User-Agent');
  res.status(status).send(markdown);
}

export function sendXml(
  res: VercelResponse,
  status: number,
  xml: string,
  cacheControl = 'public, max-age=300, stale-while-revalidate=600'
): void {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.status(status).send(xml);
}

export function sendHtml(
  res: VercelResponse,
  status: number,
  html: string,
  cacheControl = 'public, max-age=300, stale-while-revalidate=600'
): void {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept, User-Agent');
  res.status(status).send(html);
}

export function getQueryParam(req: VercelRequest, key: string): string {
  const val = req.query?.[key];
  if (Array.isArray(val)) return (val[0] ?? '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

export const MAX_JSON_BODY_BYTES = 1_048_576; // 1 MB hard payload cap

export function assertBodyWithinLimit(
  req: VercelRequest,
  maxBytes = MAX_JSON_BODY_BYTES
): { ok: true } | { ok: false; error: string } {
  const errMsg = `Request payload exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KB).`;
  if ((req as { rawBodyTooLarge?: boolean }).rawBodyTooLarge) {
    return { ok: false, error: errMsg };
  }
  const contentLengthRaw = req.headers['content-length'];
  const contentLength =
    typeof contentLengthRaw === 'string' ? Number(contentLengthRaw) : NaN;
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, error: errMsg };
  }
  if (typeof req.body === 'string' && Buffer.byteLength(req.body, 'utf8') > maxBytes) {
    return { ok: false, error: errMsg };
  }
  if (Buffer.isBuffer(req.body) && req.body.byteLength > maxBytes) {
    return { ok: false, error: errMsg };
  }
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    try {
      const serializedBytes = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (serializedBytes > maxBytes) {
        return { ok: false, error: errMsg };
      }
    } catch {
      return { ok: false, error: 'Request payload could not be serialized.' };
    }
  }
  return { ok: true };
}

/**
 * Escapes PostgreSQL LIKE/ILIKE metacharacters so user input matches literally.
 */
export function escapeLikeExact(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

/**
 * Validates that a callback URL targets the canonical site origin (or localhost in dev).
 */
export function isAllowedCallbackUrl(candidate: string, siteUrl: string): boolean {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const siteOrigin = new URL(siteUrl).origin;
    if (parsed.origin === siteOrigin) return true;
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (isLocal && process.env.VERCEL_ENV !== 'production') return true;
    return false;
  } catch {
    return false;
  }
}

export type ParseBodyResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; issues: { path: string; message: string }[]; status?: number };

export function parseBody<T>(
  req: VercelRequest,
  schema: z.ZodType<T>,
  maxBytes = MAX_JSON_BODY_BYTES
): ParseBodyResult<T> {
  const sizeCheck = assertBodyWithinLimit(req, maxBytes);
  if (!sizeCheck.ok) {
    return {
      ok: false,
      status: 413,
      error: sizeCheck.error,
      issues: [{ path: '', message: sizeCheck.error }],
    };
  }

  let raw: unknown = req.body;
  if (typeof raw === 'string') {
    try {
      raw = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return {
        ok: false,
        error: 'Request body is not valid JSON.',
        issues: [{ path: '', message: 'Invalid JSON syntax' }],
      };
    }
  } else if (raw == null) {
    raw = {};
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return {
      ok: false,
      error: issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; '),
      issues,
    };
  }

  return { ok: true, data: parsed.data };
}

export function escapeHtml(input: string | null | undefined): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(input: string | null | undefined): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatMoney(
  amount: number | string | null | undefined,
  currency = 'GHS'
): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return `${currency} 0.00`;
  return `${currency} ${num.toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function asStringRecord(val: unknown): Record<string, string> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = String(v);
  }
  return out;
}

export function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && 'title' in item && typeof item.title === 'string') {
        return item.title;
      }
      return '';
    })
    .filter(Boolean);
}

/**
 * Best-effort audit log writer for administrative API operations.
 */
export async function logAuditEvent(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const supabase = getAdminSupabase();
    await supabase.from('audit_logs').insert({
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      summary: params.summary,
      metadata: (params.metadata ?? {}) as Json,
    });
  } catch {
    // Non-fatal: audit log failures must not abort core workflow responses.
  }
}

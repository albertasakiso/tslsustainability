import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { z } from 'zod';
import type {
  AuditLogCategory,
  AuditLogSeverity,
  Database,
  Json,
} from '../../src/lib/database.types';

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

function extractNormalizedOrigin(raw: string | undefined): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isTrustedDeployHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h) return false;
  if (h === 'tslsustainability.com' || h === 'www.tslsustainability.com') return true;
  if (h.endsWith('.tslsustainability.com') && h.length > '.tslsustainability.com'.length) {
    return true;
  }
  if (h.endsWith('.netlify.app') && h.length > '.netlify.app'.length) {
    return true;
  }
  if (h.endsWith('.vercel.app') && h.length > '.vercel.app'.length) {
    return true;
  }
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

function extractRequestHost(req?: VercelRequest): string | null {
  if (!req?.headers) return null;
  const fwd = req.headers['x-forwarded-host'];
  const rawFwd = Array.isArray(fwd) ? fwd[0] : fwd;
  if (typeof rawFwd === 'string' && rawFwd.trim()) {
    return rawFwd.split(',')[0].trim().toLowerCase();
  }
  const host = req.headers.host;
  const rawHost = Array.isArray(host) ? host[0] : host;
  if (typeof rawHost === 'string' && rawHost.trim()) {
    return rawHost.split(',')[0].trim().toLowerCase();
  }
  return null;
}

/**
 * Validates that a callback URL targets the canonical site origin, a configured
 * Netlify/Vercel deployment origin, the matching trusted deployment Host header,
 * or localhost in non-production environments — blocking third-party open redirects.
 */
export function isAllowedCallbackUrl(
  candidate: string,
  siteUrl: string,
  req?: VercelRequest
): boolean {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;

    const candidateOrigin = parsed.origin.toLowerCase();
    const candidateHost = parsed.host.toLowerCase();
    const candidateHostname = parsed.hostname.toLowerCase();

    const allowedOrigins = new Set<string>();
    const siteOrigin = extractNormalizedOrigin(siteUrl);
    if (siteOrigin) {
      allowedOrigins.add(siteOrigin);
      const siteParsed = new URL(siteOrigin);
      const siteHost = siteParsed.hostname.toLowerCase();
      if (siteHost === 'tslsustainability.com') {
        allowedOrigins.add(`${siteParsed.protocol}//www.tslsustainability.com`);
      } else if (siteHost === 'www.tslsustainability.com') {
        allowedOrigins.add(`${siteParsed.protocol}//tslsustainability.com`);
      }
    }

    const deployEnvCandidates = [
      process.env.URL,
      process.env.DEPLOY_PRIME_URL,
      process.env.DEPLOY_URL,
      process.env.NETLIFY_SITE_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//i, '')}` : undefined,
    ];
    for (const envUrl of deployEnvCandidates) {
      const origin = extractNormalizedOrigin(envUrl);
      if (origin) allowedOrigins.add(origin);
    }

    if (allowedOrigins.has(candidateOrigin)) return true;

    const isLocal =
      candidateHostname === 'localhost' ||
      candidateHostname === '127.0.0.1' ||
      candidateHostname === '[::1]' ||
      candidateHostname === '::1';

    // Allow matching trusted Netlify/Vercel/TSL deploy Host header (enables preview deploys prior to DNS transfer)
    const reqHost = extractRequestHost(req);
    if (
      reqHost &&
      reqHost === candidateHost &&
      isTrustedDeployHostname(candidateHostname) &&
      (isLocal || parsed.protocol === 'https:')
    ) {
      return true;
    }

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

const SENSITIVE_AUDIT_KEY_RE =
  /(secret|password|passphrase|auth_token|api_key|private_key|access_token|smtp_pass|webhook_hash|client_secret)/i;

function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEY_RE.test(k)) {
        out[k] = '[redacted]';
      } else {
        out[k] = sanitizeAuditValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function hashAuditIp(ip: string): string {
  const secret =
    process.env.ANTI_ABUSE_HMAC_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    'tsl-sustainability-anti-abuse-fallback-key';
  return crypto
    .createHmac('sha256', secret)
    .update(`ip:${(ip || 'unknown').trim().toLowerCase()}`)
    .digest('hex');
}

function inferAuditCategory(action: string, entityType: string): AuditLogCategory {
  const a = action.toLowerCase();
  const e = entityType.toLowerCase();
  if (a.startsWith('auth.') || e === 'user_profiles') return 'auth';
  if (a.includes('fraud') || a.includes('replay') || a.includes('mismatch') || a.includes('chargeback')) {
    return 'fraud';
  }
  if (
    a.startsWith('payment') ||
    e.startsWith('payment') ||
    e === 'invoices' ||
    e === 'credit_notes' ||
    e === 'invoice_payments'
  ) {
    return 'payment';
  }
  if (a.includes('sms') || e === 'sms_dispatch_logs') return 'sms';
  if (a.includes('email') || a.includes('newsletter') || a.includes('campaign')) return 'email';
  if (a.includes('security') || a.includes('anti_abuse') || a.includes('turnstile') || a.includes('vault')) {
    return 'security';
  }
  if (a.includes('provider') || a.includes('settings') || e === 'site_settings') return 'config';
  if (e === 'events' || e === 'event_registrations' || e === 'registration_attendees') return 'events';
  if (e === 'issued_certificates' || e === 'certificate_templates' || e === 'cookie_consents') {
    return 'compliance';
  }
  return 'system';
}

/**
 * Best-effort tamper-evident hash-chained audit log writer for administrative
 * and security API operations (`public.audit_logs` auto-computes `seq_id`,
 * `prev_hash`, and `entry_hash` via `trg_audit_logs_hash_chain`).
 */
export async function logAuditEvent(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  req?: VercelRequest;
  category?: AuditLogCategory;
  severity?: AuditLogSeverity;
  ipHash?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    const supabase = getAdminSupabase();

    let ipHash = params.ipHash ?? null;
    let userAgent = params.userAgent ?? null;
    let requestId = params.requestId ?? null;

    if (params.req) {
      if (!ipHash) {
        const clientIp = getClientIp(params.req);
        if (clientIp && clientIp !== 'unknown') {
          ipHash = hashAuditIp(clientIp);
        }
      }
      if (!userAgent) {
        const uaHeader = params.req.headers['user-agent'];
        const rawUa = Array.isArray(uaHeader) ? uaHeader[0] : uaHeader;
        if (typeof rawUa === 'string' && rawUa.trim()) {
          userAgent = rawUa.trim().slice(0, 240);
        }
      }
      if (!requestId) {
        const reqIdRaw =
          params.req.headers['x-vercel-id'] ||
          params.req.headers['x-nf-request-id'] ||
          params.req.headers['x-request-id'];
        const rawId = Array.isArray(reqIdRaw) ? reqIdRaw[0] : reqIdRaw;
        if (typeof rawId === 'string' && rawId.trim()) {
          requestId = rawId.trim().slice(0, 128);
        }
      }
    } else if (userAgent) {
      userAgent = userAgent.slice(0, 240);
    }

    const baseMeta = (sanitizeAuditValue(params.metadata ?? {}) as Record<string, unknown>) || {};
    if (params.beforeState !== undefined && params.beforeState !== null) {
      baseMeta.before_state = sanitizeAuditValue(params.beforeState);
    }
    if (params.afterState !== undefined && params.afterState !== null) {
      baseMeta.after_state = sanitizeAuditValue(params.afterState);
    }

    const category = params.category ?? inferAuditCategory(params.action, params.entityType);
    const severity: AuditLogSeverity = params.severity ?? 'info';

    await supabase.from('audit_logs').insert({
      actor_id: params.actorId ?? null,
      actor_email: params.actorEmail ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      summary: params.summary,
      category,
      severity,
      ip_hash: ipHash,
      user_agent: userAgent,
      request_id: requestId,
      metadata: baseMeta as Json,
    });
  } catch {
    // Non-fatal: audit log failures must not abort core workflow responses.
  }
}

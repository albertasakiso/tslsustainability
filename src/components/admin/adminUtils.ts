import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type {
  AuditLogCategory,
  AuditLogSeverity,
  Json,
  PaymentProviderKey,
  UserRole,
} from '../../lib/database.types';

export const ADMIN_ROLES: readonly UserRole[] = [
  'super_admin',
  'admin',
  'content_manager',
  'event_coordinator',
  'finance_officer',
  'marketing_officer',
  'viewer',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  content_manager: 'Content Manager',
  event_coordinator: 'Event Coordinator',
  finance_officer: 'Finance Officer',
  marketing_officer: 'Marketing Officer',
  viewer: 'Viewer',
  member: 'Member',
};

export const ROLE_BADGE_CLASSES: Record<UserRole, string> = {
  super_admin: 'bg-[#0C6460] text-white border-[#0C6460]',
  admin: 'bg-[#024526] text-white border-[#024526]',
  content_manager: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  event_coordinator: 'bg-sky-50 text-sky-900 border-sky-200',
  finance_officer: 'bg-amber-50 text-amber-900 border-amber-200',
  marketing_officer: 'bg-indigo-50 text-indigo-900 border-indigo-200',
  viewer: 'bg-teal-50 text-teal-900 border-teal-200',
  member: 'bg-slate-100 text-slate-700 border-slate-200',
};

export interface AdminActor {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  avatar_url?: string | null;
  phone?: string | null;
  organization?: string | null;
  job_title?: string | null;
  department?: string | null;
  must_change_password?: boolean;
  mfa_enrolled?: boolean;
  last_sign_in_at?: string | null;
  created_at?: string;
}

export function isAdminRole(role: string | null | undefined): role is UserRole {
  return Boolean(role && ADMIN_ROLES.includes(role as UserRole));
}

export interface PasswordRuleResult {
  key: 'length' | 'upper' | 'lower' | 'number' | 'symbol';
  label: string;
  met: boolean;
}

export interface PasswordEvaluation {
  valid: boolean;
  score: number;
  strengthLabel: 'Too weak' | 'Fair' | 'Strong' | 'Very strong';
  rules: PasswordRuleResult[];
}

export function evaluatePasswordStrength(password: string): PasswordEvaluation {
  const rules: PasswordRuleResult[] = [
    { key: 'length', label: 'At least 10 characters', met: password.length >= 10 },
    { key: 'upper', label: 'One uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
    { key: 'lower', label: 'One lowercase letter (a–z)', met: /[a-z]/.test(password) },
    { key: 'number', label: 'One number (0–9)', met: /\d/.test(password) },
    { key: 'symbol', label: 'One special character (!@#$…)', met: /[^A-Za-z0-9]/.test(password) },
  ];

  const metCount = rules.filter((r) => r.met).length;
  const valid = metCount === rules.length;
  const strengthLabel: PasswordEvaluation['strengthLabel'] = !valid
    ? metCount >= 3
      ? 'Fair'
      : 'Too weak'
    : password.length >= 14
      ? 'Very strong'
      : 'Strong';

  return {
    valid,
    score: metCount,
    strengthLabel,
    rules,
  };
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

export function formatCurrency(amount: number | null | undefined, currency = 'GHS'): string {
  const numeric = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-GH', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric);
  } catch {
    return `${currency.toUpperCase()} ${new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numeric)}`;
  }
}

export function formatNumber(value: number | null | undefined): string {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US').format(numeric);
}

export function formatPercent(numerator: number, denominator: number): string {
  if (!denominator || denominator <= 0) return '0.0%';
  return new Intl.NumberFormat('en-US', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(numerator / denominator);
}

export function formatDate(value: string | null | undefined, includeTime = false): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(
    'en-GB',
    includeTime
      ? {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }
      : {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }
  ).format(parsed);
}

export function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalDateTimeInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function generateCode(prefix: string, length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < length; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${suffix}`;
}

export async function logAudit(
  actor: AdminActor | null,
  entry: {
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
    category?: AuditLogCategory;
    severity?: AuditLogSeverity;
  }
): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      actor_id: actor?.id ?? null,
      actor_email: actor?.email ?? null,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      summary: entry.summary,
      metadata: (entry.metadata ?? {}) as Json,
      ...(entry.category ? { category: entry.category } : {}),
      ...(entry.severity ? { severity: entry.severity } : {}),
    });
  } catch {
    // Non-blocking audit logging; primary operation should not fail on telemetry errors
  }
}

export async function logAuthEvent(
  action: 'sign_in' | 'password_changed' | 'password_reset_requested',
  summary?: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    await supabase.rpc('log_auth_event', {
      p_action: action,
      p_summary: summary ?? null,
      p_metadata: (metadata ?? {}) as Json,
    });
  } catch {
    // Non-blocking auth audit logging
  }
}

export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export interface ApiCallResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

export async function callAdminApi<T extends Record<string, unknown>>(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<ApiCallResult<T>> {
  try {
    const token = await getAccessToken();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: response.status,
        error:
          response.status === 404
            ? `Serverless endpoint ${endpoint} is unavailable in standalone Vite preview. Run via npm run dev or deploy to execute live server integrations.`
            : `Unexpected non-JSON response (HTTP ${response.status}) from ${endpoint}.`,
      };
    }

    const body = (await response.json()) as T & { ok?: boolean; error?: string; message?: string };
    if (!response.ok || body.ok === false) {
      return {
        ok: false,
        status: response.status,
        data: body,
        error: body.error || body.message || `Request failed (HTTP ${response.status}).`,
      };
    }

    return { ok: true, status: response.status, data: body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network request failed.',
    };
  }
}

export interface AdminPaymentProviderViewRow {
  id: string;
  provider_key: PaymentProviderKey;
  display_name: string;
  description: string | null;
  supported_currencies: Json;
  supported_methods: Json;
  is_active: boolean;
  is_default: boolean;
  mode: 'sandbox' | 'live';
  public_config: Json;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_test_message: string | null;
  updated_at: string;
}

export interface AdminNotificationProviderViewRow {
  id: string;
  channel: 'email' | 'sms';
  provider_key: string;
  display_name: string;
  description: string | null;
  is_active: boolean;
  is_default: boolean;
  public_config: Json;
  sender_name: string | null;
  sender_address_or_id: string | null;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_test_message: string | null;
  updated_at: string;
}

const untypedClient = supabase as unknown as SupabaseClient;

export async function fetchAdminPaymentProviders(): Promise<{
  data: AdminPaymentProviderViewRow[];
  error: string | null;
}> {
  const { data, error } = await untypedClient
    .from('admin_payment_providers')
    .select('*')
    .order('is_default', { ascending: false })
    .order('display_name', { ascending: true });

  if (error) {
    return { data: [], error: error.message };
  }
  return { data: (data ?? []) as AdminPaymentProviderViewRow[], error: null };
}

export async function fetchAdminNotificationProviders(
  channel?: 'email' | 'sms'
): Promise<{
  data: AdminNotificationProviderViewRow[];
  error: string | null;
}> {
  let query = untypedClient
    .from('admin_notification_providers')
    .select('*')
    .order('is_default', { ascending: false })
    .order('display_name', { ascending: true });

  if (channel) {
    query = query.eq('channel', channel);
  }

  const { data, error } = await query;
  if (error) {
    return { data: [], error: error.message };
  }
  return { data: (data ?? []) as AdminNotificationProviderViewRow[], error: null };
}

export function asRecord(value: Json | unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function asStringArray(value: Json | unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter((item) => item.trim().length > 0);
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function parseCsvText(csvText: string): Record<string, string>[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (char === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (char === '\n' || char === '\r') {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.length > 0));
  if (nonEmpty.length < 2) return [];

  const headerKeys = nonEmpty[0].map((h) =>
    h
      .replace(/^\uFEFF/, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
  );

  return nonEmpty.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    headerKeys.forEach((key, idx) => {
      if (key) obj[key] = cells[idx] ?? '';
    });
    return obj;
  });
}

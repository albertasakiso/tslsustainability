import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Fingerprint,
  Globe,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Play,
  Power,
  RefreshCw,
  Save,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
  Webhook,
  Wrench,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type {
  AuditLogCategory,
  AuditLogSeverity,
  TableRow,
} from '../../../lib/database.types';
import {
  DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS,
  PAYMENT_WEBHOOK_PATHS,
  PAYMENT_WEBHOOK_REQUIRED_EVENTS,
  PAYSTACK_OFFICIAL_WEBHOOK_IPS,
  isValidTurnstileSecretKey,
  isValidTurnstileSiteKey,
  maskPhoneNumber,
  normalizePaymentSmsSecuritySettings,
  validatePaymentKeyParity,
  validateSmsProviderConfig,
  type AuditChainVerificationResult,
  type PaymentSmsSecuritySettings,
  type PaymentWebhookProviderKey,
  type ProviderDiagnosticCheck,
  type ProviderDiagnosticReport,
  type TurnstileEnforcementMode,
} from '../../../lib/paymentSecurity';
import { writeCachedSiteSettings } from '../../../context/CmsContext';
import { useAdmin, useAdminSearchParams } from '../../../components/admin/AdminContext';
import { AdminDataTable, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  asRecord,
  callAdminApi,
  fetchAdminNotificationProviders,
  fetchAdminPaymentProviders,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  logAudit,
  toLocalDateTimeInput,
  type AdminNotificationProviderViewRow,
  type AdminPaymentProviderViewRow,
} from '../../../components/admin/adminUtils';

type SiteSettingsRow = TableRow<'site_settings'>;
type AuditLogRow = TableRow<'audit_logs'>;
type AntiAbuseSettingsRow = TableRow<'email_anti_abuse_settings'>;
type AntiAbuseLogRow = TableRow<'email_anti_abuse_logs'>;
type PaymentFraudEventRow = TableRow<'payment_fraud_events'>;
type PaymentWebhookEventRow = TableRow<'payment_webhook_events'>;
type SmsDispatchLogRow = TableRow<'sms_dispatch_logs'>;
type SystemTab = 'payments' | 'email' | 'anti-abuse' | 'sms' | 'alerts' | 'maintenance' | 'audit';
type AuditSubView = 'chain' | 'fraud_webhooks' | 'sms_ledger';

interface MaskedSecretMeta {
  masked?: string | null;
  preview?: string | null;
  encrypted?: boolean;
  source?: string;
}

interface EncryptedSummaryState {
  payment_encrypted: number;
  payment_plaintext: number;
  notification_encrypted: number;
  notification_plaintext: number;
}

type PaymentSecurityStatusPayload = {
  ok: boolean;
  settings?: Partial<PaymentSmsSecuritySettings>;
  masked_payment_secrets?: Record<string, Record<string, string | MaskedSecretMeta | null>>;
  masked_notification_secrets?: Record<string, Record<string, string | MaskedSecretMeta | null>>;
  encrypted_summary?: Partial<EncryptedSummaryState>;
  today_sms_count?: number;
  today_sms_blocked_count?: number;
  fraud_events?: PaymentFraudEventRow[];
  webhook_events?: PaymentWebhookEventRow[];
  sms_logs?: SmsDispatchLogRow[];
};

interface DiagnosticPanelEntry {
  report?: ProviderDiagnosticReport;
  checks?: ProviderDiagnosticCheck[];
  latency_ms?: number | null;
  balance?: string | null;
  tested_at?: string;
  message?: string;
  kind: 'diagnostic' | 'sandbox_probe' | 'webhook_self_test';
  ok?: boolean;
}

type TurnstileReadinessResult = {
  ok: boolean;
  tested_at: string;
  captcha_mode_active?: string;
  turnstile_enforcement_mode?: string;
  checks: ProviderDiagnosticCheck[];
  message: string;
};

type OpsAlertEventKey =
  | 'payment_challenge_created'
  | 'po_submitted'
  | 'webhook_signature_failed'
  | 'health_degraded'
  | 'offsite_backup_completed';

interface OpsAlertConfigState {
  enabled: boolean;
  slack_enabled: boolean;
  teams_enabled: boolean;
  whatsapp_enabled: boolean;
  events: Record<OpsAlertEventKey, boolean>;
}

interface OpsAlertSecretsSavedState {
  slack_webhook_url: boolean;
  teams_webhook_url: boolean;
  whatsapp_phone_number_id: boolean;
  whatsapp_access_token: boolean;
  whatsapp_recipient_phone: boolean;
  previews: Partial<
    Record<
      | 'slack_webhook_url'
      | 'teams_webhook_url'
      | 'whatsapp_phone_number_id'
      | 'whatsapp_access_token'
      | 'whatsapp_recipient_phone',
      string | null
    >
  >;
}

interface OpsAlertChannelResult {
  attempted: boolean;
  ok: boolean;
  status?: number;
  message: string;
}

interface OpsAlertTestSummary {
  testedAt: string;
  dispatched: boolean;
  skippedReason?: string;
  channels: {
    slack: OpsAlertChannelResult;
    teams: OpsAlertChannelResult;
    whatsapp: OpsAlertChannelResult;
  };
}

const INTERNAL_VAULT_PROVIDER_KEYS = new Set<string>([
  'backup_s3',
  'ops_alerts',
  'turnstile_security',
]);

const DEFAULT_OPS_ALERT_CONFIG: OpsAlertConfigState = {
  enabled: false,
  slack_enabled: false,
  teams_enabled: false,
  whatsapp_enabled: false,
  events: {
    payment_challenge_created: true,
    po_submitted: true,
    webhook_signature_failed: true,
    health_degraded: true,
    offsite_backup_completed: true,
  },
};

const OPS_ALERT_EVENT_META: {
  key: OpsAlertEventKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'payment_challenge_created',
    label: 'Payment Challenge Created',
    description:
      'Notify finance and operations when a delegate or client opens a payment dispute or mismatch case.',
  },
  {
    key: 'po_submitted',
    label: 'Corporate PO Submitted',
    description:
      'Notify finance immediately when an organisation submits a Purchase Order for Net-15 or Net-30 review.',
  },
  {
    key: 'webhook_signature_failed',
    label: 'Webhook Signature Failure',
    description:
      'Trigger a high-priority security alert whenever a payment gateway webhook fails HMAC signature checks.',
  },
  {
    key: 'health_degraded',
    label: 'Platform Health Degraded',
    description:
      'Alert technical leads if health endpoints or scheduled jobs detect database or API degradation.',
  },
  {
    key: 'offsite_backup_completed',
    label: 'Off-Site Backup Completed',
    description:
      'Confirm whenever an encrypted S3 or Cloudflare R2 off-site snapshot upload finishes.',
  },
];

function normalizeOpsAlertConfig(raw: unknown): OpsAlertConfigState {
  const rec = asRecord(raw);
  const ev = asRecord(rec.events);
  return {
    enabled: Boolean(rec.enabled),
    slack_enabled: Boolean(rec.slack_enabled),
    teams_enabled: Boolean(rec.teams_enabled),
    whatsapp_enabled: Boolean(rec.whatsapp_enabled),
    events: {
      payment_challenge_created:
        typeof ev.payment_challenge_created === 'boolean' ? ev.payment_challenge_created : true,
      po_submitted: typeof ev.po_submitted === 'boolean' ? ev.po_submitted : true,
      webhook_signature_failed:
        typeof ev.webhook_signature_failed === 'boolean' ? ev.webhook_signature_failed : true,
      health_degraded: typeof ev.health_degraded === 'boolean' ? ev.health_degraded : true,
      offsite_backup_completed:
        typeof ev.offsite_backup_completed === 'boolean' ? ev.offsite_backup_completed : true,
    },
  };
}

function parseOpsAlertSecretsStatus(data: Record<string, unknown>): OpsAlertSecretsSavedState {
  const configuredKeys = Array.isArray(data.configured_secrets)
    ? data.configured_secrets.map((v) => String(v))
    : Array.isArray(data.configured_keys)
      ? data.configured_keys.map((v) => String(v))
      : [];
  const secObj = asRecord(
    data.secrets_configured ?? data.secrets_status ?? data.secrets ?? data.secret_status
  );
  const prevObj = asRecord(
    data.masked ?? data.secret_previews ?? data.previews ?? secObj.previews
  );

  const readPrev = (
    key:
      | 'slack_webhook_url'
      | 'teams_webhook_url'
      | 'whatsapp_phone_number_id'
      | 'whatsapp_access_token'
      | 'whatsapp_recipient_phone'
  ): string | null => {
    const val = prevObj[key];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  };

  const hasKey = (
    key:
      | 'slack_webhook_url'
      | 'teams_webhook_url'
      | 'whatsapp_phone_number_id'
      | 'whatsapp_access_token'
      | 'whatsapp_recipient_phone',
    altFlag?: string
  ): boolean => {
    return Boolean(
      secObj[key] ??
        (altFlag ? data[altFlag] : undefined) ??
        data[`has_${key}`] ??
        secObj[`has_${key}`] ??
        readPrev(key) ??
        configuredKeys.includes(key)
    );
  };

  return {
    slack_webhook_url: hasKey('slack_webhook_url', 'slack_configured'),
    teams_webhook_url: hasKey('teams_webhook_url', 'teams_configured'),
    whatsapp_phone_number_id: hasKey('whatsapp_phone_number_id'),
    whatsapp_access_token: hasKey('whatsapp_access_token'),
    whatsapp_recipient_phone: hasKey('whatsapp_recipient_phone'),
    previews: {
      slack_webhook_url: readPrev('slack_webhook_url'),
      teams_webhook_url: readPrev('teams_webhook_url'),
      whatsapp_phone_number_id: readPrev('whatsapp_phone_number_id'),
      whatsapp_access_token: readPrev('whatsapp_access_token'),
      whatsapp_recipient_phone: readPrev('whatsapp_recipient_phone'),
    },
  };
}

function parseChannelDeliveryStatus(raw: unknown): OpsAlertChannelResult {
  const rec = asRecord(raw);
  return {
    attempted: Boolean(rec.attempted),
    ok: Boolean(rec.ok),
    status: typeof rec.status === 'number' ? rec.status : undefined,
    message: typeof rec.message === 'string' ? rec.message : 'No status message returned.',
  };
}

type AntiAbuseStatusPayload = {
  ok: boolean;
  settings: AntiAbuseSettingsRow;
  failed_closed: boolean;
  turnstile_secret_configured: boolean;
  turnstile_site_key_effective: string | null;
  captcha_mode: 'turnstile' | 'svg_math';
  today_outbound_email_count: number;
  daily_outbound_email_cap: number;
  turnstile_enforcement_mode?: TurnstileEnforcementMode;
  turnstile_secret_source?: 'env' | 'vault' | 'none';
  turnstile_secret_masked?: string | null;
  turnstile_site_key_valid?: boolean;
  turnstile_ready_after_transfer?: boolean;
};

const DEFAULT_ENCRYPTED_SUMMARY: EncryptedSummaryState = {
  payment_encrypted: 0,
  payment_plaintext: 0,
  notification_encrypted: 0,
  notification_plaintext: 0,
};

function isWebhookProviderKey(key: string): key is PaymentWebhookProviderKey {
  return key === 'paystack' || key === 'stripe' || key === 'flutterwave' || key === 'hubtel';
}

function extractMaskedSecret(
  map: Record<string, Record<string, string | MaskedSecretMeta | null>>,
  providerKey: string,
  fieldKey: string
): { masked: string | null; encrypted: boolean } {
  const prov = map[providerKey];
  if (!prov) return { masked: null, encrypted: false };
  const raw =
    prov[fieldKey] ??
    (providerKey === 'flutterwave' && fieldKey === 'webhook_hash'
      ? prov.webhook_secret_hash ?? prov.webhook_secret
      : undefined);
  if (typeof raw === 'string' && raw.trim()) {
    return { masked: raw.trim(), encrypted: true };
  }
  if (raw && typeof raw === 'object') {
    const text = (raw.masked ?? raw.preview ?? '').toString().trim();
    return {
      masked: text || null,
      encrypted: typeof raw.encrypted === 'boolean' ? raw.encrypted : Boolean(text),
    };
  }
  return { masked: null, encrypted: false };
}

function formatBalanceDisplay(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return `${formatNumber(raw)} credits`;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const amount = rec.balance ?? rec.credit ?? rec.credits ?? rec.amount ?? rec.sms_balance;
    const currency = typeof rec.currency === 'string' && rec.currency.trim() ? rec.currency.trim() : '';
    if (typeof amount === 'number' && Number.isFinite(amount)) {
      return currency ? `${currency} ${formatNumber(amount)}` : `${formatNumber(amount)} credits`;
    }
    if (typeof amount === 'string' && amount.trim()) {
      return currency ? `${currency} ${amount.trim()}` : amount.trim();
    }
  }
  return null;
}

function getAuditSeverityMeta(sev?: AuditLogSeverity | string | null): {
  label: string;
  tone: AdminTone;
} {
  const key = (sev || 'info').toLowerCase();
  if (key === 'critical') return { label: 'Critical', tone: 'rose' };
  if (key === 'high') return { label: 'High', tone: 'rose' };
  if (key === 'warning') return { label: 'Warning', tone: 'amber' };
  return { label: 'Info', tone: 'slate' };
}

const DB_AUDIT_CATEGORY_META: Record<AuditLogCategory, { label: string; tone: AdminTone }> = {
  auth: { label: 'Authentication', tone: 'sky' },
  payment: { label: 'Payment', tone: 'teal' },
  sms: { label: 'SMS', tone: 'sky' },
  email: { label: 'Email', tone: 'emerald' },
  fraud: { label: 'Fraud Guard', tone: 'rose' },
  security: { label: 'Security', tone: 'amber' },
  config: { label: 'Configuration', tone: 'teal' },
  admin: { label: 'Admin', tone: 'forest' },
  cms: { label: 'CMS & Catalog', tone: 'emerald' },
  events: { label: 'Events & Certs', tone: 'sky' },
  compliance: { label: 'Compliance', tone: 'slate' },
  system: { label: 'System', tone: 'slate' },
};

function getAuditRowCategoryMeta(row: AuditLogRow): {
  key: string;
  label: string;
  tone: AdminTone;
} {
  const dbCat = row.category;
  if (dbCat && DB_AUDIT_CATEGORY_META[dbCat]) {
    return { key: dbCat, ...DB_AUDIT_CATEGORY_META[dbCat] };
  }
  const fallback = classifyAuditAction(row);
  return { key: fallback.key, label: fallback.label, tone: fallback.tone };
}

function getSmsStatusMeta(status: string): { label: string; tone: AdminTone } {
  const k = (status || '').toLowerCase();
  if (k === 'sent') return { label: 'Sent', tone: 'emerald' };
  if (k === 'blocked') return { label: 'Blocked', tone: 'rose' };
  if (k === 'failed') return { label: 'Failed', tone: 'amber' };
  if (k === 'test') return { label: 'Test', tone: 'sky' };
  return { label: status || 'Unknown', tone: 'slate' };
}

function getWebhookStatusMeta(status: string): { label: string; tone: AdminTone } {
  const k = (status || '').toLowerCase();
  if (k === 'processed') return { label: 'Processed', tone: 'emerald' };
  if (k === 'failed') return { label: 'Failed', tone: 'rose' };
  if (k === 'ignored') return { label: 'Ignored', tone: 'amber' };
  if (k === 'received') return { label: 'Received', tone: 'sky' };
  return { label: status || 'Unknown', tone: 'slate' };
}

function formatEventSlug(raw: string): string {
  return (raw || '')
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

interface CronExecutionSummary {
  executedAt: string;
  eventRemindersDispatched: number | null;
  eventRemindersDetail: string | null;
  overdueInvoicesTransitioned: number | null;
  overdueInvoicesDetail: string | null;
  campaignsProcessed: number | null;
  campaignsDetail: string | null;
  errors: string[];
  raw: Record<string, unknown>;
}

function readNumericField(obj: unknown, keys: string[]): number | null {
  if (typeof obj === 'number' && Number.isFinite(obj)) return obj;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    const val = rec[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

function parseCronExecutionSummary(data: Record<string, unknown>): CronExecutionSummary {
  const root =
    (data.summary && typeof data.summary === 'object' && !Array.isArray(data.summary)
      ? (data.summary as Record<string, unknown>)
      : null) ??
    (data.results && typeof data.results === 'object' && !Array.isArray(data.results)
      ? (data.results as Record<string, unknown>)
      : null) ??
    (data.jobs && typeof data.jobs === 'object' && !Array.isArray(data.jobs)
      ? (data.jobs as Record<string, unknown>)
      : null) ??
    data;

  const remObj =
    root.event_reminders ??
    root.reminders ??
    data.event_reminders ??
    data.reminders;
  const invObj =
    root.overdue_invoices ??
    root.invoices ??
    data.overdue_invoices ??
    data.invoices;
  const campObj =
    root.marketing_campaigns ??
    root.scheduled_campaigns ??
    root.campaigns ??
    data.marketing_campaigns ??
    data.scheduled_campaigns ??
    data.campaigns;

  const eventRemindersDispatched =
    readNumericField(remObj, ['dispatched', 'sent', 'emails_sent', 'count', 'total']) ??
    readNumericField(root, ['event_reminders_dispatched', 'reminders_dispatched', 'reminders_sent']) ??
    readNumericField(data, ['event_reminders_dispatched', 'reminders_dispatched', 'reminders_sent']);

  const remSms = readNumericField(remObj, ['sms_sent', 'sms_dispatched']);
  const remSkipped = readNumericField(remObj, ['skipped']);
  const remParts: string[] = [];
  if (remSms !== null && remSms > 0) remParts.push(`${formatNumber(remSms)} SMS`);
  if (remSkipped !== null && remSkipped > 0) remParts.push(`${formatNumber(remSkipped)} skipped`);

  const overdueInvoicesTransitioned =
    readNumericField(invObj, ['transitioned', 'marked_overdue', 'updated', 'count', 'total']) ??
    readNumericField(root, ['overdue_invoices_transitioned', 'invoices_transitioned', 'overdue_transitioned']) ??
    readNumericField(data, ['overdue_invoices_transitioned', 'invoices_transitioned', 'overdue_transitioned']);

  const invReminded = readNumericField(invObj, ['reminded', 'reminders_sent', 'notified']);
  const invParts: string[] = [];
  if (invReminded !== null) invParts.push(`${formatNumber(invReminded)} finance reminder(s) sent`);

  const campaignsProcessed =
    readNumericField(campObj, ['processed', 'resumed', 'campaigns_processed', 'sent', 'count', 'total']) ??
    readNumericField(root, ['campaigns_processed', 'campaigns_resumed', 'marketing_campaigns_processed']) ??
    readNumericField(data, ['campaigns_processed', 'campaigns_resumed', 'marketing_campaigns_processed']);

  const campDelivered = readNumericField(campObj, ['delivered', 'messages_sent', 'recipients_delivered']);
  const campParts: string[] = [];
  if (campDelivered !== null) campParts.push(`${formatNumber(campDelivered)} recipient delivery(ies)`);

  const rawErrors = Array.isArray(data.errors)
    ? data.errors
    : Array.isArray(root.errors)
      ? root.errors
      : [];
  const errors = rawErrors.map((e) =>
    typeof e === 'string' ? e : e && typeof e === 'object' ? JSON.stringify(e) : String(e)
  );

  const executedAt = String(
    data.executed_at ??
      data.timestamp ??
      data.completed_at ??
      data.ran_at ??
      root.executed_at ??
      new Date().toISOString()
  );

  return {
    executedAt,
    eventRemindersDispatched,
    eventRemindersDetail: remParts.length > 0 ? remParts.join(' · ') : null,
    overdueInvoicesTransitioned,
    overdueInvoicesDetail: invParts.length > 0 ? invParts.join(' · ') : null,
    campaignsProcessed,
    campaignsDetail: campParts.length > 0 ? campParts.join(' · ') : null,
    errors,
    raw: data,
  };
}

const ANTI_ABUSE_EVENT_META: Record<string, { label: string; tone: AdminTone }> = {
  master_switch_blocked: { label: 'Master Switch Blocked', tone: 'rose' },
  unverified_reply_blocked: { label: 'Unconfirmed Reply Blocked', tone: 'amber' },
  daily_cap_blocked: { label: 'Daily Cap Blocked', tone: 'rose' },
  fail_closed_blocked: { label: 'Fail-Closed Blocked', tone: 'rose' },
  captcha_failed: { label: 'CAPTCHA Failed', tone: 'rose' },
  rate_limited: { label: 'Rate Limited (429)', tone: 'amber' },
  honeypot_triggered: { label: 'Honeypot Triggered', tone: 'rose' },
  timing_too_fast: { label: 'Timing Too Fast', tone: 'amber' },
  outbound_allowed: { label: 'Outbound Allowed', tone: 'emerald' },
  submission_accepted: { label: 'Submission Accepted', tone: 'teal' },
  settings_updated: { label: 'Policy Updated', tone: 'sky' },
};

function getAntiAbuseEventMeta(eventType: string): { label: string; tone: AdminTone } {
  const key = (eventType || '').toLowerCase();
  if (ANTI_ABUSE_EVENT_META[key]) return ANTI_ABUSE_EVENT_META[key];
  const label = key
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  if (key.includes('block') || key.includes('fail') || key.includes('honeypot')) {
    return { label: label || eventType, tone: 'rose' };
  }
  if (key.includes('rate') || key.includes('timing')) {
    return { label: label || eventType, tone: 'amber' };
  }
  if (key.includes('allow') || key.includes('accept')) {
    return { label: label || eventType, tone: 'emerald' };
  }
  return { label: label || eventType, tone: 'slate' };
}

const PAYMENT_SECRET_FIELDS: Record<string, { key: string; label: string }[]> = {
  paystack: [
    { key: 'secret_key', label: 'Secret Key (sk_test_… / sk_live_…)' },
    { key: 'webhook_secret', label: 'Webhook Signing Secret' },
  ],
  hubtel: [
    { key: 'client_id', label: 'Hubtel API Client ID' },
    { key: 'client_secret', label: 'Hubtel API Client Secret' },
  ],
  flutterwave: [
    { key: 'secret_key', label: 'Secret Key (FLWSECK-…)' },
    { key: 'encryption_key', label: 'Encryption Key' },
    { key: 'webhook_hash', label: 'Webhook Secret Hash' },
  ],
  stripe: [
    { key: 'secret_key', label: 'Secret Key (sk_test_… / sk_live_…)' },
    { key: 'webhook_secret', label: 'Webhook Secret (whsec_…)' },
  ],
  bank_transfer: [],
};

const PAYMENT_PUBLIC_FIELDS: Record<
  string,
  { key: string; label: string; placeholder?: string }[]
> = {
  paystack: [
    { key: 'public_key', label: 'Public Key', placeholder: 'pk_test_… or pk_live_…' },
    { key: 'callback_path', label: 'Callback Path', placeholder: '/events/payment-callback' },
  ],
  hubtel: [
    { key: 'merchant_account_number', label: 'Merchant Account Number (POS Sales ID)' },
    { key: 'checkout_url', label: 'Checkout Endpoint URL' },
  ],
  flutterwave: [
    { key: 'public_key', label: 'Public Key', placeholder: 'FLWPUBK-…' },
    {
      key: 'payment_options',
      label: 'Payment Options',
      placeholder: 'card,mobilemoneyghana,banktransfer',
    },
  ],
  stripe: [
    { key: 'publishable_key', label: 'Publishable Key', placeholder: 'pk_test_… or pk_live_…' },
  ],
  bank_transfer: [
    { key: 'bank_name', label: 'Bank Name', placeholder: 'e.g. Ecobank Ghana / Stanbic Bank' },
    { key: 'account_name', label: 'Account Name', placeholder: 'TSL Sustainability' },
    { key: 'account_number', label: 'Account Number' },
    { key: 'branch', label: 'Branch', placeholder: 'Accra' },
    { key: 'swift_code', label: 'SWIFT / BIC Code' },
    { key: 'instructions', label: 'Transfer Instructions' },
  ],
};

const NOTIF_SECRET_FIELDS: Record<string, { key: string; label: string }[]> = {
  brevo: [
    { key: 'smtp_user', label: 'Brevo SMTP Relay Login (smtp_user)' },
    { key: 'smtp_pass', label: 'Brevo SMTP Relay Key (smtp_pass)' },
    { key: 'api_key', label: 'Brevo REST API v3 Key (optional, xkeysib-…)' },
  ],
  resend: [{ key: 'api_key', label: 'Resend API Key (re_…)' }],
  custom_smtp: [
    { key: 'username', label: 'SMTP Auth Username' },
    { key: 'password', label: 'SMTP Auth Password' },
  ],
  arkesel: [{ key: 'api_key', label: 'Arkesel API Key' }],
  hubtel_sms: [
    { key: 'client_id', label: 'Hubtel SMS Client ID' },
    { key: 'client_secret', label: 'Hubtel SMS Client Secret' },
  ],
  mnotify: [{ key: 'api_key', label: 'mNotify API Key' }],
  twilio: [
    { key: 'account_sid', label: 'Twilio Account SID' },
    { key: 'auth_token', label: 'Twilio Auth Token' },
  ],
};

type AuditCategoryKey =
  | 'sign_in'
  | 'password_changed'
  | 'user_invited'
  | 'role_changed'
  | 'bulk_action'
  | 'cms'
  | 'events'
  | 'providers'
  | 'compliance'
  | 'other';

function classifyAuditAction(row: AuditLogRow): {
  key: AuditCategoryKey;
  label: string;
  tone: AdminTone;
} {
  const a = (row.action || '').toLowerCase();
  const e = (row.entity_type || '').toLowerCase();
  if (a === 'sign_in' || a.includes('sign_in')) {
    return { key: 'sign_in', label: 'Sign In', tone: 'sky' };
  }
  if (a.includes('password')) {
    return { key: 'password_changed', label: 'Password Security', tone: 'amber' };
  }
  if (a.includes('role') || a.includes('rbac') || a.includes('permission')) {
    return { key: 'role_changed', label: 'Role & Access', tone: 'forest' };
  }
  if (
    a === 'user_invited' ||
    a.includes('user_invited') ||
    a.includes('user_created') ||
    a.includes('user_deactivat') ||
    a.includes('user_reactivat') ||
    a.includes('user_delet') ||
    e === 'user_profiles' ||
    e === 'user_profile'
  ) {
    return { key: 'user_invited', label: 'User Account', tone: 'teal' };
  }
  if (a === 'bulk_action' || a.includes('bulk')) {
    return { key: 'bulk_action', label: 'Bulk Action', tone: 'amber' };
  }
  if (
    e.includes('provider') ||
    a.includes('payment_provider') ||
    a.includes('notification_provider')
  ) {
    return { key: 'providers', label: 'Provider Config', tone: 'teal' };
  }
  if (
    e.includes('cms') ||
    e === 'site_settings' ||
    e === 'services' ||
    e === 'academy_programs'
  ) {
    return { key: 'cms', label: 'CMS & Catalog', tone: 'emerald' };
  }
  if (
    e.includes('event') ||
    e.includes('certificate') ||
    e.includes('attendance') ||
    a.includes('calendar_invite')
  ) {
    return { key: 'events', label: 'Events & Certs', tone: 'sky' };
  }
  if (
    e.includes('accessibility') ||
    e.includes('cookie_consent') ||
    e.includes('inquir') ||
    e.includes('career') ||
    e.includes('news') ||
    e.includes('gallery')
  ) {
    return { key: 'compliance', label: 'Content & Compliance', tone: 'slate' };
  }
  return { key: 'other', label: 'System', tone: 'slate' };
}

export function SystemConfigManager() {
  const { actor, hasPermission, isSuperAdmin, notify, refreshMaintenance } = useAdmin();
  const [searchParams, setSearchParams] = useAdminSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: SystemTab =
    rawTab === 'email' ||
    rawTab === 'anti-abuse' ||
    rawTab === 'sms' ||
    rawTab === 'alerts' ||
    rawTab === 'maintenance' ||
    rawTab === 'audit'
      ? rawTab
      : rawTab === 'users'
        ? 'audit'
        : 'payments';

  const canManageSettings = isSuperAdmin || hasPermission('settings.manage');
  const canViewSettings = canManageSettings || hasPermission('settings.view');
  const canManageFinance = isSuperAdmin || hasPermission('finance.manage');
  const canManageMarketing = isSuperAdmin || hasPermission('marketing.manage');
  const canEditPayments = canManageFinance || canManageSettings;
  const canEditNotifs = canManageMarketing || canManageSettings;
  const canManageAntiAbuse = isSuperAdmin || actor.role === 'admin';
  const canManageSecurityControls = canManageAntiAbuse;
  const canViewAudit = isSuperAdmin || hasPermission('audit.view');
  const canViewSecurityStatus =
    canEditPayments || canEditNotifs || canManageAntiAbuse || canViewAudit;

  const rawSubTab = searchParams.get('subtab');
  const auditSubView: AuditSubView =
    rawSubTab === 'fraud_webhooks' || rawSubTab === 'sms_ledger' ? rawSubTab : 'chain';

  const setAuditSubView = (sub: AuditSubView) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'audit');
    next.set('subtab', sub);
    setSearchParams(next, { replace: true });
  };

  const fid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [loading, setLoading] = useState(true);
  const [paymentProviders, setPaymentProviders] = useState<AdminPaymentProviderViewRow[]>([]);
  const [notifProviders, setNotifProviders] = useState<AdminNotificationProviderViewRow[]>([]);
  const [secretStatusMap, setSecretStatusMap] = useState<Record<string, string[]>>({});
  const [settingsRow, setSettingsRow] = useState<SiteSettingsRow | null>(null);
  const [settingsLoadError, setSettingsLoadError] = useState(false);
  const [audits, setAudits] = useState<AuditLogRow[]>([]);
  const [selectedAudit, setSelectedAudit] = useState<AuditLogRow | null>(null);
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [copiedWebhookKey, setCopiedWebhookKey] = useState<string | null>(null);

  // Payment, SMS Anti-Pumping, Encrypted Vault & Forensic Ledgers state (Migration 021)
  const [paySmsSec, setPaySmsSec] = useState<PaymentSmsSecuritySettings>(
    DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS
  );
  const [blockedDomainsDraft, setBlockedDomainsDraft] = useState('');
  const [smsPrefixesDraft, setSmsPrefixesDraft] = useState('233');
  const [maskedPaySecrets, setMaskedPaySecrets] = useState<
    Record<string, Record<string, string | MaskedSecretMeta | null>>
  >({});
  const [maskedNotifSecrets, setMaskedNotifSecrets] = useState<
    Record<string, Record<string, string | MaskedSecretMeta | null>>
  >({});
  const [encryptedSummary, setEncryptedSummary] = useState<EncryptedSummaryState>(
    DEFAULT_ENCRYPTED_SUMMARY
  );
  const [todaySmsCount, setTodaySmsCount] = useState(0);
  const [todaySmsBlockedCount, setTodaySmsBlockedCount] = useState(0);
  const [fraudEvents, setFraudEvents] = useState<PaymentFraudEventRow[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<PaymentWebhookEventRow[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsDispatchLogRow[]>([]);
  const [savingPaySecurity, setSavingPaySecurity] = useState(false);
  const [savingSmsSecurity, setSavingSmsSecurity] = useState(false);
  const [rotatingSecrets, setRotatingSecrets] = useState(false);
  const [confirmPayKillSwitchTarget, setConfirmPayKillSwitchTarget] = useState<boolean | null>(
    null
  );
  const [confirmSmsKillSwitchTarget, setConfirmSmsKillSwitchTarget] = useState<boolean | null>(
    null
  );
  const [payDiagnostics, setPayDiagnostics] = useState<Record<string, DiagnosticPanelEntry>>({});
  const [notifDiagnostics, setNotifDiagnostics] = useState<Record<string, DiagnosticPanelEntry>>(
    {}
  );
  const [checkingAuditChain, setCheckingAuditChain] = useState(false);
  const [auditChainResult, setAuditChainResult] = useState<AuditChainVerificationResult | null>(
    null
  );
  const [selectedFraudEvent, setSelectedFraudEvent] = useState<PaymentFraudEventRow | null>(null);
  const [selectedWebhookEvent, setSelectedWebhookEvent] = useState<PaymentWebhookEventRow | null>(
    null
  );
  const [selectedSmsLog, setSelectedSmsLog] = useState<SmsDispatchLogRow | null>(null);

  // Provider draft edits
  const [payPublicDrafts, setPayPublicDrafts] = useState<Record<string, Record<string, string>>>({});
  const [paySecretDrafts, setPaySecretDrafts] = useState<Record<string, Record<string, string>>>({});
  const [payMetaDrafts, setPayMetaDrafts] = useState<
    Record<string, { is_active: boolean; is_default: boolean; mode: 'sandbox' | 'live' }>
  >({});

  const [notifPublicDrafts, setNotifPublicDrafts] = useState<
    Record<string, Record<string, string>>
  >({});
  const [notifSecretDrafts, setNotifSecretDrafts] = useState<
    Record<string, Record<string, string>>
  >({});
  const [notifMetaDrafts, setNotifMetaDrafts] = useState<
    Record<
      string,
      {
        is_active: boolean;
        is_default: boolean;
        sender_name: string;
        sender_address_or_id: string;
      }
    >
  >({});
  const [testRecipients, setTestRecipients] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Maintenance Controls state
  const [maintMode, setMaintMode] = useState(false);
  const [maintTitle, setMaintTitle] = useState('');
  const [maintMessage, setMaintMessage] = useState('');
  const [maintStart, setMaintStart] = useState('');
  const [maintEnd, setMaintEnd] = useState('');
  const [bannerActive, setBannerActive] = useState(false);
  const [bannerText, setBannerText] = useState('');
  const [confirmMaintOpen, setConfirmMaintOpen] = useState(false);
  const [savingMaint, setSavingMaint] = useState(false);

  // Scheduled Automation & Cron Runner state (Super Admin only)
  const [cronConfirmOpen, setCronConfirmOpen] = useState(false);
  const [runningCron, setRunningCron] = useState(false);
  const [cronResult, setCronResult] = useState<CronExecutionSummary | null>(null);
  const [cronError, setCronError] = useState<string | null>(null);

  // Real-Time Ops Alerting (Slack, Microsoft Teams & WhatsApp Business) state
  const [alertConfig, setAlertConfig] = useState<OpsAlertConfigState>(DEFAULT_OPS_ALERT_CONFIG);
  const [alertSecretsSaved, setAlertSecretsSaved] = useState<OpsAlertSecretsSavedState>({
    slack_webhook_url: false,
    teams_webhook_url: false,
    whatsapp_phone_number_id: false,
    whatsapp_access_token: false,
    whatsapp_recipient_phone: false,
    previews: {},
  });
  const [slackWebhookDraft, setSlackWebhookDraft] = useState('');
  const [teamsWebhookDraft, setTeamsWebhookDraft] = useState('');
  const [waPhoneIdDraft, setWaPhoneIdDraft] = useState('');
  const [waAccessTokenDraft, setWaAccessTokenDraft] = useState('');
  const [waRecipientDraft, setWaRecipientDraft] = useState('');
  const [showSlackWebhook, setShowSlackWebhook] = useState(false);
  const [showTeamsWebhook, setShowTeamsWebhook] = useState(false);
  const [showWaToken, setShowWaToken] = useState(false);
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [testingAlerts, setTestingAlerts] = useState(false);
  const [testAlertChannel, setTestAlertChannel] = useState<
    'all' | 'slack' | 'teams' | 'whatsapp'
  >('all');
  const [alertTestResult, setAlertTestResult] = useState<OpsAlertTestSummary | null>(null);

  // Email Security & Anti-Abuse state
  const [antiAbuseStatus, setAntiAbuseStatus] = useState<AntiAbuseStatusPayload | null>(null);
  const [antiAbuseLogs, setAntiAbuseLogs] = useState<AntiAbuseLogRow[]>([]);
  const [selectedAntiAbuseLog, setSelectedAntiAbuseLog] = useState<AntiAbuseLogRow | null>(null);
  const [aaOutboundEnabled, setAaOutboundEnabled] = useState(true);
  const [aaDisableUnverifiedReplies, setAaDisableUnverifiedReplies] = useState(true);
  const [aaRequireCaptcha, setAaRequireCaptcha] = useState(true);
  const [aaTurnstileSiteKey, setAaTurnstileSiteKey] = useState('');
  const [aaTurnstileMode, setAaTurnstileMode] =
    useState<TurnstileEnforcementMode>('auto_when_configured');
  const [aaTurnstileSecretDraft, setAaTurnstileSecretDraft] = useState('');
  const [showTurnstileSecret, setShowTurnstileSecret] = useState(false);
  const [clearTurnstileSecretPending, setClearTurnstileSecretPending] = useState(false);
  const [testingTurnstile, setTestingTurnstile] = useState(false);
  const [turnstileReadinessResult, setTurnstileReadinessResult] =
    useState<TurnstileReadinessResult | null>(null);
  const [turnstileGuideOpen, setTurnstileGuideOpen] = useState(false);
  const [aaRateLimitMax, setAaRateLimitMax] = useState(5);
  const [aaRateLimitWindowMin, setAaRateLimitWindowMin] = useState(15);
  const [aaMinFillMs, setAaMinFillMs] = useState(2500);
  const [aaDailyCap, setAaDailyCap] = useState(250);
  const [aaAlertRecipientsText, setAaAlertRecipientsText] = useState('');
  const [savingAntiAbuse, setSavingAntiAbuse] = useState(false);
  const [confirmKillSwitchTarget, setConfirmKillSwitchTarget] = useState<boolean | null>(null);

  const hydrateAntiAbuseState = useCallback((status: AntiAbuseStatusPayload) => {
    setAntiAbuseStatus(status);
    const s = status.settings;
    setAaOutboundEnabled(s.outbound_email_enabled);
    setAaDisableUnverifiedReplies(s.disable_unverified_external_replies);
    setAaRequireCaptcha(s.require_captcha_public_forms);
    setAaTurnstileSiteKey(s.turnstile_site_key ?? '');
    if (status.turnstile_enforcement_mode) {
      setAaTurnstileMode(status.turnstile_enforcement_mode);
    }
    setAaRateLimitMax(s.rate_limit_max_submissions);
    setAaRateLimitWindowMin(s.rate_limit_window_minutes);
    setAaMinFillMs(s.min_form_fill_ms);
    setAaDailyCap(s.daily_outbound_email_cap);
    setAaAlertRecipientsText((s.internal_alert_recipients ?? []).join('\n'));
  }, []);

  const hydratePaySmsSecurity = useCallback((rawSettings: unknown) => {
    const normalized = normalizePaymentSmsSecuritySettings(rawSettings);
    setPaySmsSec(normalized);
    setBlockedDomainsDraft(normalized.blocked_email_domains.join('\n'));
    setSmsPrefixesDraft(normalized.sms_allowed_country_prefixes.join(', '));
    return normalized;
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [
      payRes,
      notifRes,
      secRes,
      setRes,
      audRes,
      aaApiRes,
      aaLogsRes,
      alertApiRes,
      paySecApiRes,
    ] = await Promise.all([
      fetchAdminPaymentProviders(),
      fetchAdminNotificationProviders(),
      supabase.rpc('admin_get_provider_secret_status'),
      supabase.from('site_settings').select('*').limit(1).maybeSingle(),
      canViewAudit
        ? supabase
            .from('audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as AuditLogRow[], error: null }),
      canManageAntiAbuse
        ? callAdminApi<AntiAbuseStatusPayload>('/api/notifications', {
            action: 'get_anti_abuse_status',
          })
        : Promise.resolve({
            ok: false as const,
            error: 'restricted',
            status: 403,
            data: undefined,
          }),
      canManageAntiAbuse
        ? supabase
            .from('email_anti_abuse_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as AntiAbuseLogRow[], error: null }),
      canViewSettings
        ? callAdminApi<Record<string, unknown>>('/api/monitoring', {
            action: 'get_alert_config',
          })
        : Promise.resolve({
            ok: false as const,
            error: 'restricted',
            status: 403,
            data: undefined,
          }),
      canViewSecurityStatus
        ? callAdminApi<PaymentSecurityStatusPayload>('/api/payments', {
            action: 'get_security_status',
          })
        : Promise.resolve({
            ok: false as const,
            error: 'restricted',
            status: 403,
            data: undefined,
          }),
    ]);

    if (payRes.error) notify('error', `Payment providers: ${payRes.error}`);
    if (notifRes.error) notify('error', `Notification providers: ${notifRes.error}`);

    setPaymentProviders(payRes.data);
    setNotifProviders(notifRes.data);

    const pPub: Record<string, Record<string, string>> = {};
    const pMeta: Record<
      string,
      { is_active: boolean; is_default: boolean; mode: 'sandbox' | 'live' }
    > = {};
    for (const p of payRes.data) {
      const rec = asRecord(p.public_config);
      pPub[p.provider_key] = Object.fromEntries(
        Object.entries(rec).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)])
      );
      pMeta[p.provider_key] = {
        is_active: p.is_active,
        is_default: p.is_default,
        mode: p.mode,
      };
    }
    setPayPublicDrafts(pPub);
    setPayMetaDrafts(pMeta);

    const nPub: Record<string, Record<string, string>> = {};
    const nMeta: Record<
      string,
      { is_active: boolean; is_default: boolean; sender_name: string; sender_address_or_id: string }
    > = {};
    for (const n of notifRes.data) {
      const rec = asRecord(n.public_config);
      nPub[n.provider_key] = Object.fromEntries(
        Object.entries(rec).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)])
      );
      nMeta[n.provider_key] = {
        is_active: n.is_active,
        is_default: n.is_default,
        sender_name: n.sender_name ?? '',
        sender_address_or_id: n.sender_address_or_id ?? '',
      };
    }
    setNotifPublicDrafts(nPub);
    setNotifMetaDrafts(nMeta);

    const secMap: Record<string, string[]> = {};
    for (const row of secRes.data ?? []) {
      secMap[`${row.provider_group}:${row.provider_key}`] = row.configured_keys ?? [];
    }
    setSecretStatusMap(secMap);

    if (setRes.error) {
      setSettingsLoadError(true);
      notify('error', `Site settings: ${setRes.error.message}`);
    } else if (setRes.data) {
      setSettingsLoadError(false);
      const s = setRes.data;
      setSettingsRow(s);
      setMaintMode(s.maintenance_mode);
      setMaintTitle(s.maintenance_title ?? 'Scheduled Platform Maintenance');
      setMaintMessage(
        s.maintenance_message ??
          'TSL Sustainability is undergoing a brief scheduled system update. Normal service will resume shortly.'
      );
      setMaintStart(toLocalDateTimeInput(s.maintenance_scheduled_start));
      setMaintEnd(toLocalDateTimeInput(s.maintenance_scheduled_end));
      setBannerActive(s.downtime_banner_active);
      setBannerText(s.downtime_banner_text ?? '');
    } else {
      setSettingsLoadError(false);
    }

    if (canManageAntiAbuse) {
      if (aaApiRes.ok && aaApiRes.data?.settings) {
        hydrateAntiAbuseState(aaApiRes.data);
      } else {
        const { data: fallbackRow, error: aaFbErr } = await supabase
          .from('email_anti_abuse_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle();
        if (aaFbErr) {
          notify('error', `Anti-abuse settings: ${aaFbErr.message}`);
        } else if (fallbackRow) {
          hydrateAntiAbuseState({
            ok: true,
            settings: fallbackRow,
            failed_closed: false,
            turnstile_secret_configured: false,
            turnstile_site_key_effective: fallbackRow.turnstile_site_key,
            captcha_mode: 'svg_math',
            today_outbound_email_count: 0,
            daily_outbound_email_cap: fallbackRow.daily_outbound_email_cap,
          });
        }
      }
      if (aaLogsRes.error) {
        notify('error', `Anti-abuse logs: ${aaLogsRes.error.message}`);
      } else {
        setAntiAbuseLogs(aaLogsRes.data ?? []);
      }
    }

    if (canViewSettings) {
      if (alertApiRes.ok && alertApiRes.data) {
        const rawAlertCfg =
          alertApiRes.data.config ?? alertApiRes.data.alert_webhook_config ?? alertApiRes.data;
        setAlertConfig(normalizeOpsAlertConfig(rawAlertCfg));
        setAlertSecretsSaved(parseOpsAlertSecretsStatus(alertApiRes.data));
      } else if (setRes.data?.alert_webhook_config) {
        setAlertConfig(normalizeOpsAlertConfig(setRes.data.alert_webhook_config));
      }
    }

    if (canViewAudit) {
      if (audRes.error) {
        notify('error', `Audit logs: ${audRes.error.message}`);
      } else {
        setAudits(audRes.data ?? []);
      }
    } else {
      setAudits([]);
    }

    if (canViewSecurityStatus) {
      if (paySecApiRes.ok && paySecApiRes.data) {
        const d = paySecApiRes.data;
        const normalizedSec = hydratePaySmsSecurity(d.settings);
        if (!aaApiRes.data?.turnstile_enforcement_mode) {
          setAaTurnstileMode(normalizedSec.turnstile_enforcement_mode);
        }
        setMaskedPaySecrets(d.masked_payment_secrets ?? {});
        setMaskedNotifSecrets(d.masked_notification_secrets ?? {});
        setEncryptedSummary({
          payment_encrypted: Number(d.encrypted_summary?.payment_encrypted ?? 0),
          payment_plaintext: Number(d.encrypted_summary?.payment_plaintext ?? 0),
          notification_encrypted: Number(d.encrypted_summary?.notification_encrypted ?? 0),
          notification_plaintext: Number(d.encrypted_summary?.notification_plaintext ?? 0),
        });
        setTodaySmsCount(Number(d.today_sms_count ?? 0));
        setTodaySmsBlockedCount(Number(d.today_sms_blocked_count ?? 0));
        setFraudEvents(Array.isArray(d.fraud_events) ? d.fraud_events : []);
        setWebhookEvents(Array.isArray(d.webhook_events) ? d.webhook_events : []);
        setSmsLogs(Array.isArray(d.sms_logs) ? d.sms_logs : []);
      } else {
        // Graceful RLS direct fallback when standalone Vite preview runs without serverless middleware
        const [secTblRes, fraudTblRes, webhookTblRes, smsTblRes] = await Promise.all([
          supabase.from('payment_sms_security_settings').select('*').eq('id', 1).maybeSingle(),
          supabase
            .from('payment_fraud_events')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
          supabase
            .from('payment_webhook_events')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
          supabase
            .from('sms_dispatch_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
        ]);
        if (secTblRes.data) {
          const normalizedSec = hydratePaySmsSecurity(secTblRes.data);
          if (!aaApiRes.data?.turnstile_enforcement_mode) {
            setAaTurnstileMode(normalizedSec.turnstile_enforcement_mode);
          }
        }
        if (!fraudTblRes.error && fraudTblRes.data) setFraudEvents(fraudTblRes.data);
        if (!webhookTblRes.error && webhookTblRes.data) setWebhookEvents(webhookTblRes.data);
        if (!smsTblRes.error && smsTblRes.data) {
          setSmsLogs(smsTblRes.data);
          const todayIso = new Date().toISOString().slice(0, 10);
          const todayRows = smsTblRes.data.filter((r) => r.created_at.startsWith(todayIso));
          setTodaySmsCount(
            todayRows.filter((r) => r.status === 'sent' || r.status === 'test').length
          );
          setTodaySmsBlockedCount(todayRows.filter((r) => r.status === 'blocked').length);
        }
      }
    }
    setLoading(false);
  }, [
    canManageAntiAbuse,
    canViewAudit,
    canViewSecurityStatus,
    canViewSettings,
    hydrateAntiAbuseState,
    hydratePaySmsSecurity,
    notify,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const setTab = (tab: SystemTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const tabs: { key: SystemTab; label: string; icon: typeof CreditCard }[] = [
    { key: 'payments', label: 'Payments', icon: CreditCard },
    { key: 'email', label: 'Email & Calendar', icon: Mail },
    { key: 'anti-abuse', label: 'Email Anti-Abuse', icon: ShieldAlert },
    { key: 'sms', label: 'SMS', icon: MessageSquare },
    { key: 'alerts', label: 'Ops Alerts', icon: Bell },
    { key: 'maintenance', label: 'Maintenance', icon: Wrench },
    { key: 'audit', label: 'Audit Logs', icon: Shield },
  ];

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    else return;
    e.preventDefault();
    tabRefs.current[nextIdx]?.focus();
    setTab(tabs[nextIdx].key);
  };

  // --- Save & Test Payment Provider (strictly server-side via /api/payments to preserve sibling secrets) ---
  const savePaymentProvider = async (
    provider: AdminPaymentProviderViewRow,
    overrideDefault?: boolean
  ) => {
    if (!canEditPayments) {
      notify('error', 'Your account does not have permission to update payment providers.');
      return;
    }
    const key = provider.provider_key;
    const meta = payMetaDrafts[key] ?? {
      is_active: provider.is_active,
      is_default: provider.is_default,
      mode: provider.mode,
    };
    const nextDefault = overrideDefault !== undefined ? overrideDefault : meta.is_default;
    const secrets = paySecretDrafts[key] ?? {};
    const nonEmptySecrets = Object.fromEntries(
      Object.entries(secrets).filter(([, v]) => v.trim().length > 0)
    );

    setBusyKey(`pay-save-${key}`);
    try {
      const apiRes = await callAdminApi('/api/payments', {
        action: 'save_provider_config',
        provider_key: key,
        is_active: nextDefault ? true : meta.is_active,
        is_default: nextDefault,
        mode: meta.mode,
        public_config: payPublicDrafts[key] ?? {},
        secret_config: nonEmptySecrets,
      });

      if (!apiRes.ok) {
        notify(
          'error',
          apiRes.error ||
            `Unable to save ${provider.display_name} via /api/payments. Verify the server API is reachable so stored secrets remain protected.`
        );
        return;
      }

      setPaySecretDrafts((prev) => ({ ...prev, [key]: {} }));
      notify('success', `Saved configuration for ${provider.display_name}.`);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  };

  const testPaymentProvider = async (
    provider: AdminPaymentProviderViewRow,
    runSandboxProbe = false
  ) => {
    if (!canEditPayments) {
      notify('error', 'Your account does not have permission to test payment providers.');
      return;
    }
    const key = provider.provider_key;
    setBusyKey(runSandboxProbe ? `pay-probe-${key}` : `pay-test-${key}`);
    try {
      const res = await callAdminApi<{
        status?: string;
        message?: string;
        tested_at?: string;
        latency_ms?: number;
        report?: ProviderDiagnosticReport;
      }>('/api/payments', {
        action: 'test_provider',
        provider_key: key,
        ...(runSandboxProbe ? { run_sandbox_probe: true } : {}),
      });

      if (res.data) {
        setPayDiagnostics((prev) => ({
          ...prev,
          [key]: {
            kind: runSandboxProbe ? 'sandbox_probe' : 'diagnostic',
            ok: res.ok && res.data?.status === 'passed',
            report: res.data?.report,
            checks: res.data?.report?.checks,
            latency_ms: typeof res.data?.latency_ms === 'number' ? res.data.latency_ms : null,
            tested_at: res.data?.tested_at ?? new Date().toISOString(),
            message: res.data?.message || res.error,
          },
        }));
      }

      if (res.ok) {
        notify(
          'success',
          res.data?.message ||
            `${provider.display_name} ${runSandboxProbe ? 'sandbox probe' : 'diagnostics'} passed.`
        );
      } else {
        notify('error', res.data?.message || res.error || 'Provider diagnostic check failed.');
      }
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  };

  const simulateWebhookSelfTest = async (provider: AdminPaymentProviderViewRow) => {
    if (!canEditPayments) {
      notify('error', 'Your account does not have permission to run webhook self-tests.');
      return;
    }
    const key = provider.provider_key;
    setBusyKey(`pay-webhook-${key}`);
    try {
      const res = await callAdminApi<{
        ok?: boolean;
        tested_at?: string;
        valid_signature_accepted?: boolean;
        tampered_signature_rejected?: boolean;
        replay_timestamp_rejected?: boolean;
        checks?: ProviderDiagnosticCheck[];
        message?: string;
      }>('/api/payments', {
        action: 'simulate_webhook_test',
        provider_key: key,
      });

      const derivedChecks: ProviderDiagnosticCheck[] =
        Array.isArray(res.data?.checks) && res.data.checks.length > 0
          ? res.data.checks
          : res.data
            ? [
                {
                  key: 'valid_sig',
                  label: 'Valid HMAC / Signature Accepted',
                  status: res.data.valid_signature_accepted ? 'pass' : 'fail',
                  message: res.data.valid_signature_accepted
                    ? 'Authentic signed webhook payload passed cryptographic validation.'
                    : 'Signed webhook payload was not accepted.',
                },
                {
                  key: 'tampered_sig',
                  label: 'Tampered Signature Rejected',
                  status: res.data.tampered_signature_rejected ? 'pass' : 'fail',
                  message: res.data.tampered_signature_rejected
                    ? 'Altered signature was cleanly rejected before processing.'
                    : 'Tampered signature rejection did not pass.',
                },
                ...(typeof res.data.replay_timestamp_rejected === 'boolean'
                  ? [
                      {
                        key: 'replay_ts',
                        label: 'Stale Timestamp Replay Rejected',
                        status: (res.data.replay_timestamp_rejected ? 'pass' : 'fail') as
                          | 'pass'
                          | 'fail',
                        message: res.data.replay_timestamp_rejected
                          ? 'Expired webhook timestamp outside tolerance window was rejected.'
                          : 'Replay timestamp guard did not trigger.',
                      },
                    ]
                  : []),
              ]
            : [];

      setPayDiagnostics((prev) => ({
        ...prev,
        [key]: {
          kind: 'webhook_self_test',
          ok: Boolean(res.ok && res.data?.ok !== false),
          checks: derivedChecks,
          tested_at: res.data?.tested_at ?? new Date().toISOString(),
          message: res.data?.message || res.error || 'Webhook signature self-test completed.',
        },
      }));

      if (res.ok && res.data?.ok !== false) {
        notify(
          'success',
          res.data?.message || `${provider.display_name} webhook signature self-test passed.`
        );
      } else {
        notify(
          'error',
          res.data?.message || res.error || `${provider.display_name} webhook self-test failed.`
        );
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRotateEncryptSecrets = async () => {
    if (!canManageSecurityControls) {
      notify('error', 'Administrator permission is required to encrypt stored vault secrets.');
      return;
    }
    setRotatingSecrets(true);
    try {
      const res = await callAdminApi<{
        ok?: boolean;
        payment_keys_encrypted?: number;
        notification_keys_encrypted?: number;
        message?: string;
      }>('/api/payments', {
        action: 'rotate_encrypt_secrets',
      });
      if (!res.ok) {
        notify('error', res.error || 'Unable to encrypt legacy provider secrets.');
        return;
      }
      const pCount = Number(res.data?.payment_keys_encrypted ?? 0);
      const nCount = Number(res.data?.notification_keys_encrypted ?? 0);
      notify(
        'success',
        res.data?.message ||
          `AES-256-GCM encryption applied (${formatNumber(pCount)} payment key(s), ${formatNumber(nCount)} notification key(s)).`
      );
      await loadAll();
    } finally {
      setRotatingSecrets(false);
    }
  };

  const commitPayKillSwitchToggle = async () => {
    if (confirmPayKillSwitchTarget === null || !canManageSecurityControls) return;
    setSavingPaySecurity(true);
    try {
      const res = await callAdminApi<{ ok?: boolean; settings?: PaymentSmsSecuritySettings }>(
        '/api/payments',
        {
          action: 'save_security_settings',
          settings: { payments_kill_switch: confirmPayKillSwitchTarget },
        }
      );
      if (!res.ok) {
        notify('error', res.error || 'Unable to update emergency online payments switch.');
        return;
      }
      if (res.data?.settings) {
        hydratePaySmsSecurity(res.data.settings);
      } else {
        setPaySmsSec((prev) => ({ ...prev, payments_kill_switch: confirmPayKillSwitchTarget }));
      }
      notify(
        'success',
        confirmPayKillSwitchTarget
          ? 'Emergency online payments kill switch PAUSED online gateways. Bank Transfer and Corporate Invoice remain available.'
          : 'Online payment gateways RESUMED for live checkout.'
      );
      setConfirmPayKillSwitchTarget(null);
      await loadAll();
    } finally {
      setSavingPaySecurity(false);
    }
  };

  const handleSavePaymentSecurity = async () => {
    if (!canManageAntiAbuse) {
      notify(
        'error',
        'Only Super Administrators and Administrators can update payment anti-fraud controls.'
      );
      return;
    }
    const domains = Array.from(
      new Set(
        blockedDomainsDraft
          .split(/[\r\n,]+/)
          .map((d) => d.trim().toLowerCase().replace(/^@+/, ''))
          .filter(Boolean)
      )
    );
    const badDomain = domains.find((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d));
    if (badDomain) {
      notify('error', `Invalid email domain entry: “${badDomain}”. Use format like tempmail.com.`);
      return;
    }

    setSavingPaySecurity(true);
    try {
      const normalized = normalizePaymentSmsSecuritySettings({
        ...paySmsSec,
        blocked_email_domains: domains,
      });
      const res = await callAdminApi<{ ok?: boolean; settings?: PaymentSmsSecuritySettings }>(
        '/api/payments',
        {
          action: 'save_security_settings',
          settings: {
            enforce_key_mode_parity: normalized.enforce_key_mode_parity,
            require_webhook_secret_for_live: normalized.require_webhook_secret_for_live,
            paystack_double_verify_webhook: normalized.paystack_double_verify_webhook,
            paystack_verify_source_ip: normalized.paystack_verify_source_ip,
            max_initiations_per_ip_15m: normalized.max_initiations_per_ip_15m,
            max_initiations_per_registration_hour: normalized.max_initiations_per_registration_hour,
            max_verify_attempts_per_ip_15m: normalized.max_verify_attempts_per_ip_15m,
            high_value_alert_threshold_ghs: normalized.high_value_alert_threshold_ghs,
            high_value_alert_threshold_usd: normalized.high_value_alert_threshold_usd,
            blocked_email_domains: normalized.blocked_email_domains,
          },
        }
      );
      if (!res.ok) {
        notify('error', res.error || 'Unable to save payment anti-fraud controls.');
        return;
      }
      if (res.data?.settings) {
        hydratePaySmsSecurity(res.data.settings);
      } else {
        hydratePaySmsSecurity(normalized);
      }
      notify('success', 'Payment anti-fraud and velocity controls saved live.');
      await loadAll();
    } finally {
      setSavingPaySecurity(false);
    }
  };

  const commitSmsKillSwitchToggle = async () => {
    if (confirmSmsKillSwitchTarget === null || !canManageSecurityControls) return;
    setSavingSmsSecurity(true);
    try {
      const res = await callAdminApi<{ ok?: boolean; settings?: PaymentSmsSecuritySettings }>(
        '/api/payments',
        {
          action: 'save_security_settings',
          settings: { outbound_sms_enabled: confirmSmsKillSwitchTarget },
        }
      );
      if (!res.ok) {
        notify('error', res.error || 'Unable to update master outbound SMS switch.');
        return;
      }
      if (res.data?.settings) {
        hydratePaySmsSecurity(res.data.settings);
      } else {
        setPaySmsSec((prev) => ({ ...prev, outbound_sms_enabled: confirmSmsKillSwitchTarget }));
      }
      notify(
        'success',
        confirmSmsKillSwitchTarget
          ? 'Master outbound SMS switch RESUMED. Permitted SMS gateways are active.'
          : 'Master outbound SMS switch PAUSED. All outbound SMS dispatches are blocked.'
      );
      setConfirmSmsKillSwitchTarget(null);
      await loadAll();
    } finally {
      setSavingSmsSecurity(false);
    }
  };

  const handleSaveSmsSecurity = async () => {
    if (!canManageSecurityControls) {
      notify('error', 'Administrator permission is required to update SMS anti-pumping controls.');
      return;
    }
    const rawParts = smsPrefixesDraft
      .split(/[\s,;]+/)
      .map((s) => s.trim().replace(/^\+/, ''))
      .filter(Boolean);
    const badPrefix = rawParts.find((p) => !/^\d{1,4}$/.test(p));
    if (badPrefix) {
      notify(
        'error',
        `Invalid country calling prefix “${badPrefix}”. Use 1–4 digits without “+” (for example 233, 234).`
      );
      return;
    }
    const prefixes = Array.from(new Set(rawParts));
    if (prefixes.length === 0) {
      notify('error', 'Provide at least one allowed country calling code prefix (for example 233).');
      return;
    }

    setSavingSmsSecurity(true);
    try {
      const normalized = normalizePaymentSmsSecuritySettings({
        ...paySmsSec,
        sms_allowed_country_prefixes: prefixes,
      });
      const res = await callAdminApi<{ ok?: boolean; settings?: PaymentSmsSecuritySettings }>(
        '/api/payments',
        {
          action: 'save_security_settings',
          settings: {
            sms_allowed_country_prefixes: normalized.sms_allowed_country_prefixes,
            daily_outbound_sms_cap: normalized.daily_outbound_sms_cap,
            sms_max_per_recipient_hour: normalized.sms_max_per_recipient_hour,
            sms_max_segments_per_message: normalized.sms_max_segments_per_message,
            sms_block_unpaid_external: normalized.sms_block_unpaid_external,
          },
        }
      );
      if (!res.ok) {
        notify('error', res.error || 'Unable to save SMS anti-pumping controls.');
        return;
      }
      if (res.data?.settings) {
        hydratePaySmsSecurity(res.data.settings);
      } else {
        hydratePaySmsSecurity(normalized);
      }
      notify('success', 'SMS anti-pumping and toll-fraud guardrails saved live.');
      await loadAll();
    } finally {
      setSavingSmsSecurity(false);
    }
  };

  const handleVerifyAuditChain = async () => {
    if (!canViewAudit) {
      notify('error', 'Your account does not have permission to check the audit chain.');
      return;
    }
    setCheckingAuditChain(true);
    try {
      const res = await callAdminApi<{
        ok?: boolean;
        verification?: AuditChainVerificationResult;
      }>('/api/payments', {
        action: 'verify_audit_chain',
      });
      if (!res.ok || !res.data?.verification) {
        notify('error', res.error || 'Unable to run SHA-256 audit chain check.');
        return;
      }
      const v = res.data.verification;
      setAuditChainResult(v);
      if (v.intact) {
        notify(
          'success',
          `Audit chain intact — ${formatNumber(v.total_checked)} / ${formatNumber(v.total_checked)} records confirmed via SHA-256.`
        );
      } else {
        notify(
          'error',
          v.reason || `Audit chain discrepancy detected at sequence #${v.broken_seq ?? '?'}.`
        );
      }
    } finally {
      setCheckingAuditChain(false);
    }
  };

  // --- Save & Test Notification Provider (strictly server-side via /api/notifications to preserve sibling secrets) ---
  const saveNotifProvider = async (
    provider: AdminNotificationProviderViewRow,
    overrideDefault?: boolean
  ) => {
    if (!canEditNotifs) {
      notify('error', 'Your account does not have permission to update notification providers.');
      return;
    }
    const key = provider.provider_key;
    const meta = notifMetaDrafts[key] ?? {
      is_active: provider.is_active,
      is_default: provider.is_default,
      sender_name: provider.sender_name ?? '',
      sender_address_or_id: provider.sender_address_or_id ?? '',
    };
    const nextDefault = overrideDefault !== undefined ? overrideDefault : meta.is_default;
    const secrets = notifSecretDrafts[key] ?? {};
    const nonEmptySecrets = Object.fromEntries(
      Object.entries(secrets).filter(([, v]) => v.trim().length > 0)
    );

    const rawPub = notifPublicDrafts[key] ?? {};
    const normalizedPub: Record<string, unknown> = { ...rawPub };
    if (key === 'custom_smtp') {
      normalizedPub.port = Number(rawPub.port || 587);
      normalizedPub.secure = rawPub.secure === 'true';
      normalizedPub.require_tls = rawPub.require_tls !== 'false';
      normalizedPub.spf_dkim_verified = rawPub.spf_dkim_verified === 'true';
    } else if (key === 'brevo') {
      normalizedPub.smtp_host = (rawPub.smtp_host || 'smtp-relay.brevo.com').trim();
      normalizedPub.smtp_port = Number(rawPub.smtp_port || 587);
      normalizedPub.smtp_secure = rawPub.smtp_secure === 'true';
      normalizedPub.require_tls = true;
    } else if (key === 'arkesel') {
      normalizedPub.sandbox = rawPub.sandbox === 'true';
    }

    setBusyKey(`notif-save-${key}`);
    try {
      const apiRes = await callAdminApi('/api/notifications', {
        action: 'save_provider_config',
        provider_key: key,
        is_active: nextDefault ? true : meta.is_active,
        is_default: nextDefault,
        sender_name: meta.sender_name,
        sender_address_or_id: meta.sender_address_or_id,
        public_config: normalizedPub,
        secret_config: nonEmptySecrets,
      });

      if (!apiRes.ok) {
        notify(
          'error',
          apiRes.error ||
            `Unable to save ${provider.display_name} via /api/notifications. Verify the server API is reachable so stored secrets remain protected.`
        );
        return;
      }

      setNotifSecretDrafts((prev) => ({ ...prev, [key]: {} }));
      notify('success', `Saved configuration for ${provider.display_name}.`);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  };

  const testNotifProvider = async (provider: AdminNotificationProviderViewRow) => {
    if (!canEditNotifs) {
      notify('error', 'Your account does not have permission to test notification providers.');
      return;
    }
    const key = provider.provider_key;
    const recipient = (testRecipients[key] ?? '').trim();
    setBusyKey(`notif-test-${key}`);
    try {
      const res = await callAdminApi<{
        status?: string;
        message?: string;
        tested_at?: string;
        latency_ms?: number;
        balance?: unknown;
        report?: ProviderDiagnosticReport;
      }>('/api/notifications', {
        action: 'test_provider',
        provider_key: key,
        ...(recipient ? { test_recipient: recipient } : {}),
      });

      if (res.data) {
        setNotifDiagnostics((prev) => ({
          ...prev,
          [key]: {
            kind: 'diagnostic',
            ok: res.ok && res.data?.status === 'passed',
            report: res.data?.report,
            checks: res.data?.report?.checks,
            latency_ms: typeof res.data?.latency_ms === 'number' ? res.data.latency_ms : null,
            balance: formatBalanceDisplay(res.data?.balance),
            tested_at: res.data?.tested_at ?? new Date().toISOString(),
            message: res.data?.message || res.error,
          },
        }));
      }

      if (res.ok) {
        notify('success', res.data?.message || `${provider.display_name} connection passed.`);
      } else {
        notify('error', res.data?.message || res.error || 'Provider test failed.');
      }
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  };

  // --- Save Anti-Abuse Policy & Master Kill Switch ---
  const commitKillSwitchToggle = async () => {
    if (confirmKillSwitchTarget === null || !canManageAntiAbuse) return;
    setSavingAntiAbuse(true);
    try {
      const apiRes = await callAdminApi<AntiAbuseStatusPayload>('/api/notifications', {
        action: 'save_anti_abuse_settings',
        outbound_email_enabled: confirmKillSwitchTarget,
      });
      if (!apiRes.ok) {
        throw new Error(apiRes.error || 'Unable to update master outbound email switch.');
      }
      if (apiRes.data?.settings) {
        hydrateAntiAbuseState(apiRes.data);
      } else {
        setAaOutboundEnabled(confirmKillSwitchTarget);
      }
      notify(
        'success',
        confirmKillSwitchTarget
          ? 'Master outbound email switch RESUMED. Confirmed transactional email dispatches are active.'
          : 'Master outbound email switch PAUSED (FAIL-CLOSED). All outbound emails are now blocked.'
      );
      setConfirmKillSwitchTarget(null);
      await loadAll();
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Unable to toggle master outbound email switch.'
      );
    } finally {
      setSavingAntiAbuse(false);
    }
  };

  const handleSaveAntiAbusePolicy = async () => {
    if (!canManageAntiAbuse) {
      notify('error', 'Only Super Administrators and Administrators can change email security policies.');
      return;
    }

    const recipients = aaAlertRecipientsText
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const invalidRecipient = recipients.find((email) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));
    if (invalidRecipient) {
      notify('error', `Invalid alert recipient email address: “${invalidRecipient}”.`);
      return;
    }

    const parsedMaxSub = Number(aaRateLimitMax);
    const maxSub = Math.max(
      1,
      Math.min(1000, Math.round(Number.isFinite(parsedMaxSub) && parsedMaxSub > 0 ? parsedMaxSub : 5))
    );
    const parsedWinMin = Number(aaRateLimitWindowMin);
    const winMin = Math.max(
      1,
      Math.min(
        1440,
        Math.round(Number.isFinite(parsedWinMin) && parsedWinMin > 0 ? parsedWinMin : 15)
      )
    );
    const parsedMinFill = Number(aaMinFillMs);
    const minFill = Math.max(
      0,
      Math.min(
        60000,
        Math.round(Number.isFinite(parsedMinFill) && parsedMinFill >= 0 ? parsedMinFill : 2500)
      )
    );
    const parsedDailyCap = Number(aaDailyCap);
    const dailyCap = Math.max(
      1,
      Math.min(
        100000,
        Math.round(Number.isFinite(parsedDailyCap) && parsedDailyCap > 0 ? parsedDailyCap : 250)
      )
    );

    const cleanSiteKey = aaTurnstileSiteKey.trim();
    if (cleanSiteKey && !isValidTurnstileSiteKey(cleanSiteKey)) {
      notify(
        'error',
        'Cloudflare Turnstile Site Key format is invalid (expected prefix 0x4... or 1x0/2x0/3x0 test key).'
      );
      return;
    }
    const cleanSecretDraft = aaTurnstileSecretDraft.trim();
    if (cleanSecretDraft && !isValidTurnstileSecretKey(cleanSecretDraft)) {
      notify(
        'error',
        'Cloudflare Turnstile Secret Key format is invalid (expected prefix 0x4... or 1x0/2x0/3x0 test key).'
      );
      return;
    }

    setSavingAntiAbuse(true);
    try {
      const apiRes = await callAdminApi<AntiAbuseStatusPayload>('/api/notifications', {
        action: 'save_anti_abuse_settings',
        disable_unverified_external_replies: aaDisableUnverifiedReplies,
        require_captcha_public_forms: aaRequireCaptcha,
        turnstile_site_key: cleanSiteKey || null,
        turnstile_enforcement_mode: aaTurnstileMode,
        ...(cleanSecretDraft
          ? { turnstile_secret_key: cleanSecretDraft }
          : clearTurnstileSecretPending
            ? { turnstile_secret_key: '' }
            : {}),
        rate_limit_max_submissions: maxSub,
        rate_limit_window_minutes: winMin,
        min_form_fill_ms: minFill,
        daily_outbound_email_cap: dailyCap,
        internal_alert_recipients: recipients,
      });
      if (!apiRes.ok) {
        throw new Error(apiRes.error || 'Unable to save anti-abuse policy.');
      }
      if (apiRes.data?.settings) {
        hydrateAntiAbuseState(apiRes.data);
      }
      setAaTurnstileSecretDraft('');
      setShowTurnstileSecret(false);
      setClearTurnstileSecretPending(false);
      notify('success', 'Email security, anti-abuse, and Turnstile staging policy saved live.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save anti-abuse policy.');
    } finally {
      setSavingAntiAbuse(false);
    }
  };

  const handleTestTurnstileReadiness = async () => {
    if (!canManageAntiAbuse) {
      notify('error', 'Administrator permission is required to test Turnstile readiness.');
      return;
    }
    setTestingTurnstile(true);
    try {
      const res = await callAdminApi<TurnstileReadinessResult>('/api/notifications', {
        action: 'test_turnstile_readiness',
      });
      if (!res.data) {
        notify('error', res.error || 'Unable to check Turnstile readiness.');
        return;
      }
      setTurnstileReadinessResult({
        ok: Boolean(res.ok && res.data.ok !== false),
        tested_at: res.data.tested_at ?? new Date().toISOString(),
        captcha_mode_active: res.data.captcha_mode_active,
        turnstile_enforcement_mode: res.data.turnstile_enforcement_mode,
        checks: Array.isArray(res.data.checks) ? res.data.checks : [],
        message: res.data.message || res.error || 'Turnstile readiness check finished.',
      });
      if (res.ok && res.data.ok !== false) {
        notify('success', res.data.message || 'Turnstile readiness check passed.');
      } else {
        notify('info', res.data.message || 'Turnstile readiness report updated below.');
      }
    } finally {
      setTestingTurnstile(false);
    }
  };

  // --- Save & Test Real-Time Ops Alerting (Slack, Microsoft Teams & WhatsApp Business) ---
  const handleSaveAlertConfig = async () => {
    if (!canManageSettings) {
      notify('error', 'Your account does not have permission to modify operational alert settings.');
      return;
    }

    setSavingAlerts(true);
    try {
      const secrets: Record<string, string> = {};
      if (slackWebhookDraft.trim()) secrets.slack_webhook_url = slackWebhookDraft.trim();
      if (teamsWebhookDraft.trim()) secrets.teams_webhook_url = teamsWebhookDraft.trim();
      if (waPhoneIdDraft.trim()) secrets.whatsapp_phone_number_id = waPhoneIdDraft.trim();
      if (waAccessTokenDraft.trim()) secrets.whatsapp_access_token = waAccessTokenDraft.trim();
      if (waRecipientDraft.trim()) secrets.whatsapp_recipient_phone = waRecipientDraft.trim();

      const res = await callAdminApi<Record<string, unknown>>('/api/monitoring', {
        action: 'save_alert_config',
        config: alertConfig,
        ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
      });

      if (!res.ok) {
        notify('error', res.error || 'Unable to save real-time ops alerting configuration.');
        return;
      }

      setSlackWebhookDraft('');
      setTeamsWebhookDraft('');
      setWaPhoneIdDraft('');
      setWaAccessTokenDraft('');
      setWaRecipientDraft('');
      setShowSlackWebhook(false);
      setShowTeamsWebhook(false);
      setShowWaToken(false);

      if (res.data) {
        const rawCfg = res.data.config ?? res.data.alert_webhook_config;
        if (rawCfg) setAlertConfig(normalizeOpsAlertConfig(rawCfg));
        setAlertSecretsSaved(parseOpsAlertSecretsStatus(res.data));
      }

      notify('success', 'Real-time operational alerting configuration saved.');
      await loadAll();
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleSendTestAlert = async (channel: 'all' | 'slack' | 'teams' | 'whatsapp' = 'all') => {
    if (!canManageSettings) {
      notify('error', 'Your account does not have permission to send test operational alerts.');
      return;
    }

    setTestingAlerts(true);
    try {
      const res = await callAdminApi<Record<string, unknown>>('/api/monitoring', {
        action: 'test_ops_alert',
        channel,
      });

      const testedAt = new Date().toISOString();
      if (!res.data) {
        notify('error', res.error || 'Test alert dispatch failed.');
        return;
      }

      const rawResult = asRecord(res.data.result ?? res.data);
      const channelsObj = asRecord(rawResult.channels ?? res.data.channels);
      const skippedVal =
        rawResult.skipped_reason ??
        rawResult.skippedReason ??
        res.data.skipped_reason ??
        res.data.skippedReason;
      const parsed: OpsAlertTestSummary = {
        testedAt,
        dispatched: Boolean(rawResult.dispatched ?? res.data.dispatched),
        skippedReason: typeof skippedVal === 'string' && skippedVal.trim() ? skippedVal : undefined,
        channels: {
          slack: parseChannelDeliveryStatus(channelsObj.slack),
          teams: parseChannelDeliveryStatus(channelsObj.teams),
          whatsapp: parseChannelDeliveryStatus(channelsObj.whatsapp),
        },
      };
      setAlertTestResult(parsed);

      if (parsed.dispatched) {
        notify('success', 'Test alert delivered. Review per-channel results below.');
      } else {
        notify(
          'error',
          parsed.skippedReason ||
            res.error ||
            'No alert channel succeeded. Review per-channel delivery results below.'
        );
      }
    } finally {
      setTestingAlerts(false);
    }
  };

  // --- Manual Trigger: Scheduled Automation & Cron Runner (Super Admin) ---
  const handleRunCronNow = async () => {
    if (!isSuperAdmin) {
      notify('error', 'Only Super Administrators can trigger scheduled automation jobs.');
      return;
    }
    setRunningCron(true);
    setCronError(null);
    try {
      const res = await callAdminApi<Record<string, unknown>>('/api/cron-jobs', {
        action: 'run',
      });
      if (!res.ok || !res.data) {
        const errMsg = res.error || 'Scheduled automation run failed.';
        setCronError(errMsg);
        notify('error', errMsg);
        return;
      }
      const parsed = parseCronExecutionSummary(res.data);
      setCronResult(parsed);
      setCronConfirmOpen(false);
      await logAudit(actor, {
        action: 'cron_jobs.manual_run',
        entityType: 'scheduled_notification_runs',
        summary: `Triggered scheduled automation run (reminders: ${parsed.eventRemindersDispatched ?? 0}, overdue invoices: ${parsed.overdueInvoicesTransitioned ?? 0}, campaigns: ${parsed.campaignsProcessed ?? 0})`,
      });
      if (parsed.errors.length > 0) {
        notify(
          'info',
          `Scheduled automation completed with ${parsed.errors.length} warning(s). Review the execution summary.`
        );
      } else {
        notify('success', 'Scheduled automation completed cleanly.');
      }
    } finally {
      setRunningCron(false);
    }
  };

  // --- Save Maintenance Mode & Downtime Banner ---
  const commitMaintenanceSettings = async () => {
    if (!canManageSettings) {
      notify('error', 'Your account does not have permission to change maintenance settings.');
      return;
    }
    if (!settingsRow) {
      notify(
        'error',
        settingsLoadError
          ? 'Site settings could not be loaded. Refresh before saving maintenance changes.'
          : 'Site settings row is not initialised yet.'
      );
      return;
    }
    setSavingMaint(true);
    try {
      const nextMaintFields = {
        maintenance_mode: maintMode,
        maintenance_title: maintTitle.trim() || null,
        maintenance_message: maintMessage.trim() || null,
        maintenance_scheduled_start: fromLocalDateTimeInput(maintStart),
        maintenance_scheduled_end: fromLocalDateTimeInput(maintEnd),
        downtime_banner_active: bannerActive,
        downtime_banner_text: bannerText.trim() || null,
      };
      const { error } = await supabase
        .from('site_settings')
        .update(nextMaintFields)
        .eq('id', settingsRow.id);
      if (error) throw error;

      // Sync same-browser cache immediately so opening "Live Site" or switching tabs
      // renders Maintenance Mode at frame 0 with zero frontend flash.
      writeCachedSiteSettings(nextMaintFields);

      await logAudit(actor, {
        action: 'site_settings.maintenance_update',
        entityType: 'site_settings',
        entityId: settingsRow.id,
        summary: `Maintenance Mode=${String(maintMode)}, Downtime Banner=${String(bannerActive)}`,
      });
      await refreshMaintenance();
      notify(
        'success',
        maintMode
          ? 'Maintenance Mode enabled live across public pages.'
          : 'Maintenance and downtime settings saved live.'
      );
      setConfirmMaintOpen(false);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save maintenance settings.');
    } finally {
      setSavingMaint(false);
    }
  };

  const siteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://tslsustainability.com';
  const calendarFeedUrl = `${siteOrigin}/calendar.ics`;

  const copyCalendarFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(calendarFeedUrl);
      setCopiedFeed(true);
      notify('success', 'Copied subscribable /calendar.ics URL.');
      setTimeout(() => setCopiedFeed(false), 2500);
    } catch {
      notify('error', 'Unable to copy to clipboard. Copy the URL directly.');
    }
  };

  const copyWebhookUrl = async (providerKey: PaymentWebhookProviderKey) => {
    const fullUrl = `${siteOrigin}${PAYMENT_WEBHOOK_PATHS[providerKey]}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedWebhookKey(providerKey);
      notify('success', `Copied ${providerKey} production webhook endpoint URL.`);
      setTimeout(() => {
        setCopiedWebhookKey((curr) => (curr === providerKey ? null : curr));
      }, 2500);
    } catch {
      notify('error', 'Unable to copy webhook URL to clipboard. Copy the URL directly.');
    }
  };

  const summaryKpis = useMemo(() => {
    const defPay = paymentProviders.find((p) => p.is_default && p.is_active) ??
      paymentProviders.find((p) => p.is_default);
    const visibleNotifs = notifProviders.filter(
      (n) => !INTERNAL_VAULT_PROVIDER_KEYS.has(n.provider_key)
    );
    const emailProvs = visibleNotifs.filter((n) => n.channel === 'email');
    const smsProvs = visibleNotifs.filter((n) => n.channel === 'sms');
    const defEmail = emailProvs.find((p) => p.is_default && p.is_active) ??
      emailProvs.find((p) => p.is_default);
    const defSms = smsProvs.find((p) => p.is_default && p.is_active) ??
      smsProvs.find((p) => p.is_default);
    const activeEmailCount = emailProvs.filter((p) => p.is_active).length;
    const activeSmsCount = smsProvs.filter((p) => p.is_active).length;
    const activePayCount = paymentProviders.filter((p) => p.is_active).length;
    return {
      defPay,
      defEmail,
      defSms,
      activeEmailCount,
      activeSmsCount,
      activePayCount,
    };
  }, [paymentProviders, notifProviders]);

  const antiAbuseLogColumns: TableColumn<AntiAbuseLogRow>[] = [
    {
      key: 'event_type',
      label: 'Security Event',
      sortable: true,
      isRowHeader: true,
      exportValue: (l) => getAntiAbuseEventMeta(l.event_type).label,
      render: (l) => {
        const meta = getAntiAbuseEventMeta(l.event_type);
        return <AdminStatusPill label={meta.label} tone={meta.tone} dot />;
      },
    },
    {
      key: 'form_type',
      label: 'Form / Source',
      sortable: true,
      render: (l) => (
        <span
          className="font-mono text-xs text-slate-800 block max-w-[140px] truncate"
          title={l.form_type ?? '—'}
          translate="no"
        >
          {l.form_type ? l.form_type.replace(/_/g, ' ') : '—'}
        </span>
      ),
    },
    {
      key: 'recipient_domain',
      label: 'Target & Provider',
      sortable: true,
      exportValue: (l) =>
        [l.recipient_domain, l.provider_key].filter(Boolean).join(' · ') || '—',
      render: (l) => (
        <div className="max-w-[165px] min-w-0">
          <p
            className="text-xs font-medium text-slate-900 truncate"
            title={l.recipient_domain ?? ''}
            translate="no"
          >
            {l.recipient_domain || '—'}
          </p>
          {l.provider_key && (
            <p className="font-mono text-[11px] text-slate-600 truncate" translate="no">
              {l.provider_key}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'ip_hash',
      label: 'Client IP Hash',
      className: 'px-2.5',
      render: (l) => (
        <span
          className="font-mono text-xs text-slate-600"
          title={l.ip_hash ?? 'Unavailable'}
          translate="no"
        >
          {l.ip_hash ? `${l.ip_hash.slice(0, 12)}…` : '—'}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Recorded',
      sortable: true,
      numeric: true,
      className: 'px-2.5',
      exportValue: (l) => formatDate(l.created_at, true),
      render: (l) => (
        <span
          className="text-xs text-slate-600 whitespace-nowrap"
          title={formatDate(l.created_at, true)}
        >
          {formatDate(l.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      align: 'right',
      className: 'px-2.5',
      render: (l) => (
        <button
          type="button"
          onClick={() => setSelectedAntiAbuseLog(l)}
          aria-label={`View security log ${l.event_type}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const antiAbuseEventOptions = useMemo(() => {
    const keys = new Set<string>([
      'master_switch_blocked',
      'unverified_reply_blocked',
      'daily_cap_blocked',
      'captcha_failed',
      'rate_limited',
      'honeypot_triggered',
      'timing_too_fast',
      'outbound_allowed',
      'settings_updated',
    ]);
    antiAbuseLogs.forEach((l) => {
      if (l.event_type) keys.add(l.event_type);
    });
    return Array.from(keys).map((k) => ({
      value: k,
      label: getAntiAbuseEventMeta(k).label,
    }));
  }, [antiAbuseLogs]);

  const auditColumns: TableColumn<AuditLogRow>[] = [
    {
      key: 'seq_id',
      label: '#Seq',
      sortable: true,
      numeric: true,
      sortValue: (l) => Number(l.seq_id ?? 0),
      exportValue: (l) => (l.seq_id ? String(l.seq_id) : ''),
      render: (l) => (
        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
          {l.seq_id ? `#${l.seq_id}` : '—'}
        </span>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortable: true,
      sortValue: (l) => getAuditRowCategoryMeta(l).label,
      exportValue: (l) => getAuditRowCategoryMeta(l).label,
      render: (l) => {
        const cat = getAuditRowCategoryMeta(l);
        return <AdminStatusPill label={cat.label} tone={cat.tone} />;
      },
    },
    {
      key: 'severity',
      label: 'Severity',
      sortable: true,
      sortValue: (l) => l.severity ?? 'info',
      exportValue: (l) => getAuditSeverityMeta(l.severity).label,
      render: (l) => {
        const sev = getAuditSeverityMeta(l.severity);
        return <AdminStatusPill label={sev.label} tone={sev.tone} dot />;
      },
    },
    {
      key: 'action',
      label: 'Action',
      sortable: true,
      isRowHeader: true,
      render: (l) => (
        <span
          className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 block max-w-[145px] truncate"
          title={l.action}
          translate="no"
        >
          {l.action}
        </span>
      ),
    },
    {
      key: 'entity_type',
      label: 'Entity',
      sortable: true,
      render: (l) => (
        <span
          className="text-xs font-medium text-slate-700 block max-w-[115px] truncate"
          title={l.entity_type}
        >
          {l.entity_type}
        </span>
      ),
    },
    {
      key: 'summary',
      label: 'Summary',
      render: (l) => (
        <span className="text-xs text-slate-800 block max-w-[185px] truncate" title={l.summary ?? ''}>
          {l.summary || '—'}
        </span>
      ),
    },
    {
      key: 'actor_email',
      label: 'Actor',
      sortable: true,
      render: (l) => (
        <span
          className="text-xs text-slate-600 block max-w-[135px] truncate"
          title={l.actor_email || 'System'}
        >
          {l.actor_email || 'System'}
        </span>
      ),
    },
    {
      key: 'ip_hash',
      label: 'IP Hash',
      render: (l) => (
        <span
          className="font-mono text-xs text-slate-600 whitespace-nowrap"
          title={l.ip_hash ?? 'Unavailable'}
          translate="no"
        >
          {l.ip_hash ? `${l.ip_hash.slice(0, 10)}…` : '—'}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Timestamp',
      sortable: true,
      numeric: true,
      exportValue: (l) => formatDate(l.created_at, true),
      render: (l) => (
        <span
          className="text-xs text-slate-600 whitespace-nowrap"
          title={formatDate(l.created_at, true)}
        >
          {formatDate(l.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      align: 'right',
      render: (l) => (
        <button
          type="button"
          onClick={() => setSelectedAudit(l)}
          aria-label={`View audit entry ${l.action}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const fraudEventColumns: TableColumn<PaymentFraudEventRow>[] = [
    {
      key: 'severity',
      label: 'Severity',
      sortable: true,
      exportValue: (e) => getAuditSeverityMeta(e.severity).label,
      render: (e) => {
        const sev = getAuditSeverityMeta(e.severity);
        return <AdminStatusPill label={sev.label} tone={sev.tone} dot />;
      },
    },
    {
      key: 'event_type',
      label: 'Security Event',
      sortable: true,
      isRowHeader: true,
      exportValue: (e) => formatEventSlug(e.event_type),
      render: (e) => (
        <div className="min-w-0 max-w-[180px]">
          <p className="text-xs font-semibold text-slate-900 truncate" title={e.event_type}>
            {formatEventSlug(e.event_type)}
          </p>
          <p className="font-mono text-[11px] text-slate-600 truncate" translate="no">
            {e.event_type}
          </p>
        </div>
      ),
    },
    {
      key: 'provider_key',
      label: 'Provider',
      sortable: true,
      render: (e) => (
        <span className="font-mono text-xs text-slate-700 capitalize" translate="no">
          {e.provider_key || '—'}
        </span>
      ),
    },
    {
      key: 'reference',
      label: 'Reference',
      sortable: true,
      render: (e) => (
        <span
          className="font-mono text-xs text-slate-800 block max-w-[140px] truncate"
          title={e.reference ?? ''}
          translate="no"
        >
          {e.reference || '—'}
        </span>
      ),
    },
    {
      key: 'risk_score',
      label: 'Risk',
      sortable: true,
      numeric: true,
      render: (e) => (
        <AdminStatusPill
          label={String(e.risk_score)}
          tone={e.risk_score >= 70 ? 'rose' : e.risk_score >= 40 ? 'amber' : 'slate'}
        />
      ),
    },
    {
      key: 'ip_hash',
      label: 'IP Hash',
      render: (e) => (
        <span
          className="font-mono text-xs text-slate-600 whitespace-nowrap"
          title={e.ip_hash ?? 'Unavailable'}
          translate="no"
        >
          {e.ip_hash ? `${e.ip_hash.slice(0, 10)}…` : '—'}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Recorded',
      sortable: true,
      numeric: true,
      exportValue: (e) => formatDate(e.created_at, true),
      render: (e) => (
        <span className="text-xs text-slate-600 whitespace-nowrap" title={formatDate(e.created_at, true)}>
          {formatDate(e.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      align: 'right',
      render: (e) => (
        <button
          type="button"
          onClick={() => setSelectedFraudEvent(e)}
          aria-label={`View fraud event ${e.event_type}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const webhookEventColumns: TableColumn<PaymentWebhookEventRow>[] = [
    {
      key: 'provider',
      label: 'Gateway',
      sortable: true,
      isRowHeader: true,
      render: (w) => (
        <span className="font-mono text-xs font-semibold text-slate-900 capitalize" translate="no">
          {w.provider}
        </span>
      ),
    },
    {
      key: 'event_type',
      label: 'Webhook Event',
      sortable: true,
      render: (w) => (
        <span
          className="font-mono text-xs text-slate-800 block max-w-[165px] truncate"
          title={w.event_type}
          translate="no"
        >
          {w.event_type}
        </span>
      ),
    },
    {
      key: 'reference',
      label: 'Reference',
      sortable: true,
      render: (w) => (
        <span
          className="font-mono text-xs text-slate-700 block max-w-[140px] truncate"
          title={w.reference ?? ''}
          translate="no"
        >
          {w.reference || '—'}
        </span>
      ),
    },
    {
      key: 'signature_valid',
      label: 'Signature',
      sortable: true,
      exportValue: (w) => (w.signature_valid ? 'Valid' : 'Invalid'),
      render: (w) => (
        <AdminStatusPill
          label={w.signature_valid ? 'Valid' : 'Invalid'}
          tone={w.signature_valid ? 'emerald' : 'rose'}
          dot
        />
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      exportValue: (w) => getWebhookStatusMeta(w.status).label,
      render: (w) => {
        const st = getWebhookStatusMeta(w.status);
        return <AdminStatusPill label={st.label} tone={st.tone} />;
      },
    },
    {
      key: 'created_at',
      label: 'Received',
      sortable: true,
      numeric: true,
      exportValue: (w) => formatDate(w.created_at, true),
      render: (w) => (
        <span className="text-xs text-slate-600 whitespace-nowrap" title={formatDate(w.created_at, true)}>
          {formatDate(w.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      align: 'right',
      render: (w) => (
        <button
          type="button"
          onClick={() => setSelectedWebhookEvent(w)}
          aria-label={`View webhook event ${w.event_type}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const smsLogColumns: TableColumn<SmsDispatchLogRow>[] = [
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      exportValue: (s) => getSmsStatusMeta(s.status).label,
      render: (s) => {
        const st = getSmsStatusMeta(s.status);
        return <AdminStatusPill label={st.label} tone={st.tone} dot />;
      },
    },
    {
      key: 'provider_key',
      label: 'Provider',
      sortable: true,
      isRowHeader: true,
      render: (s) => (
        <span className="font-mono text-xs font-semibold text-slate-900" translate="no">
          {s.provider_key}
        </span>
      ),
    },
    {
      key: 'recipient_phone_masked',
      label: 'Recipient (Masked)',
      sortable: true,
      exportValue: (s) => s.recipient_phone_masked || maskPhoneNumber(''),
      render: (s) => (
        <span className="font-mono text-xs text-slate-800 whitespace-nowrap" translate="no">
          {s.recipient_phone_masked || maskPhoneNumber('')}
        </span>
      ),
    },
    {
      key: 'country_prefix',
      label: 'Prefix',
      sortable: true,
      render: (s) => (
        <span className="font-mono text-xs text-slate-600" translate="no">
          {s.country_prefix ? `+${s.country_prefix}` : '—'}
        </span>
      ),
    },
    {
      key: 'context',
      label: 'Context',
      sortable: true,
      render: (s) => (
        <span className="text-xs text-slate-700 block max-w-[140px] truncate" title={s.context}>
          {formatEventSlug(s.context)}
        </span>
      ),
    },
    {
      key: 'segments',
      label: 'Segments',
      sortable: true,
      numeric: true,
      exportValue: (s) => `${s.segments} (${s.encoding})`,
      render: (s) => (
        <span className="text-xs text-slate-700 tabular-nums whitespace-nowrap">
          {s.segments} · <span className="font-mono text-[11px]">{s.encoding}</span>
        </span>
      ),
    },
    {
      key: 'block_code',
      label: 'Block / Reason',
      render: (s) => (
        <span
          className="font-mono text-xs text-slate-600 block max-w-[145px] truncate"
          title={s.block_code || s.error_message || ''}
          translate="no"
        >
          {s.block_code || s.error_message || '—'}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Timestamp',
      sortable: true,
      numeric: true,
      exportValue: (s) => formatDate(s.created_at, true),
      render: (s) => (
        <span className="text-xs text-slate-600 whitespace-nowrap" title={formatDate(s.created_at, true)}>
          {formatDate(s.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      align: 'right',
      render: (s) => (
        <button
          type="button"
          onClick={() => setSelectedSmsLog(s)}
          aria-label={`View SMS dispatch log ${s.provider_key}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const renderTestStatusBadge = (
    status: string | null,
    testedAt: string | null,
    message: string | null
  ) => {
    if (!status) {
      return (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          Connection not tested yet. Use “Test Connection” below to run a live provider check.
        </p>
      );
    }
    const ok = status === 'passed';
    const cls = ok
      ? 'bg-emerald-50 text-emerald-950 border-emerald-200'
      : status === 'not_configured'
        ? 'bg-amber-50 text-amber-950 border-amber-200'
        : 'bg-red-50 text-red-950 border-red-200';
    return (
      <div className={`px-3.5 py-2.5 rounded-lg border text-xs ${cls}`}>
        <div className="flex items-center gap-1.5 font-semibold">
          {ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span className="capitalize">{status.replace(/_/g, ' ')}</span>
          {testedAt && (
            <span className="font-normal opacity-80 tabular-nums">
              · {formatDate(testedAt, true)}
            </span>
          )}
        </div>
        {message && <p className="mt-1 leading-snug">{message}</p>}
      </div>
    );
  };

  const renderDiagnosticChecksPanel = (entry: DiagnosticPanelEntry | undefined) => {
    if (!entry) return null;
    const checks = entry.report?.checks ?? entry.checks ?? [];
    const kindLabel =
      entry.kind === 'webhook_self_test'
        ? 'Webhook Signature Self-Test'
        : entry.kind === 'sandbox_probe'
          ? 'Sandbox Checkout Probe'
          : 'Live Provider Diagnostics';

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900">{kindLabel}</span>
            <AdminStatusPill
              label={entry.ok ? 'Passed' : 'Action Needed'}
              tone={entry.ok ? 'emerald' : 'amber'}
              dot
            />
            {typeof entry.report?.score === 'number' && (
              <AdminStatusPill
                label={`Score ${entry.report.score}/100`}
                tone={
                  entry.report.score >= 85
                    ? 'emerald'
                    : entry.report.score >= 60
                      ? 'amber'
                      : 'rose'
                }
              />
            )}
            {typeof entry.latency_ms === 'number' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-white border border-slate-200 text-slate-700 tabular-nums">
                <Clock className="w-3 h-3 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                {formatNumber(entry.latency_ms)} ms
              </span>
            )}
            {entry.balance && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 tabular-nums">
                Live Credit Balance: {entry.balance}
              </span>
            )}
          </div>
          {entry.tested_at && (
            <span className="text-[11px] text-slate-600 tabular-nums">
              {formatDate(entry.tested_at, true)}
            </span>
          )}
        </div>

        {entry.message && <p className="text-xs text-slate-700 leading-relaxed">{entry.message}</p>}

        {checks.length > 0 && (
          <ul className="space-y-2">
            {checks.map((chk) => {
              const toneCls =
                chk.status === 'pass'
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                  : chk.status === 'fail'
                    ? 'bg-red-50/90 border-red-200 text-red-950'
                    : chk.status === 'warn'
                      ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                      : 'bg-sky-50/80 border-sky-200 text-sky-950';
              return (
                <li
                  key={`${chk.key}-${chk.label}`}
                  className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs ${toneCls}`}
                >
                  {chk.status === 'pass' ? (
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : chk.status === 'fail' ? (
                    <XCircle
                      className="w-4 h-4 shrink-0 mt-0.5 text-red-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5 text-amber-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <Info
                      className="w-4 h-4 shrink-0 mt-0.5 text-sky-700"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-semibold break-words">{chk.label}</p>
                    <p className="opacity-90 leading-snug break-words">{chk.message}</p>
                    {chk.recommendation && (
                      <p className="text-[11px] font-medium opacity-85 pt-0.5 break-words">
                        Recommended action: {chk.recommendation}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const renderNotifCards = (channel: 'sms' | 'email') => {
    const list = notifProviders.filter(
      (p) => p.channel === channel && !INTERNAL_VAULT_PROVIDER_KEYS.has(p.provider_key)
    );
    const canEditNotif = canEditNotifs;

    return (
      <div className="space-y-5">
        {list.map((prov) => {
          const key = prov.provider_key;
          const meta = notifMetaDrafts[key] ?? {
            is_active: prov.is_active,
            is_default: prov.is_default,
            sender_name: prov.sender_name ?? '',
            sender_address_or_id: prov.sender_address_or_id ?? '',
          };
          const pub = notifPublicDrafts[key] ?? {};
          const secDraft = notifSecretDrafts[key] ?? {};
          const configuredSecrets = secretStatusMap[`notification:${key}`] ?? [];
          const secretFields = NOTIF_SECRET_FIELDS[key] ?? [];
          const hasTestRecipient = Boolean((testRecipients[key] ?? '').trim());
          const smsValidation =
            channel === 'sms'
              ? validateSmsProviderConfig(key, meta.sender_address_or_id, pub, secDraft)
              : null;
          const diagEntry = notifDiagnostics[key];

          return (
            <AdminSectionCard
              key={prov.id}
              className={
                prov.is_default ? 'border-[#0C6460] ring-1 ring-[#0C6460]/20' : undefined
              }
              title={prov.display_name}
              description={prov.description ?? undefined}
              icon={
                channel === 'email' ? (
                  <Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                )
              }
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {prov.is_default && (
                    <AdminStatusPill label={`Default ${channel.toUpperCase()}`} tone="forest" dot />
                  )}
                  <AdminStatusPill
                    label={meta.is_active ? 'Active' : 'Inactive'}
                    tone={meta.is_active ? 'emerald' : 'slate'}
                    dot
                  />
                  <label className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEditNotif}
                      checked={meta.is_active}
                      onChange={(e) =>
                        setNotifMetaDrafts((prev) => ({
                          ...prev,
                          [key]: { ...meta, is_active: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Enabled
                  </label>
                  {!prov.is_default && canEditNotif && (
                    <button
                      type="button"
                      disabled={busyKey === `notif-save-${key}`}
                      onClick={() => void saveNotifProvider(prov, true)}
                      className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      Set as Default
                    </button>
                  )}
                </div>
              }
              footer={
                <>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label
                        htmlFor={`${fid}-${key}-testrcpt`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        {channel === 'email'
                          ? 'Optional Test Recipient (blank = handshake check)'
                          : 'Optional Test Phone (blank = credential check)'}
                      </label>
                      <input
                        id={`${fid}-${key}-testrcpt`}
                        type={channel === 'email' ? 'email' : 'tel'}
                        spellCheck={false}
                        value={testRecipients[key] ?? ''}
                        onChange={(e) =>
                          setTestRecipients((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder={
                          channel === 'email' ? 'admin@tslsustainability.com' : '+233240000000'
                        }
                        className="min-h-[44px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-full sm:w-64 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!canEditNotif || busyKey === `notif-test-${key}`}
                      onClick={() => void testNotifProvider(prov)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {hasTestRecipient ? (
                        <Send className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Activity className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {busyKey === `notif-test-${key}`
                        ? 'Testing…'
                        : hasTestRecipient
                          ? channel === 'email'
                            ? 'Send Test Email'
                            : 'Send Test SMS'
                          : 'Test Connection'}
                    </button>
                  </div>

                  {canEditNotif && (
                    <button
                      type="button"
                      disabled={busyKey === `notif-save-${key}`}
                      onClick={() => void saveNotifProvider(prov)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {busyKey === `notif-save-${key}` ? 'Saving…' : 'Save Provider'}
                    </button>
                  )}
                </>
              }
            >
              <div className="space-y-5">
                {/* Live SMS Validation Alerts */}
                {smsValidation && (smsValidation.errors.length > 0 || smsValidation.warnings.length > 0) && (
                  <div className="space-y-2">
                    {smsValidation.errors.length > 0 && (
                      <div
                        role="alert"
                        className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-950 text-xs space-y-1"
                      >
                        <p className="font-semibold flex items-center gap-1.5">
                          <XCircle className="w-4 h-4 shrink-0 text-red-700" strokeWidth={1.75} aria-hidden="true" />
                          Configuration Errors Detected
                        </p>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {smsValidation.errors.map((errMsg) => (
                            <li key={errMsg}>{errMsg}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {smsValidation.warnings.length > 0 && (
                      <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 text-xs space-y-1">
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" strokeWidth={1.75} aria-hidden="true" />
                          Configuration Notices
                        </p>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {smsValidation.warnings.map((warnMsg) => (
                            <li key={warnMsg}>{warnMsg}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Credential Status Summary Strip */}
                {secretFields.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-xs font-semibold text-slate-700 mr-1">
                      Server Secret Status:
                    </span>
                    {secretFields.map((sf) => {
                      const isSet = configuredSecrets.includes(sf.key);
                      const maskInfo = extractMaskedSecret(maskedNotifSecrets, key, sf.key);
                      return (
                        <div key={sf.key} className="inline-flex flex-wrap items-center gap-1.5">
                          <AdminStatusPill
                            label={`${sf.key}: ${isSet ? 'Configured' : 'Not set'}`}
                            tone={isSet ? 'emerald' : 'slate'}
                            dot
                          />
                          {maskInfo.masked && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded bg-white border border-slate-200 text-slate-700"
                              translate="no"
                            >
                              {maskInfo.masked}
                              {maskInfo.encrypted && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold text-[#0C6460]">
                                  <Lock className="w-2.5 h-2.5" strokeWidth={2} aria-hidden="true" />
                                  AES-256-GCM
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor={`${fid}-${key}-sname`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Sender Name
                    </label>
                    <input
                      id={`${fid}-${key}-sname`}
                      type="text"
                      value={meta.sender_name}
                      onChange={(e) =>
                        setNotifMetaDrafts((prev) => ({
                          ...prev,
                          [key]: { ...meta, sender_name: e.target.value },
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`${fid}-${key}-saddr`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {channel === 'email'
                        ? 'Sender Email Address (e.g. info@tslsustainability.com)'
                        : 'Registered Sender ID / From Number'}
                    </label>
                    <input
                      id={`${fid}-${key}-saddr`}
                      type="text"
                      spellCheck={false}
                      value={meta.sender_address_or_id}
                      onChange={(e) =>
                        setNotifMetaDrafts((prev) => ({
                          ...prev,
                          [key]: { ...meta, sender_address_or_id: e.target.value },
                        }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>

                  {/* Provider-specific public configuration */}
                  {key === 'brevo' ? (
                    <>
                      <div>
                        <label
                          htmlFor={`${fid}-brevo-smtp-host`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Brevo SMTP Relay Host
                        </label>
                        <input
                          id={`${fid}-brevo-smtp-host`}
                          type="text"
                          spellCheck={false}
                          value={pub.smtp_host ?? 'smtp-relay.brevo.com'}
                          onChange={(e) =>
                            setNotifPublicDrafts((prev) => ({
                              ...prev,
                              [key]: { ...pub, smtp_host: e.target.value },
                            }))
                          }
                          placeholder="smtp-relay.brevo.com"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`${fid}-brevo-smtp-port`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            SMTP Port
                          </label>
                          <input
                            id={`${fid}-brevo-smtp-port`}
                            type="number"
                            value={pub.smtp_port ?? '587'}
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: { ...pub, smtp_port: e.target.value },
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${fid}-brevo-smtp-enc`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            SMTP Transport Security
                          </label>
                          <select
                            id={`${fid}-brevo-smtp-enc`}
                            value={pub.smtp_secure === 'true' ? 'ssl' : 'tls'}
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: {
                                  ...pub,
                                  smtp_secure: e.target.value === 'ssl' ? 'true' : 'false',
                                },
                              }))
                            }
                            className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="tls">STARTTLS (Port 587)</option>
                            <option value="ssl">Implicit SSL/TLS (Port 465)</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor={`${fid}-brevo-url`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Brevo REST API Base URL (optional)
                        </label>
                        <input
                          id={`${fid}-brevo-url`}
                          type="url"
                          spellCheck={false}
                          value={pub.api_base_url ?? 'https://api.brevo.com/v3'}
                          onChange={(e) =>
                            setNotifPublicDrafts((prev) => ({
                              ...prev,
                              [key]: { ...pub, api_base_url: e.target.value },
                            }))
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${fid}-brevo-reply`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Reply-To Address
                        </label>
                        <input
                          id={`${fid}-brevo-reply`}
                          type="email"
                          spellCheck={false}
                          value={pub.reply_to ?? ''}
                          onChange={(e) =>
                            setNotifPublicDrafts((prev) => ({
                              ...prev,
                              [key]: { ...pub, reply_to: e.target.value },
                            }))
                          }
                          placeholder="info@tslsustainability.com"
                          className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                    </>
                  ) : key === 'custom_smtp' ? (
                    <>
                      <div>
                        <label
                          htmlFor={`${fid}-smtp-host`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          SMTP Host
                        </label>
                        <input
                          id={`${fid}-smtp-host`}
                          type="text"
                          spellCheck={false}
                          value={pub.host ?? ''}
                          onChange={(e) =>
                            setNotifPublicDrafts((prev) => ({
                              ...prev,
                              [key]: { ...pub, host: e.target.value },
                            }))
                          }
                          placeholder="smtp-relay.brevo.com or mail.tslsustainability.com"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`${fid}-smtp-port`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            SMTP Port
                          </label>
                          <input
                            id={`${fid}-smtp-port`}
                            type="number"
                            value={pub.port ?? '587'}
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: { ...pub, port: e.target.value },
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${fid}-smtp-enc`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Encryption
                          </label>
                          <select
                            id={`${fid}-smtp-enc`}
                            value={pub.secure === 'true' ? 'ssl' : 'tls'}
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: {
                                  ...pub,
                                  secure: e.target.value === 'ssl' ? 'true' : 'false',
                                  require_tls: 'true',
                                },
                              }))
                            }
                            className="w-full min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="tls">STARTTLS (Port 587)</option>
                            <option value="ssl">Implicit SSL/TLS (Port 465)</option>
                          </select>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor={`${fid}-${key}-url`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          API Base URL
                        </label>
                        <input
                          id={`${fid}-${key}-url`}
                          type="url"
                          spellCheck={false}
                          value={pub.api_base_url ?? ''}
                          onChange={(e) =>
                            setNotifPublicDrafts((prev) => ({
                              ...prev,
                              [key]: { ...pub, api_base_url: e.target.value },
                            }))
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      {channel === 'sms' ? (
                        <div>
                          <label
                            htmlFor={`${fid}-${key}-cc`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            {key === 'twilio' ? 'Messaging Service SID' : 'Default Country Code'}
                          </label>
                          <input
                            id={`${fid}-${key}-cc`}
                            type="text"
                            spellCheck={false}
                            value={
                              key === 'twilio'
                                ? (pub.messaging_service_sid ?? '')
                                : (pub.country_code ?? '233')
                            }
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: {
                                  ...pub,
                                  [key === 'twilio' ? 'messaging_service_sid' : 'country_code']:
                                    e.target.value,
                                },
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor={`${fid}-${key}-reply`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Reply-To Address
                          </label>
                          <input
                            id={`${fid}-${key}-reply`}
                            type="email"
                            spellCheck={false}
                            value={pub.reply_to ?? ''}
                            onChange={(e) =>
                              setNotifPublicDrafts((prev) => ({
                                ...prev,
                                [key]: { ...pub, reply_to: e.target.value },
                              }))
                            }
                            placeholder="info@tslsustainability.com"
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* Write-only Secret Inputs */}
                  {secretFields.map((sf) => {
                    const isSet = configuredSecrets.includes(sf.key);
                    const maskInfo = extractMaskedSecret(maskedNotifSecrets, key, sf.key);
                    return (
                      <div key={sf.key}>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor={`${fid}-${key}-${sf.key}`}
                            className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                          >
                            <KeyRound
                              className="w-3.5 h-3.5 text-slate-600 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{sf.label}</span>
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {maskInfo.masked && (
                              <span
                                className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 text-slate-700 border border-slate-200"
                                translate="no"
                              >
                                {maskInfo.masked}
                              </span>
                            )}
                            <AdminStatusPill
                              label={isSet ? 'Configured' : 'Not set'}
                              tone={isSet ? 'emerald' : 'slate'}
                              dot
                            />
                          </div>
                        </div>
                        <input
                          id={`${fid}-${key}-${sf.key}`}
                          type="password"
                          autoComplete="new-password"
                          value={secDraft[sf.key] ?? ''}
                          onChange={(e) =>
                            setNotifSecretDrafts((prev) => ({
                              ...prev,
                              [key]: { ...secDraft, [sf.key]: e.target.value },
                            }))
                          }
                          placeholder={
                            isSet
                              ? 'Leave blank to preserve stored secret…'
                              : 'Enter secret credential…'
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    );
                  })}
                </div>

                {renderTestStatusBadge(
                  prov.last_test_status,
                  prov.last_tested_at,
                  prov.last_test_message
                )}
                {renderDiagnosticChecksPanel(diagEntry)}
              </div>
            </AdminSectionCard>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Platform Infrastructure & Governance"
        title="System Configuration & Audit Logs"
        description="Configure payment gateways, email and SMTP relays, SMS providers, RFC 5545 calendar feeds, maintenance gates, and security audit logs."
        breadcrumbs={[{ label: 'Overview', to: '/admin' }, { label: 'System Configuration' }]}
        actions={
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Refresh Status
          </button>
        }
      />

      <AdminKpiGrid columns={4} ariaLabel="System provider status metrics">
        <AdminKpiCard
          label="Default Payment Gateway"
          value={
            paySmsSec.payments_kill_switch
              ? 'Paused'
              : (summaryKpis.defPay?.display_name ?? 'None')
          }
          hint={
            paySmsSec.payments_kill_switch
              ? 'Online gateways paused · Bank Transfer active'
              : summaryKpis.defPay
                ? `Mode: ${summaryKpis.defPay.mode.toUpperCase()} · ${formatNumber(summaryKpis.activePayCount)} active`
                : 'Activate a payment gateway'
          }
          icon={<CreditCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={paySmsSec.payments_kill_switch ? 'amber' : 'teal'}
          loading={loading}
        />
        <AdminKpiCard
          label="Default Email Relay"
          value={
            canManageAntiAbuse && !aaOutboundEnabled
              ? 'Paused'
              : (summaryKpis.defEmail?.display_name ?? 'None')
          }
          hint={
            canManageAntiAbuse && !aaOutboundEnabled
              ? 'Fail-closed kill switch engaged'
              : `${formatNumber(summaryKpis.activeEmailCount)} active · .ics invites ready`
          }
          icon={<Mail className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={canManageAntiAbuse && !aaOutboundEnabled ? 'amber' : 'emerald'}
          loading={loading}
        />
        <AdminKpiCard
          label="Default SMS Provider"
          value={
            !paySmsSec.outbound_sms_enabled
              ? 'Paused'
              : (summaryKpis.defSms?.display_name ?? 'None')
          }
          hint={
            !paySmsSec.outbound_sms_enabled
              ? 'Master SMS kill switch engaged'
              : `${formatNumber(summaryKpis.activeSmsCount)} active · ${formatNumber(todaySmsCount)}/${formatNumber(paySmsSec.daily_outbound_sms_cap)} today`
          }
          icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={!paySmsSec.outbound_sms_enabled ? 'amber' : 'sky'}
          loading={loading}
        />
        <AdminKpiCard
          label="Public Site State"
          value={settingsRow?.maintenance_mode ? 'Maintenance' : 'Operational'}
          hint={`${formatNumber(audits.length)} audit chain records loaded`}
          icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone={settingsRow?.maintenance_mode ? 'amber' : 'forest'}
          loading={loading}
        />
      </AdminKpiGrid>

      {/* Accessible Single-Row Tablist */}
      <div
        role="tablist"
        aria-label="System Configuration"
        className="tsl-tablist gap-2 border-b border-slate-200"
      >
        {tabs.map((t, idx) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${fid}-tab-${t.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                active
                  ? 'text-[#0C6460] bg-[#EFFDFC]/60'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.label}</span>
              {t.key === 'payments' && paySmsSec.payments_kill_switch && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-red-100 text-red-800 border border-red-200">
                  Paused
                </span>
              )}
              {t.key === 'anti-abuse' && canManageAntiAbuse && !aaOutboundEnabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-red-100 text-red-800 border border-red-200">
                  Paused
                </span>
              )}
              {t.key === 'sms' && !paySmsSec.outbound_sms_enabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-red-100 text-red-800 border border-red-200">
                  Paused
                </span>
              )}
              {t.key === 'alerts' && canViewSettings && alertConfig.enabled && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-100 text-emerald-900 border border-emerald-200">
                  On
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PAYMENT PROVIDERS */}
      {activeTab === 'payments' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-payments`} className="space-y-6">
          {/* Vault Encryption Coverage & Emergency Online Payments Kill Switch Banner */}
          {(() => {
            const onlineActive = !paySmsSec.payments_kill_switch;
            const totalPlaintext =
              encryptedSummary.payment_plaintext + encryptedSummary.notification_plaintext;
            const totalEncrypted =
              encryptedSummary.payment_encrypted + encryptedSummary.notification_encrypted;

            return (
              <div
                role="region"
                aria-label="Payment Vault Encryption and Emergency Payments Kill Switch"
                className={`rounded-2xl border-2 p-5 sm:p-6 space-y-4 ${
                  onlineActive
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-red-400 bg-red-50'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${
                        onlineActive ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
                      }`}
                    >
                      {onlineActive ? (
                        <ShieldCheck className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          className={`text-base font-bold tracking-tight ${
                            onlineActive ? 'text-emerald-950' : 'text-red-950'
                          }`}
                        >
                          {onlineActive
                            ? 'ONLINE PAYMENT GATEWAYS ACTIVE'
                            : 'ONLINE PAYMENTS PAUSED — BANK TRANSFER / INVOICE ONLY'}
                        </h2>
                        <AdminStatusPill
                          label={onlineActive ? 'Checkout Live' : 'Emergency Kill Switch Engaged'}
                          tone={onlineActive ? 'emerald' : 'rose'}
                          dot
                        />
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          onlineActive ? 'text-emerald-900' : 'text-red-900'
                        }`}
                      >
                        {onlineActive
                          ? 'Active online gateways (Paystack, Stripe, Hubtel, Flutterwave) accept delegate checkout sessions under configured velocity and webhook guards. Pausing online gateways immediately blocks card and mobile-money checkout while keeping Bank Transfer and Corporate Invoice workflows open.'
                          : 'All card and mobile-money checkout initiations through Paystack, Stripe, Hubtel, and Flutterwave are paused at the server boundary. Bank Transfer and Corporate Invoice registrations remain fully available.'}
                      </p>
                    </div>
                  </div>

                  {canManageSecurityControls && (
                    <button
                      type="button"
                      disabled={savingPaySecurity}
                      onClick={() => setConfirmPayKillSwitchTarget(onlineActive)}
                      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                        onlineActive
                          ? 'bg-red-700 hover:bg-red-800 text-white focus-visible:ring-red-700'
                          : 'bg-[#0C6460] hover:bg-[#094F4C] text-white focus-visible:ring-[#0C6460]'
                      }`}
                    >
                      <Power className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {onlineActive ? 'Pause Online Payments' : 'Resume Online Payments'}
                    </button>
                  )}
                </div>

                {/* AES-256-GCM Secret Vault Coverage Strip */}
                <div className="pt-3 border-t border-slate-900/10 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-800">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      <Lock className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      AES-256-GCM Secret Vault:
                    </span>
                    <AdminStatusPill
                      label={`Payment Keys: ${formatNumber(encryptedSummary.payment_encrypted)} encrypted${encryptedSummary.payment_plaintext > 0 ? ` · ${formatNumber(encryptedSummary.payment_plaintext)} legacy` : ''}`}
                      tone={encryptedSummary.payment_plaintext > 0 ? 'amber' : 'emerald'}
                      dot
                    />
                    <AdminStatusPill
                      label={`Notification Keys: ${formatNumber(encryptedSummary.notification_encrypted)} encrypted${encryptedSummary.notification_plaintext > 0 ? ` · ${formatNumber(encryptedSummary.notification_plaintext)} legacy` : ''}`}
                      tone={encryptedSummary.notification_plaintext > 0 ? 'amber' : 'emerald'}
                      dot
                    />
                    {totalPlaintext === 0 && totalEncrypted > 0 && (
                      <span className="text-[11px] font-medium text-emerald-900">
                        All stored provider secrets are encrypted at rest.
                      </span>
                    )}
                  </div>

                  {totalPlaintext > 0 && canManageSecurityControls && (
                    <button
                      type="button"
                      disabled={rotatingSecrets}
                      onClick={() => void handleRotateEncryptSecrets()}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                    >
                      {rotatingSecrets ? (
                        <Loader2
                          className="w-3.5 h-3.5 motion-safe:animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Lock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {rotatingSecrets
                        ? 'Encrypting Legacy Secrets…'
                        : `Encrypt Legacy Secrets (AES-256-GCM) (${formatNumber(totalPlaintext)})`}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Direct link banner to Finance Desk Policy Configuration */}
          <div className="rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white border border-[#0C6460]/20 text-[#0C6460] shrink-0">
                <Scale className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#024526]">
                  Statutory Tax, Refund &amp; Payment Dispute Policies
                </h2>
                <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                  Manage Organisation TIN, Ghana GRA VAT/NHIL/GETFund/COVID levy settings, cancellation refund windows, and payment challenge SLAs directly in the Finance Desk.
                </p>
              </div>
            </div>
            <Link
              to="/admin/finance?tab=policies"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              <span>Configure Ghana GRA Tax, Refund &amp; Dispute Policies in Finance Desk</span>
              <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-slate-600">Loading payment providers…</p>
          ) : (
            paymentProviders.map((prov) => {
              const key = prov.provider_key;
              const meta = payMetaDrafts[key] ?? {
                is_active: prov.is_active,
                is_default: prov.is_default,
                mode: prov.mode,
              };
              const pub = payPublicDrafts[key] ?? {};
              const secDraft = paySecretDrafts[key] ?? {};
              const pubFields = PAYMENT_PUBLIC_FIELDS[key] ?? [];
              const secFields = PAYMENT_SECRET_FIELDS[key] ?? [];
              const configuredSecrets = secretStatusMap[`payment:${key}`] ?? [];
              const canEditPay = canEditPayments;
              const normalizedSecDraft =
                key === 'flutterwave' && secDraft.webhook_hash
                  ? { ...secDraft, webhook_secret_hash: secDraft.webhook_hash }
                  : secDraft;
              const normalizedConfigured =
                key === 'flutterwave' && configuredSecrets.includes('webhook_hash')
                  ? [...configuredSecrets, 'webhook_secret_hash']
                  : configuredSecrets;
              const keyParity = validatePaymentKeyParity(
                key,
                meta.mode,
                pub,
                normalizedSecDraft,
                normalizedConfigured
              );
              const webhookKey = isWebhookProviderKey(key) ? key : null;
              const webhookUrl = webhookKey ? `${siteOrigin}${PAYMENT_WEBHOOK_PATHS[webhookKey]}` : null;
              const requiredEvents = webhookKey ? PAYMENT_WEBHOOK_REQUIRED_EVENTS[webhookKey] : [];
              const diagEntry = payDiagnostics[key];

              return (
                <AdminSectionCard
                  key={prov.id}
                  className={
                    prov.is_default ? 'border-[#0C6460] ring-1 ring-[#0C6460]/20' : undefined
                  }
                  title={prov.display_name}
                  description={prov.description ?? undefined}
                  icon={<CreditCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      {prov.is_default && (
                        <AdminStatusPill label="Default Gateway" tone="forest" dot />
                      )}
                      <AdminStatusPill
                        label={meta.mode === 'live' ? 'Live' : 'Sandbox'}
                        tone={meta.mode === 'live' ? 'emerald' : 'amber'}
                        dot
                      />
                      {key !== 'bank_transfer' && (
                        <select
                          aria-label={`${prov.display_name} environment mode`}
                          disabled={!canEditPay}
                          value={meta.mode}
                          onChange={(e) =>
                            setPayMetaDrafts((prev) => ({
                              ...prev,
                              [key]: { ...meta, mode: e.target.value as 'sandbox' | 'live' },
                            }))
                          }
                          className="min-h-[44px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg disabled:opacity-60"
                        >
                          <option value="sandbox">Sandbox / Test</option>
                          <option value="live">Live Production</option>
                        </select>
                      )}
                      <label className="inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEditPay}
                          checked={meta.is_active}
                          onChange={(e) =>
                            setPayMetaDrafts((prev) => ({
                              ...prev,
                              [key]: { ...meta, is_active: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        Active
                      </label>
                      {!prov.is_default && canEditPay && (
                        <button
                          type="button"
                          disabled={busyKey === `pay-save-${key}`}
                          onClick={() => void savePaymentProvider(prov, true)}
                          className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors"
                        >
                          Set Default
                        </button>
                      )}
                    </div>
                  }
                  footer={
                    <>
                      <span className="text-xs text-slate-600 tabular-nums">
                        Updated {formatDate(prov.updated_at, true)}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!canEditPay || busyKey !== null}
                          onClick={() => void testPaymentProvider(prov, false)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          {busyKey === `pay-test-${key}` ? (
                            <Loader2
                              className="w-3.5 h-3.5 motion-safe:animate-spin"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : (
                            <Activity className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          )}
                          {busyKey === `pay-test-${key}` ? 'Running…' : 'Run Full Diagnostics'}
                        </button>

                        {meta.mode === 'sandbox' && key !== 'bank_transfer' && (
                          <button
                            type="button"
                            disabled={!canEditPay || busyKey !== null}
                            onClick={() => void testPaymentProvider(prov, true)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            {busyKey === `pay-probe-${key}` ? (
                              <Loader2
                                className="w-3.5 h-3.5 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            {busyKey === `pay-probe-${key}` ? 'Probing…' : 'Sandbox Probe'}
                          </button>
                        )}

                        {key !== 'bank_transfer' && (
                          <button
                            type="button"
                            disabled={!canEditPay || busyKey !== null}
                            onClick={() => void simulateWebhookSelfTest(prov)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            {busyKey === `pay-webhook-${key}` ? (
                              <Loader2
                                className="w-3.5 h-3.5 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Webhook className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            {busyKey === `pay-webhook-${key}`
                              ? 'Testing…'
                              : 'Webhook Signature Self-Test'}
                          </button>
                        )}

                        {canEditPay && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void savePaymentProvider(prov)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            {busyKey === `pay-save-${key}` ? 'Saving…' : 'Save Configuration'}
                          </button>
                        )}
                      </div>
                    </>
                  }
                >
                  <div className="space-y-5">
                    {/* Live Key Format & Environment Mode Parity Check */}
                    {(keyParity.errors.length > 0 || keyParity.warnings.length > 0) && (
                      <div className="space-y-2">
                        {keyParity.errors.length > 0 && (
                          <div
                            role="alert"
                            className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-950 text-xs space-y-1"
                          >
                            <p className="font-semibold flex items-center gap-1.5">
                              <XCircle
                                className="w-4 h-4 shrink-0 text-red-700"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              Key &amp; Mode Parity Error ({meta.mode.toUpperCase()})
                            </p>
                            <ul className="list-disc pl-5 space-y-0.5">
                              {keyParity.errors.map((errMsg) => (
                                <li key={errMsg}>{errMsg}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {keyParity.warnings.length > 0 && (
                          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 text-xs space-y-1">
                            <p className="font-semibold flex items-center gap-1.5">
                              <AlertTriangle
                                className="w-4 h-4 shrink-0 text-amber-700"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              Gateway Readiness Notices
                            </p>
                            <ul className="list-disc pl-5 space-y-0.5">
                              {keyParity.warnings.map((warnMsg) => (
                                <li key={warnMsg}>{warnMsg}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Server Key Status & Masked AES-256-GCM Previews */}
                    {secFields.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-xs font-semibold text-slate-700 mr-1">
                          Server Key Status:
                        </span>
                        {secFields.map((sf) => {
                          const isSet = configuredSecrets.includes(sf.key);
                          const maskInfo = extractMaskedSecret(maskedPaySecrets, key, sf.key);
                          return (
                            <div key={sf.key} className="inline-flex flex-wrap items-center gap-1.5">
                              <AdminStatusPill
                                label={`${sf.key}: ${isSet ? 'Configured' : 'Not set'}`}
                                tone={isSet ? 'emerald' : 'slate'}
                                dot
                              />
                              {maskInfo.masked && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono rounded bg-white border border-slate-200 text-slate-700"
                                  translate="no"
                                >
                                  {maskInfo.masked}
                                  {maskInfo.encrypted && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold text-[#0C6460]">
                                      <Lock className="w-2.5 h-2.5" strokeWidth={2} aria-hidden="true" />
                                      AES-256-GCM
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Production Webhook Endpoint URL & Required Gateway Events */}
                    {webhookKey && webhookUrl && (
                      <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                            <Webhook
                              className="w-3.5 h-3.5 text-[#0C6460]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            Production Webhook Endpoint URL
                          </span>
                          <span className="text-[11px] text-slate-600">
                            Paste into your {prov.display_name} dashboard webhook settings
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <code
                            className="min-w-0 flex-1 px-3 py-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-[#0C6460] truncate"
                            title={webhookUrl}
                            translate="no"
                          >
                            {webhookUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyWebhookUrl(webhookKey)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            {copiedWebhookKey === webhookKey ? (
                              <Check
                                className="w-3.5 h-3.5 text-emerald-700"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            {copiedWebhookKey === webhookKey ? 'Copied URL' : 'Copy Webhook URL'}
                          </button>
                        </div>

                        {requiredEvents.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] font-semibold text-slate-600 mr-1">
                              Required events:
                            </span>
                            {requiredEvents.map((ev) => (
                              <code
                                key={ev}
                                className="px-2 py-0.5 text-[11px] font-mono rounded bg-white border border-slate-200 text-slate-700"
                                translate="no"
                              >
                                {ev}
                              </code>
                            ))}
                          </div>
                        )}

                        {webhookKey === 'paystack' && (
                          <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/80 leading-relaxed">
                            <span className="font-semibold text-slate-800">
                              Official Paystack Webhook IPs:
                            </span>{' '}
                            <code className="font-mono text-slate-800" translate="no">
                              {PAYSTACK_OFFICIAL_WEBHOOK_IPS.join(', ')}
                            </code>
                            . Enable the IP allowlist toggle in the Anti-Fraud Controls card below to enforce source-IP filtering.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {pubFields.map((pf) => (
                        <div key={pf.key}>
                          <label
                            htmlFor={`${fid}-${key}-${pf.key}`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            {pf.label}
                          </label>
                          <input
                            id={`${fid}-${key}-${pf.key}`}
                            type="text"
                            spellCheck={false}
                            value={pub[pf.key] ?? ''}
                            onChange={(e) =>
                              setPayPublicDrafts((prev) => ({
                                ...prev,
                                [key]: { ...pub, [pf.key]: e.target.value },
                              }))
                            }
                            placeholder={pf.placeholder}
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                      ))}

                      {secFields.map((sf) => {
                        const isSet = configuredSecrets.includes(sf.key);
                        const maskInfo = extractMaskedSecret(maskedPaySecrets, key, sf.key);
                        return (
                          <div key={sf.key}>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <label
                                htmlFor={`${fid}-${key}-${sf.key}`}
                                className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                              >
                                <KeyRound
                                  className="w-3.5 h-3.5 text-slate-600 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>{sf.label}</span>
                              </label>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {maskInfo.masked && (
                                  <span
                                    className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 text-slate-700 border border-slate-200"
                                    translate="no"
                                  >
                                    {maskInfo.masked}
                                  </span>
                                )}
                                <AdminStatusPill
                                  label={isSet ? 'Configured' : 'Not set'}
                                  tone={isSet ? 'emerald' : 'slate'}
                                  dot
                                />
                              </div>
                            </div>
                            <input
                              id={`${fid}-${key}-${sf.key}`}
                              type="password"
                              autoComplete="new-password"
                              value={secDraft[sf.key] ?? ''}
                              onChange={(e) =>
                                setPaySecretDrafts((prev) => ({
                                  ...prev,
                                  [key]: { ...secDraft, [sf.key]: e.target.value },
                                }))
                              }
                              placeholder={
                                isSet
                                  ? 'Leave blank to preserve existing secret…'
                                  : 'Enter secret key…'
                              }
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                            />
                          </div>
                        );
                      })}
                    </div>

                    {renderTestStatusBadge(
                      prov.last_test_status,
                      prov.last_tested_at,
                      prov.last_test_message
                    )}
                    {renderDiagnosticChecksPanel(diagEntry)}
                  </div>
                </AdminSectionCard>
              );
            })
          )}

          {/* Payment Anti-Fraud & Velocity Controls Card */}
          <AdminSectionCard
            title="Payment Anti-Fraud & Velocity Controls"
            description="Server-enforced webhook validation, key-mode parity guards, initiation rate limits, and high-value payment alerts across all payment gateways."
            icon={<Sliders className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              !canManageAntiAbuse ? (
                <AdminStatusPill label="Read-Only (Admin Required)" tone="slate" />
              ) : (
                <AdminStatusPill label="Server-Enforced" tone="teal" dot />
              )
            }
            footer={
              <>
                <span className="text-xs text-slate-600 tabular-nums">
                  {paySmsSec.updated_at
                    ? `Last updated: ${formatDate(paySmsSec.updated_at, true)}`
                    : 'Live policy defaults'}
                </span>
                {canManageAntiAbuse && (
                  <button
                    type="button"
                    disabled={savingPaySecurity}
                    onClick={() => void handleSavePaymentSecurity()}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingPaySecurity ? 'Saving Fraud Controls…' : 'Save Fraud Controls'}
                  </button>
                )}
              </>
            }
          >
            <div className="space-y-5">
              {/* 4 Policy Guardrail Toggles */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageAntiAbuse}
                    checked={paySmsSec.enforce_key_mode_parity}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        enforce_key_mode_parity: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-[#0C6460] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Enforce Key &amp; Environment Mode Parity
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Blocks saving or running live checkouts if test keys are loaded in live mode, or if keys from another gateway are pasted into the wrong field.
                    </p>
                  </div>
                </label>

                <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageAntiAbuse}
                    checked={paySmsSec.require_webhook_secret_for_live}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        require_webhook_secret_for_live: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-[#0C6460] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Require Webhook Secret for Live Mode
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Requires a configured signing secret before switching gateways into live mode so forged webhook callbacks cannot mark registrations paid.
                    </p>
                  </div>
                </label>

                <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageAntiAbuse}
                    checked={paySmsSec.paystack_double_verify_webhook}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        paystack_double_verify_webhook: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-[#0C6460] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Double-Check Paystack Webhooks via API
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Re-queries Paystack’s transaction API after HMAC validation to confirm amount, currency, and settlement status before marking an invoice paid.
                    </p>
                  </div>
                </label>

                <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageAntiAbuse}
                    checked={paySmsSec.paystack_verify_source_ip}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        paystack_verify_source_ip: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-[#0C6460] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      Restrict Paystack Webhooks to Official IPs
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Rejects Paystack webhook deliveries whose originating IP is not in{' '}
                      <code className="font-mono text-slate-800" translate="no">
                        {PAYSTACK_OFFICIAL_WEBHOOK_IPS.join(', ')}
                      </code>
                      .
                    </p>
                  </div>
                </label>
              </div>

              {/* 5 Numeric Velocity & High-Value Thresholds */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor={`${fid}-pay-max-ip`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max Payment Initiations / IP (15m)
                  </label>
                  <input
                    id={`${fid}-pay-max-ip`}
                    type="number"
                    min={1}
                    max={500}
                    disabled={!canManageAntiAbuse}
                    value={paySmsSec.max_initiations_per_ip_15m}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        max_initiations_per_ip_15m: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-pay-max-reg`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max Attempts / Registration (1h)
                  </label>
                  <input
                    id={`${fid}-pay-max-reg`}
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageAntiAbuse}
                    value={paySmsSec.max_initiations_per_registration_hour}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        max_initiations_per_registration_hour: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-pay-max-lookup`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max Lookup Checks / IP (15m)
                  </label>
                  <input
                    id={`${fid}-pay-max-lookup`}
                    type="number"
                    min={1}
                    max={1000}
                    disabled={!canManageAntiAbuse}
                    value={paySmsSec.max_verify_attempts_per_ip_15m}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        max_verify_attempts_per_ip_15m: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-pay-hv-ghs`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    High-Value Alert Threshold (GHS)
                  </label>
                  <input
                    id={`${fid}-pay-hv-ghs`}
                    type="number"
                    min={0}
                    step={100}
                    disabled={!canManageAntiAbuse}
                    value={paySmsSec.high_value_alert_threshold_ghs}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        high_value_alert_threshold_ghs: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-pay-hv-usd`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    High-Value Alert Threshold (USD)
                  </label>
                  <input
                    id={`${fid}-pay-hv-usd`}
                    type="number"
                    min={0}
                    step={50}
                    disabled={!canManageAntiAbuse}
                    value={paySmsSec.high_value_alert_threshold_usd}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        high_value_alert_threshold_usd: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              {/* Blocked Email Domains */}
              <div>
                <label
                  htmlFor={`${fid}-pay-blocked-domains`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Blocked Disposable / High-Risk Email Domains (one domain per line)
                </label>
                <textarea
                  id={`${fid}-pay-blocked-domains`}
                  rows={3}
                  spellCheck={false}
                  disabled={!canManageAntiAbuse}
                  value={blockedDomainsDraft}
                  onChange={(e) => setBlockedDomainsDraft(e.target.value)}
                  placeholder={'mailinator.com\ntempmail.com'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>
          </AdminSectionCard>

          {/* Recent Payment Fraud & Webhook Security Events Compact Summary */}
          <AdminSectionCard
            title="Recent Payment Fraud & Webhook Security Events"
            description="Latest velocity blocks, webhook signature checks, amount mismatches, and high-value payment flags recorded across gateways."
            icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              canViewAudit ? (
                <button
                  type="button"
                  onClick={() => setAuditSubView('fraud_webhooks')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <span>Open Full Fraud &amp; Webhook Ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : undefined
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Fraud &amp; Velocity Events
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatNumber(fraudEvents.length)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Webhook Deliveries Logged
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatNumber(webhookEvents.length)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Invalid Signatures / Failed Webhooks
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatNumber(
                      webhookEvents.filter((w) => !w.signature_valid || w.status === 'failed')
                        .length
                    )}
                  </p>
                </div>
              </div>

              {fraudEvents.length === 0 && webhookEvents.length === 0 ? (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-3">
                  No payment fraud alerts or gateway webhook deliveries have been recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {fraudEvents.slice(0, 5).map((ev) => {
                    const sev = getAuditSeverityMeta(ev.severity);
                    return (
                      <div
                        key={ev.id}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <AdminStatusPill label={sev.label} tone={sev.tone} dot />
                          <span className="font-semibold text-slate-900">
                            {formatEventSlug(ev.event_type)}
                          </span>
                          {ev.provider_key && (
                            <span className="font-mono text-slate-600 capitalize" translate="no">
                              {ev.provider_key}
                            </span>
                          )}
                          {ev.reference && (
                            <code
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]"
                              translate="no"
                            >
                              {ev.reference}
                            </code>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-slate-600 tabular-nums">
                            {formatDate(ev.created_at, true)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedFraudEvent(ev)}
                            aria-label={`View fraud event ${ev.event_type}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {fraudEvents.length === 0 &&
                    webhookEvents.slice(0, 5).map((wh) => {
                      const st = getWebhookStatusMeta(wh.status);
                      return (
                        <div
                          key={wh.id}
                          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <AdminStatusPill
                              label={wh.signature_valid ? 'Valid Signature' : 'Invalid Signature'}
                              tone={wh.signature_valid ? 'emerald' : 'rose'}
                              dot
                            />
                            <AdminStatusPill label={st.label} tone={st.tone} />
                            <span className="font-semibold text-slate-900 capitalize">
                              {wh.provider}
                            </span>
                            <code className="font-mono text-slate-700" translate="no">
                              {wh.event_type}
                            </code>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-slate-600 tabular-nums">
                              {formatDate(wh.created_at, true)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedWebhookEvent(wh)}
                              aria-label={`View webhook event ${wh.event_type}`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            >
                              <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 2: EMAIL PROVIDERS & CALENDAR SYNC */}
      {activeTab === 'email' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-email`} className="space-y-6">
          {/* Calendar Sync Configuration Card */}
          <AdminSectionCard
            title="RFC 5545 Calendar Sync & Email Invites (.ics)"
            description="Live subscribable event calendar feed and automatic .ics email attachment status for Google Calendar, Outlook, and Apple Calendar."
            icon={<Calendar className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <AdminStatusPill
                label={
                  summaryKpis.activeEmailCount > 0
                    ? '.ics Email Attachments Active'
                    : 'Configure Email Provider for .ics Invites'
                }
                tone={summaryKpis.activeEmailCount > 0 ? 'emerald' : 'amber'}
                dot
              />
            }
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-8 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-1">
                    Live Subscribable Feed URL (METHOD:PUBLISH · Africa/Accra)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      className="min-w-0 w-full sm:flex-1 px-3 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-[#0C6460] truncate"
                      translate="no"
                    >
                      {calendarFeedUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyCalendarFeedUrl()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {copiedFeed ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {copiedFeed ? 'Copied' : 'Copy Feed URL'}
                    </button>
                    <a
                      href="/calendar.ics"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Test /calendar.ics
                    </a>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Single-event downloads are served at{' '}
                  <code className="font-mono text-slate-800" translate="no">
                    /api/calendar?slug=&lt;event-slug&gt;
                  </code>{' '}
                  and registration-specific invites at{' '}
                  <code className="font-mono text-slate-800" translate="no">
                    /api/calendar?registration=&lt;code&gt;
                  </code>
                  .
                </p>
              </div>

              <div className="lg:col-span-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">MIME Calendar Invites</span>
                  <AdminStatusPill label="METHOD:REQUEST" tone="teal" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Attachment File</span>
                  <span className="font-mono font-semibold text-slate-800" translate="no">
                    tsl-event-invite.ics
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Active Email Relay</span>
                  <span className="font-semibold text-slate-900">
                    {summaryKpis.defEmail?.display_name ?? 'None'}
                  </span>
                </div>
              </div>
            </div>
          </AdminSectionCard>

          {renderNotifCards('email')}
        </div>
      )}

      {/* TAB 2B: EMAIL SECURITY & ANTI-ABUSE */}
      {activeTab === 'anti-abuse' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-anti-abuse`} className="space-y-6">
          {!canManageAntiAbuse ? (
            <AdminSectionCard
              title="Administrator Access Required"
              description="Email anti-abuse controls, the Master Outbound Email Kill Switch, and security event logs are restricted to Administrators and Super Administrators."
              icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <p className="text-sm text-slate-700">
                Contact a Super Administrator if you require visibility into outbound email protection policies or anti-abuse event logs.
              </p>
            </AdminSectionCard>
          ) : (
            <>
              {/* Master Outbound Email Kill Switch & Fail-Closed Banner */}
              {(() => {
                const isActive = aaOutboundEnabled && !antiAbuseStatus?.failed_closed;
                const todaySent = antiAbuseStatus?.today_outbound_email_count ?? 0;
                const effectiveCap = Math.max(
                  1,
                  antiAbuseStatus?.daily_outbound_email_cap ?? aaDailyCap
                );
                const capPct = Math.min(100, Math.round((todaySent / effectiveCap) * 100));

                return (
                  <div
                    role="region"
                    aria-label="Master Outbound Email Kill Switch"
                    className={`rounded-2xl border-2 p-5 sm:p-6 space-y-4 ${
                      isActive
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-red-400 bg-red-50'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${
                            isActive
                              ? 'bg-emerald-700 text-white'
                              : 'bg-red-700 text-white'
                          }`}
                        >
                          {isActive ? (
                            <ShieldCheck className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <ShieldAlert className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2
                              className={`text-base font-bold tracking-tight ${
                                isActive ? 'text-emerald-950' : 'text-red-950'
                              }`}
                            >
                              {isActive
                                ? 'OUTBOUND EMAIL ACTIVE'
                                : 'PAUSED — FAIL-CLOSED (ALL OUTBOUND EMAILS BLOCKED)'}
                            </h2>
                            <AdminStatusPill
                              label={isActive ? 'Fail-Closed Guard Armed' : 'Kill Switch Engaged'}
                              tone={isActive ? 'emerald' : 'rose'}
                              dot
                            />
                          </div>
                          <p
                            className={`text-xs mt-1 leading-relaxed ${
                              isActive ? 'text-emerald-900' : 'text-red-900'
                            }`}
                          >
                            {isActive
                              ? 'Confirmed paid receipts and authenticated staff email actions are allowed up to the daily cap. If the anti-abuse settings table becomes unreachable, the server automatically fails closed and blocks outbound dispatches.'
                              : 'Every automated and manual outbound email dispatch through Brevo, Resend, or Custom SMTP is currently blocked at the server boundary to protect domain and SMTP provider reputation.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={savingAntiAbuse}
                        onClick={() => setConfirmKillSwitchTarget(!aaOutboundEnabled)}
                        className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                          isActive
                            ? 'bg-red-700 hover:bg-red-800 text-white focus-visible:ring-red-700'
                            : 'bg-[#0C6460] hover:bg-[#094F4C] text-white focus-visible:ring-[#0C6460]'
                        }`}
                      >
                        <Power className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        {isActive ? 'Pause All Outbound Email' : 'Resume Outbound Email'}
                      </button>
                    </div>

                    {/* Today's Outbound Email Cap Meter */}
                    <div className="pt-3 border-t border-slate-900/10 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-800 tabular-nums">
                        <span>Today’s Outbound Email Volume vs Daily Cap</span>
                        <span>
                          {formatNumber(todaySent)} / {formatNumber(effectiveCap)} ({capPct}%)
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Daily outbound email usage"
                        aria-valuenow={todaySent}
                        aria-valuemin={0}
                        aria-valuemax={effectiveCap}
                        className="w-full h-2.5 rounded-full bg-white/90 border border-slate-200 overflow-hidden"
                      >
                        <div
                          className={`h-full rounded-full transition-[width] ${
                            capPct >= 90
                              ? 'bg-red-600'
                              : capPct >= 70
                                ? 'bg-amber-600'
                                : 'bg-[#0C6460]'
                          }`}
                          style={{ width: `${capPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Anti-Abuse Policy, CAPTCHA Runtime & Rate-Limit Configuration */}
              <AdminSectionCard
                title="Public Form Anti-Abuse & CAPTCHA Policy"
                description="Protect SMTP and email providers from suspension caused by unconfirmed form-bombing bots. Changes take effect immediately on all public submission endpoints."
                icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                actions={
                  <AdminStatusPill
                    label={
                      antiAbuseStatus?.captcha_mode === 'turnstile'
                        ? 'Cloudflare Turnstile Active'
                        : 'Server SVG Arithmetic Fallback Active'
                    }
                    tone={antiAbuseStatus?.captcha_mode === 'turnstile' ? 'emerald' : 'teal'}
                    dot
                  />
                }
                footer={
                  <>
                    <span className="text-xs text-slate-600 tabular-nums">
                      {antiAbuseStatus?.settings.updated_at
                        ? `Last updated: ${formatDate(antiAbuseStatus.settings.updated_at, true)}`
                        : 'Live policy'}
                    </span>
                    <button
                      type="button"
                      disabled={savingAntiAbuse}
                      onClick={() => void handleSaveAntiAbusePolicy()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                    >
                      <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {savingAntiAbuse ? 'Saving Policy…' : 'Save Anti-Abuse Policy'}
                    </button>
                  </>
                }
              >
                <div className="space-y-5">
                  {/* Protection Toggles */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Disable Automated Replies to Unconfirmed Submitters
                          </h3>
                          <AdminStatusPill label="Recommended ON" tone="emerald" />
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Blocks automated outbound acknowledgement emails to arbitrary addresses submitted on public forms. External confirmations send only after settled online payment or authenticated staff confirmation.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={aaDisableUnverifiedReplies}
                          onChange={(e) => setAaDisableUnverifiedReplies(e.target.checked)}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        {aaDisableUnverifiedReplies
                          ? 'Protected — unconfirmed external replies blocked'
                          : 'Disabled — external form replies permitted (not recommended)'}
                      </label>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Mandatory CAPTCHA on All Public Forms
                          </h3>
                          <AdminStatusPill
                            label={aaRequireCaptcha ? 'Enforced' : 'Optional'}
                            tone={aaRequireCaptcha ? 'teal' : 'amber'}
                          />
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          Requires human challenge completion on Contact, Academy Enquiry, Callback, Careers, Newsletter, Accessibility, and Event Registration forms alongside honeypot and minimum fill-time checks.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={aaRequireCaptcha}
                          onChange={(e) => setAaRequireCaptcha(e.target.checked)}
                          className="w-4 h-4 accent-[#0C6460]"
                        />
                        {aaRequireCaptcha
                          ? 'CAPTCHA required on every public submission'
                          : 'CAPTCHA bypassed (honeypot & rate limits remain active)'}
                      </label>
                    </div>
                  </div>

                  {/* Cloudflare Turnstile (Post-Domain-Transfer Ready) Control Card */}
                  {(() => {
                    const secretSource =
                      antiAbuseStatus?.turnstile_secret_source ??
                      (antiAbuseStatus?.turnstile_secret_configured ? 'env' : 'none');
                    const secretSourceLabel =
                      secretSource === 'env'
                        ? 'Env Var'
                        : secretSource === 'vault'
                          ? 'Encrypted Vault'
                          : 'Not Set';
                    const siteKeyTrimmed = aaTurnstileSiteKey.trim();
                    const siteKeyValid = siteKeyTrimmed
                      ? isValidTurnstileSiteKey(siteKeyTrimmed)
                      : false;
                    const secretDraftTrimmed = aaTurnstileSecretDraft.trim();
                    const secretDraftValid = secretDraftTrimmed
                      ? isValidTurnstileSecretKey(secretDraftTrimmed)
                      : true;
                    const readyAfterTransfer = Boolean(
                      antiAbuseStatus?.turnstile_ready_after_transfer ??
                        (siteKeyValid &&
                          (secretSource !== 'none' || Boolean(secretDraftTrimmed && secretDraftValid)))
                    );

                    return (
                      <div className="p-4 sm:p-5 rounded-xl border border-[#0C6460]/25 bg-white space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                              <Globe
                                className="w-4 h-4 text-[#0C6460] shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              Cloudflare Turnstile (Post-Domain-Transfer Ready)
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Stage your Cloudflare Turnstile keys now in the AES-256-GCM Admin Vault and keep public forms on the server SVG arithmetic challenge until DNS transfer finishes.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={testingTurnstile}
                            onClick={() => void handleTestTurnstileReadiness()}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                          >
                            {testingTurnstile ? (
                              <Loader2
                                className="w-3.5 h-3.5 motion-safe:animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Activity className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            {testingTurnstile ? 'Checking…' : 'Test Turnstile Readiness'}
                          </button>
                        </div>

                        {/* Status Pills Strip */}
                        <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <AdminStatusPill
                            label={`Active Now: ${
                              antiAbuseStatus?.captcha_mode === 'turnstile'
                                ? 'Cloudflare Turnstile'
                                : 'Server SVG Arithmetic Challenge'
                            }`}
                            tone={antiAbuseStatus?.captcha_mode === 'turnstile' ? 'emerald' : 'teal'}
                            dot
                          />
                          <AdminStatusPill
                            label={`Secret Source: ${secretSourceLabel}`}
                            tone={
                              secretSource === 'env'
                                ? 'emerald'
                                : secretSource === 'vault'
                                  ? 'teal'
                                  : 'slate'
                            }
                            dot
                          />
                          <AdminStatusPill
                            label={`Enforcement: ${
                              aaTurnstileMode === 'deferred_svg_only'
                                ? 'Hold on SVG'
                                : 'Auto When Configured'
                            }`}
                            tone={aaTurnstileMode === 'deferred_svg_only' ? 'amber' : 'emerald'}
                          />
                          <AdminStatusPill
                            label={`Ready After Transfer: ${readyAfterTransfer ? 'Ready' : 'Keys Needed'}`}
                            tone={readyAfterTransfer ? 'emerald' : 'slate'}
                            dot
                          />
                        </div>

                        {/* Enforcement Mode Radio Group */}
                        <fieldset className="space-y-2">
                          <legend className="text-xs font-semibold text-slate-700">
                            Turnstile Enforcement Mode
                          </legend>
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            <label
                              className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-colors ${
                                aaTurnstileMode === 'deferred_svg_only'
                                  ? 'border-[#0C6460] bg-[#EFFDFC]/70'
                                  : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`${fid}-turnstile-mode`}
                                value="deferred_svg_only"
                                checked={aaTurnstileMode === 'deferred_svg_only'}
                                onChange={() => setAaTurnstileMode('deferred_svg_only')}
                                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900">
                                  Hold on SVG Challenge Until Domain Transfer Completes
                                </p>
                                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                  Recommended while DNS transfer is pending. Keys can be stored safely now without triggering Turnstile hostname mismatches.
                                </p>
                              </div>
                            </label>

                            <label
                              className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-colors ${
                                aaTurnstileMode === 'auto_when_configured'
                                  ? 'border-[#0C6460] bg-[#EFFDFC]/70'
                                  : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`${fid}-turnstile-mode`}
                                value="auto_when_configured"
                                checked={aaTurnstileMode === 'auto_when_configured'}
                                onChange={() => setAaTurnstileMode('auto_when_configured')}
                                className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900">
                                  Activate Cloudflare Turnstile Automatically Once Both Keys Are Saved
                                </p>
                                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                  Enables Turnstile across all public forms immediately with zero redeploy once Site Key and Secret Key are active.
                                </p>
                              </div>
                            </label>
                          </div>
                        </fieldset>

                        {/* Site Key & Encrypted Admin Vault Secret Key Inputs */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <label
                                htmlFor={`${fid}-turnstile-key`}
                                className="text-xs font-semibold text-slate-700"
                              >
                                Cloudflare Turnstile Site Key (public)
                              </label>
                              {siteKeyTrimmed && (
                                <AdminStatusPill
                                  label={siteKeyValid ? 'Format Valid' : 'Invalid Format'}
                                  tone={siteKeyValid ? 'emerald' : 'rose'}
                                />
                              )}
                            </div>
                            <input
                              id={`${fid}-turnstile-key`}
                              type="text"
                              spellCheck={false}
                              value={aaTurnstileSiteKey}
                              onChange={(e) => setAaTurnstileSiteKey(e.target.value)}
                              placeholder="0x4AAAAAAA… (leave blank for SVG fallback)"
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                            />
                            <p className="text-[11px] text-slate-600 mt-1">
                              Overrides or pairs with hosting env var{' '}
                              <code className="font-mono text-slate-800" translate="no">
                                VITE_TURNSTILE_SITE_KEY
                              </code>
                              .
                            </p>
                          </div>

                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <label
                                htmlFor={`${fid}-turnstile-secret`}
                                className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                              >
                                <Lock
                                  className="w-3.5 h-3.5 text-[#0C6460] shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>Turnstile Secret Key (Admin Vault)</span>
                              </label>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {antiAbuseStatus?.turnstile_secret_masked && !clearTurnstileSecretPending && (
                                  <span
                                    className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 text-slate-700 border border-slate-200"
                                    translate="no"
                                  >
                                    {antiAbuseStatus.turnstile_secret_masked}
                                  </span>
                                )}
                                {secretDraftTrimmed && !secretDraftValid && (
                                  <AdminStatusPill label="Invalid Format" tone="rose" />
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                id={`${fid}-turnstile-secret`}
                                type={showTurnstileSecret ? 'text' : 'password'}
                                autoComplete="new-password"
                                spellCheck={false}
                                value={aaTurnstileSecretDraft}
                                onChange={(e) => {
                                  setAaTurnstileSecretDraft(e.target.value);
                                  if (e.target.value.trim()) setClearTurnstileSecretPending(false);
                                }}
                                placeholder={
                                  clearTurnstileSecretPending
                                    ? 'Vault secret will be cleared on Save…'
                                    : secretSource !== 'none'
                                      ? 'Leave blank to keep stored secret…'
                                      : '0x4AAAAAAA… (encrypted via AES-256-GCM)'
                                }
                                className="min-w-0 flex-1 min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowTurnstileSecret((prev) => !prev)}
                                aria-label={
                                  showTurnstileSecret
                                    ? 'Hide Turnstile secret input'
                                    : 'Show Turnstile secret input'
                                }
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                              >
                                {showTurnstileSecret ? (
                                  <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                ) : (
                                  <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                )}
                              </button>
                              {secretSource === 'vault' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setClearTurnstileSecretPending((prev) => !prev);
                                    setAaTurnstileSecretDraft('');
                                  }}
                                  aria-label={
                                    clearTurnstileSecretPending
                                      ? 'Cancel clearing stored Turnstile secret'
                                      : 'Clear stored Turnstile secret from vault'
                                  }
                                  className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                                    clearTurnstileSecretPending
                                      ? 'bg-red-50 border-red-300 text-red-700'
                                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 mt-1">
                              Stored write-only with AES-256-GCM encryption. Server env var{' '}
                              <code className="font-mono text-slate-800" translate="no">
                                TURNSTILE_SECRET_KEY
                              </code>{' '}
                              also works automatically on Vercel or Netlify.
                            </p>
                          </div>
                        </div>

                        {/* Turnstile Readiness Diagnostic Result */}
                        {turnstileReadinessResult &&
                          renderDiagnosticChecksPanel({
                            kind: 'diagnostic',
                            ok: turnstileReadinessResult.ok,
                            checks: turnstileReadinessResult.checks,
                            tested_at: turnstileReadinessResult.tested_at,
                            message: turnstileReadinessResult.message,
                          })}

                        {/* Collapsible 4-Step Post-Domain-Transfer Activation Checklist */}
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                          <button
                            type="button"
                            aria-expanded={turnstileGuideOpen}
                            onClick={() => setTurnstileGuideOpen((prev) => !prev)}
                            className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 hover:bg-slate-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0C6460]"
                          >
                            <span>4-Step Post-Domain-Transfer Turnstile Activation Checklist</span>
                            {turnstileGuideOpen ? (
                              <ChevronUp className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                          {turnstileGuideOpen && (
                            <ol className="px-4 pb-4 pt-1 space-y-2 text-xs text-slate-700 list-decimal list-inside border-t border-slate-200/80">
                              <li>
                                Confirm DNS transfer and SSL provisioning complete for{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  tslsustainability.com
                                </code>{' '}
                                and{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  www.tslsustainability.com
                                </code>
                                .
                              </li>
                              <li>
                                In Cloudflare Dashboard → Turnstile, create a Managed widget allowlisting both{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  tslsustainability.com
                                </code>{' '}
                                and{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  www.tslsustainability.com
                                </code>
                                .
                              </li>
                              <li>
                                Save the Site Key and Secret Key directly above into the encrypted Admin Vault (or configure hosting env vars{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  VITE_TURNSTILE_SITE_KEY
                                </code>{' '}
                                and{' '}
                                <code className="font-mono text-slate-900" translate="no">
                                  TURNSTILE_SECRET_KEY
                                </code>
                                ).
                              </li>
                              <li>
                                Switch Enforcement Mode to{' '}
                                <span className="font-semibold text-slate-900">
                                  Activate Cloudflare Turnstile Automatically Once Both Keys Are Saved
                                </span>
                                , click <span className="font-semibold text-slate-900">Save Anti-Abuse Policy</span>, and run{' '}
                                <span className="font-semibold text-slate-900">Test Turnstile Readiness</span> — zero code redeploy required.
                              </li>
                            </ol>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Rate-Limit, Timing & Daily Cap Numeric Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label
                        htmlFor={`${fid}-aa-max`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Max Submissions / Window
                      </label>
                      <input
                        id={`${fid}-aa-max`}
                        type="number"
                        min={1}
                        max={1000}
                        value={aaRateLimitMax}
                        onChange={(e) => setAaRateLimitMax(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-aa-win`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Rate Limit Window (min)
                      </label>
                      <input
                        id={`${fid}-aa-win`}
                        type="number"
                        min={1}
                        max={1440}
                        value={aaRateLimitWindowMin}
                        onChange={(e) => setAaRateLimitWindowMin(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-aa-fill`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Min Form Fill Timing (ms)
                      </label>
                      <input
                        id={`${fid}-aa-fill`}
                        type="number"
                        min={0}
                        max={60000}
                        step={100}
                        value={aaMinFillMs}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setAaMinFillMs(raw === '' ? 0 : Number(raw));
                        }}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fid}-aa-cap`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Daily Outbound Email Cap
                      </label>
                      <input
                        id={`${fid}-aa-cap`}
                        type="number"
                        min={1}
                        max={100000}
                        value={aaDailyCap}
                        onChange={(e) => setAaDailyCap(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-aa-alerts`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Internal Security Alert Recipients (optional, one email per line)
                    </label>
                    <textarea
                      id={`${fid}-aa-alerts`}
                      rows={2}
                      spellCheck={false}
                      value={aaAlertRecipientsText}
                      onChange={(e) => setAaAlertRecipientsText(e.target.value)}
                      placeholder="security@tslsustainability.com"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>
                </div>
              </AdminSectionCard>

              {/* Anti-Abuse & Outbound Email Security Audit Log */}
              <AdminSectionCard
                title={`Anti-Abuse & Outbound Email Security Log (${formatNumber(antiAbuseLogs.length)})`}
                description="Read-only server security log recording blocked unconfirmed replies, CAPTCHA failures, rate limits, honeypot hits, kill-switch blocks, and allowed dispatches."
                icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              >
                <AdminDataTable
                  caption="Anti-Abuse and Outbound Email Security Logs"
                  data={antiAbuseLogs}
                  columns={antiAbuseLogColumns}
                  getRowId={(l) => l.id}
                  loading={loading}
                  enableSelection={false}
                  searchPlaceholder="Search event type, form type, domain, provider, IP hash…"
                  searchAccessor={(l) =>
                    `${l.event_type} ${l.form_type ?? ''} ${l.recipient_domain ?? ''} ${l.provider_key ?? ''} ${l.ip_hash ?? ''}`
                  }
                  filters={[
                    {
                      key: 'event_type',
                      label: 'Event Type',
                      options: antiAbuseEventOptions,
                      predicate: (l, v) => l.event_type === v,
                    },
                    {
                      key: 'form_type',
                      label: 'Form Type',
                      options: [
                        { value: 'contact_inquiry', label: 'Contact Inquiry' },
                        { value: 'academy_inquiry', label: 'Academy Inquiry' },
                        { value: 'callback_request', label: 'Callback Request' },
                        { value: 'career_application', label: 'Career Application' },
                        { value: 'newsletter_subscribe', label: 'Newsletter Subscribe' },
                        { value: 'accessibility_feedback', label: 'Accessibility Feedback' },
                        { value: 'event_registration', label: 'Event Registration' },
                      ],
                      predicate: (l, v) => l.form_type === v,
                    },
                  ]}
                  dateAccessor={(l) => l.created_at}
                  dateFilterLabel="Recorded"
                  defaultSortKey="created_at"
                  defaultSortDir="desc"
                  csvFilename="tsl-email-anti-abuse-logs.csv"
                  emptyTitle="No anti-abuse security events recorded yet"
                  emptyDescription="Blocked bot attempts, CAPTCHA rejections, rate-limit triggers, and outbound email gate decisions appear here in real time."
                />
              </AdminSectionCard>
            </>
          )}
        </div>
      )}

      {/* TAB 3: SMS PROVIDERS & ANTI-PUMPING SHIELD */}
      {activeTab === 'sms' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-sms`} className="space-y-6">
          {/* Master SMS Kill Switch & Daily Volume Meter Banner */}
          {(() => {
            const smsActive = paySmsSec.outbound_sms_enabled;
            const effectiveSmsCap = Math.max(1, paySmsSec.daily_outbound_sms_cap);
            const smsPct = Math.min(100, Math.round((todaySmsCount / effectiveSmsCap) * 100));

            return (
              <div
                role="region"
                aria-label="Master Outbound SMS Kill Switch"
                className={`rounded-2xl border-2 p-5 sm:p-6 space-y-4 ${
                  smsActive ? 'border-emerald-300 bg-emerald-50/70' : 'border-red-400 bg-red-50'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${
                        smsActive ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
                      }`}
                    >
                      {smsActive ? (
                        <ShieldCheck className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          className={`text-base font-bold tracking-tight ${
                            smsActive ? 'text-emerald-950' : 'text-red-950'
                          }`}
                        >
                          {smsActive
                            ? 'OUTBOUND SMS ACTIVE'
                            : 'PAUSED — ALL OUTBOUND SMS BLOCKED'}
                        </h2>
                        <AdminStatusPill
                          label={smsActive ? 'Anti-Pumping Shield Armed' : 'SMS Kill Switch Engaged'}
                          tone={smsActive ? 'emerald' : 'rose'}
                          dot
                        />
                        {todaySmsBlockedCount > 0 && (
                          <AdminStatusPill
                            label={`${formatNumber(todaySmsBlockedCount)} blocked today`}
                            tone="amber"
                          />
                        )}
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          smsActive ? 'text-emerald-900' : 'text-red-900'
                        }`}
                      >
                        {smsActive
                          ? 'Permitted SMS deliveries through Arkesel, Hubtel SMS, mNotify, or Twilio are guarded by country prefix allowlists, per-recipient hourly caps, segment limits, and daily volume ceilings.'
                          : 'Every automated and staff-initiated outbound SMS dispatch is halted at the server boundary to prevent SMS toll-pumping or unexpected credit drain.'}
                      </p>
                    </div>
                  </div>

                  {canManageSecurityControls && (
                    <button
                      type="button"
                      disabled={savingSmsSecurity}
                      onClick={() => setConfirmSmsKillSwitchTarget(!smsActive)}
                      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                        smsActive
                          ? 'bg-red-700 hover:bg-red-800 text-white focus-visible:ring-red-700'
                          : 'bg-[#0C6460] hover:bg-[#094F4C] text-white focus-visible:ring-[#0C6460]'
                      }`}
                    >
                      <Power className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      {smsActive ? 'Pause All Outbound SMS' : 'Resume Outbound SMS'}
                    </button>
                  )}
                </div>

                {/* Daily Outbound SMS Cap Meter */}
                <div className="pt-3 border-t border-slate-900/10 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 tabular-nums">
                    <span>Today’s Outbound SMS Volume vs Daily Cap</span>
                    <span>
                      {formatNumber(todaySmsCount)} / {formatNumber(effectiveSmsCap)} ({smsPct}%) ·{' '}
                      {formatNumber(todaySmsBlockedCount)} blocked
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Daily outbound SMS usage"
                    aria-valuenow={todaySmsCount}
                    aria-valuemin={0}
                    aria-valuemax={effectiveSmsCap}
                    className="w-full h-2.5 rounded-full bg-white/90 border border-slate-200 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] ${
                        smsPct >= 90
                          ? 'bg-red-600'
                          : smsPct >= 70
                            ? 'bg-amber-600'
                            : 'bg-[#0C6460]'
                      }`}
                      style={{ width: `${smsPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* SMS Anti-Pumping & Toll-Fraud Controls Card */}
          <AdminSectionCard
            title="SMS Anti-Pumping & Toll-Fraud Controls"
            description="Restrict outbound SMS destinations to approved calling codes, limit per-number frequency, cap multi-part message segments, and block unpaid external SMS traffic."
            icon={<Ban className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              !canManageSecurityControls ? (
                <AdminStatusPill label="Read-Only (Admin Required)" tone="slate" />
              ) : (
                <AdminStatusPill label="Toll-Fraud Shield Active" tone="teal" dot />
              )
            }
            footer={
              <>
                <span className="text-xs text-slate-600 tabular-nums">
                  Allowed prefixes:{' '}
                  <code className="font-mono text-slate-800" translate="no">
                    {paySmsSec.sms_allowed_country_prefixes.map((p) => `+${p}`).join(', ')}
                  </code>
                </span>
                {canManageSecurityControls && (
                  <button
                    type="button"
                    disabled={savingSmsSecurity}
                    onClick={() => void handleSaveSmsSecurity()}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingSmsSecurity ? 'Saving SMS Guard…' : 'Save SMS Guard'}
                  </button>
                )}
              </>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor={`${fid}-sms-prefixes`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Allowed Country Prefixes
                  </label>
                  <input
                    id={`${fid}-sms-prefixes`}
                    type="text"
                    spellCheck={false}
                    disabled={!canManageSecurityControls}
                    value={smsPrefixesDraft}
                    onChange={(e) => setSmsPrefixesDraft(e.target.value)}
                    placeholder="233, 234"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                  <p className="text-[11px] text-slate-600 mt-1">
                    Comma-separated digits without “+” (Ghana local 0XXXXXXXXX maps to 233).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-sms-daily-cap`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Daily Outbound SMS Cap
                  </label>
                  <input
                    id={`${fid}-sms-daily-cap`}
                    type="number"
                    min={1}
                    max={100000}
                    disabled={!canManageSecurityControls}
                    value={paySmsSec.daily_outbound_sms_cap}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        daily_outbound_sms_cap: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-sms-rcpt-hour`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max SMS / Phone Number (1h)
                  </label>
                  <input
                    id={`${fid}-sms-rcpt-hour`}
                    type="number"
                    min={1}
                    max={50}
                    disabled={!canManageSecurityControls}
                    value={paySmsSec.sms_max_per_recipient_hour}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        sms_max_per_recipient_hour: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${fid}-sms-max-seg`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max Segments / Message (1–10)
                  </label>
                  <input
                    id={`${fid}-sms-max-seg`}
                    type="number"
                    min={1}
                    max={10}
                    disabled={!canManageSecurityControls}
                    value={paySmsSec.sms_max_segments_per_message}
                    onChange={(e) =>
                      setPaySmsSec((prev) => ({
                        ...prev,
                        sms_max_segments_per_message: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  />
                </div>
              </div>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canManageSecurityControls}
                  checked={paySmsSec.sms_block_unpaid_external}
                  onChange={(e) =>
                    setPaySmsSec((prev) => ({
                      ...prev,
                      sms_block_unpaid_external: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 mt-1 accent-[#0C6460] shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      Block Unpaid External SMS
                    </span>
                    <AdminStatusPill label="Recommended ON" tone="emerald" />
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Blocks automated SMS triggers from unpaid or anonymous public submissions while permitting confirmed paid delegate confirmations, feature-phone passes, and authenticated staff sends.
                  </p>
                </div>
              </label>
            </div>
          </AdminSectionCard>

          {/* SMS Gateway Provider Cards */}
          {renderNotifCards('sms')}

          {/* Immutable SMS Dispatch & Block Audit Table */}
          <AdminSectionCard
            title={`SMS Dispatch & Anti-Pumping Audit Log (${formatNumber(smsLogs.length)})`}
            description="Privacy-masked dispatch trail of every sent, blocked, failed, and test SMS across configured gateways."
            icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="SMS Dispatch and Block Audit Logs"
              data={smsLogs}
              columns={smsLogColumns}
              getRowId={(s) => s.id}
              loading={loading}
              enableSelection={false}
              searchPlaceholder="Search provider, masked phone, context, block code…"
              searchAccessor={(s) =>
                `${s.provider_key} ${s.recipient_phone_masked} ${s.country_prefix ?? ''} ${s.context} ${s.status} ${s.block_code ?? ''} ${s.error_message ?? ''}`
              }
              filters={[
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'sent', label: 'Sent' },
                    { value: 'blocked', label: 'Blocked' },
                    { value: 'failed', label: 'Failed' },
                    { value: 'test', label: 'Test' },
                  ],
                  predicate: (s, v) => s.status === v,
                },
                {
                  key: 'provider',
                  label: 'Provider',
                  options: Array.from(new Set(smsLogs.map((r) => r.provider_key))).map((p) => ({
                    value: p,
                    label: p,
                  })),
                  predicate: (s, v) => s.provider_key === v,
                },
              ]}
              dateAccessor={(s) => s.created_at}
              dateFilterLabel="Dispatched"
              defaultSortKey="created_at"
              defaultSortDir="desc"
              csvFilename="tsl-sms-dispatch-logs.csv"
              emptyTitle="No SMS dispatch records logged yet"
              emptyDescription="Sent delegate confirmations, staff test messages, and anti-pumping blocks appear here automatically."
            />
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 3B: REAL-TIME OPS ALERTING (SLACK, MICROSOFT TEAMS & WHATSAPP BUSINESS) */}
      {activeTab === 'alerts' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-alerts`} className="space-y-6">
          {!canViewSettings ? (
            <AdminSectionCard
              title="Settings Access Required"
              description="Viewing or managing Real-Time Ops Alerting webhooks requires settings.view or settings.manage permission."
              icon={<Bell className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <p className="text-sm text-slate-700">
                Contact a Super Administrator if your role requires access to real-time operational
                alerting settings.
              </p>
            </AdminSectionCard>
          ) : (
            <AdminSectionCard
              title="Real-Time Ops Alerting (Slack, Microsoft Teams & WhatsApp Business)"
              description="Route high-priority finance, security, health, and off-site backup notifications to operations channels in real time. Secrets are encrypted server-side and never exposed back to the browser."
              icon={<Bell className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {!canManageSettings && (
                    <AdminStatusPill label="Read-Only (settings.view)" tone="slate" />
                  )}
                  <AdminStatusPill
                    label={alertConfig.enabled ? 'Alerts Active' : 'Alerts Disabled'}
                    tone={alertConfig.enabled ? 'emerald' : 'slate'}
                    dot
                  />
                </div>
              }
              footer={
                <>
                  <span className="text-xs text-slate-600">
                    {canManageSettings
                      ? 'Leave any secret input blank to preserve the saved credential on the server.'
                      : 'Read-only mode: settings.manage permission is required to save or send test alerts.'}
                  </span>
                  {canManageSettings && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Test alert target channel"
                        disabled={savingAlerts || testingAlerts}
                        value={testAlertChannel}
                        onChange={(e) =>
                          setTestAlertChannel(
                            e.target.value as 'all' | 'slack' | 'teams' | 'whatsapp'
                          )
                        }
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <option value="all">All Configured Channels</option>
                        <option value="slack">Slack Only</option>
                        <option value="teams">Microsoft Teams Only</option>
                        <option value="whatsapp">WhatsApp Business Only</option>
                      </select>

                      <button
                        type="button"
                        disabled={savingAlerts || testingAlerts}
                        onClick={() => void handleSendTestAlert(testAlertChannel)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {testingAlerts ? (
                          <Loader2
                            className="w-3.5 h-3.5 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Send className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        {testingAlerts ? 'Sending Test Alert…' : 'Send Test Alert'}
                      </button>

                      <button
                        type="button"
                        disabled={savingAlerts || testingAlerts}
                        onClick={() => void handleSaveAlertConfig()}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {savingAlerts ? (
                          <Loader2
                            className="w-3.5 h-3.5 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        {savingAlerts ? 'Saving Alert Config…' : 'Save Alert Config'}
                      </button>
                    </div>
                  )}
                </>
              }
            >
              <div className="space-y-6">
                {/* Master Enable Real-Time Ops Alerts Switch */}
                <div
                  className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 rounded-xl border ${
                    alertConfig.enabled
                      ? 'border-emerald-300 bg-emerald-50/60'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900">
                      Master Real-Time Ops Alert Switch
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Controls live alert fan-out across all enabled channels below. Disabling this
                      switch pauses automated alerts without clearing saved webhook credentials.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2.5 min-h-[44px] px-3.5 py-2 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManageSettings}
                      checked={alertConfig.enabled}
                      onChange={(e) =>
                        setAlertConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Enable Real-Time Ops Alerts
                  </label>
                </div>

                {/* Channel Configuration Cards */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* 1. Slack Incoming Webhook */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Slack Incoming Webhook</h3>
                        <p className="text-xs text-slate-600">
                          Delivers structured Slack Block Kit cards with direct admin links.
                        </p>
                      </div>
                      <AdminStatusPill
                        label={alertSecretsSaved.slack_webhook_url ? 'Saved' : 'Not set'}
                        tone={alertSecretsSaved.slack_webhook_url ? 'emerald' : 'slate'}
                        dot
                      />
                    </div>

                    <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageSettings}
                        checked={alertConfig.slack_enabled}
                        onChange={(e) =>
                          setAlertConfig((prev) => ({
                            ...prev,
                            slack_enabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-[#0C6460]"
                      />
                      Enable Slack Alert Channel
                    </label>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${fid}-alert-slack`}
                          className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                        >
                          <KeyRound
                            className="w-3.5 h-3.5 text-slate-600 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Slack Webhook URL</span>
                        </label>
                        {alertSecretsSaved.previews.slack_webhook_url && (
                          <span
                            className="font-mono text-[11px] text-slate-500"
                            translate="no"
                          >
                            {alertSecretsSaved.previews.slack_webhook_url}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id={`${fid}-alert-slack`}
                          type={showSlackWebhook ? 'text' : 'password'}
                          disabled={!canManageSettings}
                          autoComplete="new-password"
                          value={slackWebhookDraft}
                          onChange={(e) => setSlackWebhookDraft(e.target.value)}
                          placeholder={
                            alertSecretsSaved.slack_webhook_url
                              ? 'Leave blank to preserve saved webhook URL…'
                              : 'https://hooks.slack.com/services/…'
                          }
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                        <button
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => setShowSlackWebhook((v) => !v)}
                          aria-label={
                            showSlackWebhook
                              ? 'Hide Slack webhook URL'
                              : 'Show Slack webhook URL'
                          }
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          {showSlackWebhook ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 2. Microsoft Teams Incoming Webhook */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Microsoft Teams Incoming Webhook
                        </h3>
                        <p className="text-xs text-slate-600">
                          Posts Adaptive Card notifications into your operations Teams channel.
                        </p>
                      </div>
                      <AdminStatusPill
                        label={alertSecretsSaved.teams_webhook_url ? 'Saved' : 'Not set'}
                        tone={alertSecretsSaved.teams_webhook_url ? 'emerald' : 'slate'}
                        dot
                      />
                    </div>

                    <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageSettings}
                        checked={alertConfig.teams_enabled}
                        onChange={(e) =>
                          setAlertConfig((prev) => ({
                            ...prev,
                            teams_enabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-[#0C6460]"
                      />
                      Enable Microsoft Teams Alert Channel
                    </label>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${fid}-alert-teams`}
                          className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                        >
                          <KeyRound
                            className="w-3.5 h-3.5 text-slate-600 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Microsoft Teams Webhook URL</span>
                        </label>
                        {alertSecretsSaved.previews.teams_webhook_url && (
                          <span
                            className="font-mono text-[11px] text-slate-500"
                            translate="no"
                          >
                            {alertSecretsSaved.previews.teams_webhook_url}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id={`${fid}-alert-teams`}
                          type={showTeamsWebhook ? 'text' : 'password'}
                          disabled={!canManageSettings}
                          autoComplete="new-password"
                          value={teamsWebhookDraft}
                          onChange={(e) => setTeamsWebhookDraft(e.target.value)}
                          placeholder={
                            alertSecretsSaved.teams_webhook_url
                              ? 'Leave blank to preserve saved webhook URL…'
                              : 'https://…webhook.office.com/webhookb2/…'
                          }
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                        <button
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => setShowTeamsWebhook((v) => !v)}
                          aria-label={
                            showTeamsWebhook
                              ? 'Hide Microsoft Teams webhook URL'
                              : 'Show Microsoft Teams webhook URL'
                          }
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          {showTeamsWebhook ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. WhatsApp Business Cloud API */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        WhatsApp Business Cloud API
                      </h3>
                      <p className="text-xs text-slate-600">
                        Sends urgent operational alerts via Meta Graph API v21.0 directly to the
                        on-call WhatsApp number.
                      </p>
                    </div>
                    <AdminStatusPill
                      label={
                        alertSecretsSaved.whatsapp_phone_number_id &&
                        alertSecretsSaved.whatsapp_access_token &&
                        alertSecretsSaved.whatsapp_recipient_phone
                          ? 'Saved'
                          : alertSecretsSaved.whatsapp_access_token ||
                              alertSecretsSaved.whatsapp_phone_number_id
                            ? 'Partially Saved'
                            : 'Not set'
                      }
                      tone={
                        alertSecretsSaved.whatsapp_phone_number_id &&
                        alertSecretsSaved.whatsapp_access_token &&
                        alertSecretsSaved.whatsapp_recipient_phone
                          ? 'emerald'
                          : alertSecretsSaved.whatsapp_access_token ||
                              alertSecretsSaved.whatsapp_phone_number_id
                            ? 'amber'
                            : 'slate'
                      }
                      dot
                    />
                  </div>

                  <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManageSettings}
                      checked={alertConfig.whatsapp_enabled}
                      onChange={(e) =>
                        setAlertConfig((prev) => ({
                          ...prev,
                          whatsapp_enabled: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#0C6460]"
                    />
                    Enable WhatsApp Business Alert Channel
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${fid}-alert-wa-pid`}
                          className="text-xs font-semibold text-slate-700"
                        >
                          Phone Number ID
                        </label>
                        <div className="flex items-center gap-1.5">
                          {alertSecretsSaved.previews.whatsapp_phone_number_id && (
                            <span
                              className="font-mono text-[11px] text-slate-500"
                              translate="no"
                            >
                              {alertSecretsSaved.previews.whatsapp_phone_number_id}
                            </span>
                          )}
                          <AdminStatusPill
                            label={alertSecretsSaved.whatsapp_phone_number_id ? 'Saved' : 'Not set'}
                            tone={alertSecretsSaved.whatsapp_phone_number_id ? 'emerald' : 'slate'}
                          />
                        </div>
                      </div>
                      <input
                        id={`${fid}-alert-wa-pid`}
                        type="text"
                        disabled={!canManageSettings}
                        spellCheck={false}
                        value={waPhoneIdDraft}
                        onChange={(e) => setWaPhoneIdDraft(e.target.value)}
                        placeholder={
                          alertSecretsSaved.whatsapp_phone_number_id
                            ? 'Leave blank to keep saved ID…'
                            : 'e.g. 123456789012345'
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${fid}-alert-wa-token`}
                          className="text-xs font-semibold text-slate-700"
                        >
                          Cloud API Access Token
                        </label>
                        <AdminStatusPill
                          label={alertSecretsSaved.whatsapp_access_token ? 'Saved' : 'Not set'}
                          tone={alertSecretsSaved.whatsapp_access_token ? 'emerald' : 'slate'}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id={`${fid}-alert-wa-token`}
                          type={showWaToken ? 'text' : 'password'}
                          disabled={!canManageSettings}
                          autoComplete="new-password"
                          value={waAccessTokenDraft}
                          onChange={(e) => setWaAccessTokenDraft(e.target.value)}
                          placeholder={
                            alertSecretsSaved.whatsapp_access_token
                              ? 'Leave blank to keep saved token…'
                              : 'EAAG…'
                          }
                          className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        />
                        <button
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => setShowWaToken((v) => !v)}
                          aria-label={
                            showWaToken
                              ? 'Hide WhatsApp access token'
                              : 'Show WhatsApp access token'
                          }
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          {showWaToken ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`${fid}-alert-wa-phone`}
                          className="text-xs font-semibold text-slate-700"
                        >
                          Recipient Phone Number
                        </label>
                        <div className="flex items-center gap-1.5">
                          {alertSecretsSaved.previews.whatsapp_recipient_phone && (
                            <span
                              className="font-mono text-[11px] text-slate-500"
                              translate="no"
                            >
                              {alertSecretsSaved.previews.whatsapp_recipient_phone}
                            </span>
                          )}
                          <AdminStatusPill
                            label={alertSecretsSaved.whatsapp_recipient_phone ? 'Saved' : 'Not set'}
                            tone={alertSecretsSaved.whatsapp_recipient_phone ? 'emerald' : 'slate'}
                          />
                        </div>
                      </div>
                      <input
                        id={`${fid}-alert-wa-phone`}
                        type="tel"
                        disabled={!canManageSettings}
                        spellCheck={false}
                        value={waRecipientDraft}
                        onChange={(e) => setWaRecipientDraft(e.target.value)}
                        placeholder={
                          alertSecretsSaved.whatsapp_recipient_phone
                            ? 'Leave blank to keep saved number…'
                            : '+233240000000'
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>
                  </div>
                </div>

                {/* Alert Event Triggers */}
                <fieldset className="space-y-3">
                  <legend className="text-sm font-bold text-slate-900">
                    Alert Event Triggers
                  </legend>
                  <p className="text-xs text-slate-600">
                    Choose which operational events dispatch real-time notifications to the enabled
                    channels above.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {OPS_ALERT_EVENT_META.map((ev) => (
                      <label
                        key={ev.key}
                        className="flex items-start gap-3 min-h-[44px] p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!canManageSettings}
                          checked={Boolean(alertConfig.events[ev.key])}
                          onChange={(e) =>
                            setAlertConfig((prev) => ({
                              ...prev,
                              events: {
                                ...prev.events,
                                [ev.key]: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">{ev.label}</p>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                            {ev.description}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {/* Per-Channel Test Alert Delivery Results */}
                {alertTestResult && (
                  <div
                    role="status"
                    className={`rounded-xl border p-4 space-y-3 ${
                      alertTestResult.dispatched
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-amber-200 bg-amber-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        {alertTestResult.dispatched ? (
                          <CheckCircle2
                            className="w-4 h-4 text-emerald-700"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="w-4 h-4 text-amber-700"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                        Test Alert Delivery Results
                      </span>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        {formatDate(alertTestResult.testedAt, true)}
                      </span>
                    </div>

                    {alertTestResult.skippedReason && (
                      <p className="text-xs font-medium text-amber-950">
                        {alertTestResult.skippedReason}
                      </p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {(
                        [
                          { key: 'slack', label: 'Slack Webhook' },
                          { key: 'teams', label: 'Microsoft Teams' },
                          { key: 'whatsapp', label: 'WhatsApp Business' },
                        ] as const
                      ).map((item) => {
                        const ch = alertTestResult.channels[item.key];
                        const tone: AdminTone = ch.ok
                          ? 'emerald'
                          : ch.attempted
                            ? 'rose'
                            : 'slate';
                        const statusLabel = ch.ok
                          ? 'Delivered'
                          : ch.attempted
                            ? 'Failed'
                            : 'Skipped';
                        return (
                          <div
                            key={item.key}
                            className="rounded-lg bg-white border border-slate-200 p-3 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">{item.label}</span>
                              <AdminStatusPill label={statusLabel} tone={tone} dot />
                            </div>
                            <p className="text-slate-700 leading-snug">{ch.message}</p>
                            {typeof ch.status === 'number' && (
                              <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                                HTTP {ch.status}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </AdminSectionCard>
          )}
        </div>
      )}

      {/* TAB 4: MAINTENANCE & DOWNTIME CONTROLS */}
      {activeTab === 'maintenance' && (
        <div
          role="tabpanel"
          aria-labelledby={`${fid}-tab-maintenance`}
          className="space-y-6"
        >
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <AdminSectionCard
            className="xl:col-span-7"
            title="Maintenance Mode & Scheduled Downtime"
            description="Control the public site maintenance screen and top downtime notice banner in real time."
            icon={<Wrench className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            footer={
              <>
                <span className="text-xs text-slate-600">
                  Admin console routes under <code className="font-mono">/admin</code> remain accessible during maintenance.
                </span>
                {canManageSettings && (
                  <button
                    type="button"
                    disabled={savingMaint}
                    onClick={() => {
                      if (maintMode && !settingsRow?.maintenance_mode) {
                        setConfirmMaintOpen(true);
                      } else {
                        void commitMaintenanceSettings();
                      }
                    }}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    {savingMaint ? 'Applying Live…' : 'Save & Broadcast State'}
                  </button>
                )}
              </>
            }
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-amber-200 bg-amber-50/70">
                <div>
                  <h3 className="text-sm font-bold text-amber-950">Public Site Maintenance Gate</h3>
                  <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                    When enabled, public visitors immediately see the maintenance screen via Supabase Realtime.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm font-bold text-amber-950 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={maintMode}
                    onChange={(e) => setMaintMode(e.target.checked)}
                    className="w-5 h-5 accent-amber-700"
                  />
                  {maintMode ? 'ENABLED' : 'OFF'}
                </label>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor={`${fid}-mt`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Maintenance Screen Heading
                  </label>
                  <input
                    id={`${fid}-mt`}
                    type="text"
                    value={maintTitle}
                    onChange={(e) => setMaintTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${fid}-mm`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Maintenance Notice Message
                  </label>
                  <textarea
                    id={`${fid}-mm`}
                    rows={3}
                    value={maintMessage}
                    onChange={(e) => setMaintMessage(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor={`${fid}-ms`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Scheduled Start Window
                    </label>
                    <input
                      id={`${fid}-ms`}
                      type="datetime-local"
                      value={maintStart}
                      onChange={(e) => setMaintStart(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`${fid}-me`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Estimated Completion
                    </label>
                    <input
                      id={`${fid}-me`}
                      type="datetime-local"
                      value={maintEnd}
                      onChange={(e) => setMaintEnd(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5 space-y-3">
                <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={bannerActive}
                    onChange={(e) => setBannerActive(e.target.checked)}
                    className="w-4 h-4 accent-[#0C6460]"
                  />
                  Display Top Scheduled Downtime / Notice Banner
                </label>
                <div>
                  <label
                    htmlFor={`${fid}-bt`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Banner Notice Text
                  </label>
                  <input
                    id={`${fid}-bt`}
                    type="text"
                    value={bannerText}
                    onChange={(e) => setBannerText(e.target.value)}
                    placeholder="Scheduled maintenance window Sunday 02:00–03:00 GMT…"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </AdminSectionCard>

          {/* Live Public Previews */}
          <div className="xl:col-span-5 space-y-4">
            <AdminSectionCard title="Live Top Downtime Banner Preview" padding="sm">
              {bannerActive ? (
                <div className="px-4 py-3 rounded-lg bg-[#92400E] text-amber-50 text-xs font-medium flex items-center gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 text-amber-200"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{bannerText || 'Scheduled platform notice text…'}</span>
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Top downtime banner is currently hidden on public pages.
                </p>
              )}
            </AdminSectionCard>

            <AdminSectionCard title="Live Public Maintenance Screen Preview" padding="sm">
              <div className="rounded-xl bg-[#024526] text-white p-6 text-center space-y-2.5">
                <Wrench
                  className="w-8 h-8 mx-auto text-emerald-200"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h3 className="text-lg font-bold text-white">
                  {maintTitle || 'Scheduled Platform Maintenance'}
                </h3>
                <p className="text-xs text-emerald-100 leading-relaxed">
                  {maintMessage || 'TSL Sustainability is updating its systems.'}
                </p>
                {(maintStart || maintEnd) && (
                  <p className="text-[11px] font-mono text-emerald-200 pt-1 tabular-nums">
                    Window:{' '}
                    {maintStart ? formatDate(fromLocalDateTimeInput(maintStart), true) : 'Now'} →{' '}
                    {maintEnd ? formatDate(fromLocalDateTimeInput(maintEnd), true) : 'TBD'}
                  </p>
                )}
              </div>
            </AdminSectionCard>
          </div>
          </div>

          {/* Scheduled Automation & Cron Runner (Super Admin Only) */}
          {isSuperAdmin && (
            <AdminSectionCard
              title="Scheduled Automation & Cron Runner"
              description="Manually invoke the idempotent daily operations runner (/api/cron-jobs) to dispatch upcoming event reminders, transition overdue invoices, and resume scheduled marketing campaigns."
              icon={<Clock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              actions={
                <button
                  type="button"
                  disabled={runningCron}
                  onClick={() => setCronConfirmOpen(true)}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  {runningCron ? (
                    <Loader2
                      className="w-4 h-4 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <Play className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {runningCron ? 'Running Automation…' : 'Run Scheduled Automation Now'}
                </button>
              }
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                    <p className="font-semibold text-slate-900">1. Event Reminders (7-Day &amp; 24-Hour)</p>
                    <p className="text-slate-600 leading-relaxed">
                      Dispatches email and SMS reminders to confirmed attendees for open or published events while respecting opt-outs and the outbound email guard.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                    <p className="font-semibold text-slate-900">2. Overdue Invoice Transitions</p>
                    <p className="text-slate-600 leading-relaxed">
                      Moves past-due issued or partially paid invoices to overdue status and queues one finance reminder per invoice.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                    <p className="font-semibold text-slate-900">3. Scheduled Campaign Resume</p>
                    <p className="text-slate-600 leading-relaxed">
                      Processes due scheduled campaigns and resumes interrupted deliveries cleanly from each campaign&apos;s stored cursor.
                    </p>
                  </div>
                </div>

                {cronError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2"
                  >
                    <AlertTriangle
                      className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">Automation Run Failed</p>
                      <p className="mt-0.5">{cronError}</p>
                    </div>
                  </div>
                )}

                {cronResult && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-950">
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-700"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Last Manual Execution Summary
                      </span>
                      <span className="text-xs font-mono text-emerald-900 tabular-nums">
                        Executed {formatDate(cronResult.executedAt, true)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                      <div className="rounded-lg bg-white border border-emerald-200/80 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Event Reminders Dispatched
                        </p>
                        <p className="text-2xl font-bold text-[#024526] mt-1">
                          {cronResult.eventRemindersDispatched !== null
                            ? formatNumber(cronResult.eventRemindersDispatched)
                            : '0'}
                        </p>
                        {cronResult.eventRemindersDetail && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {cronResult.eventRemindersDetail}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg bg-white border border-emerald-200/80 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Overdue Invoices Transitioned
                        </p>
                        <p className="text-2xl font-bold text-[#024526] mt-1">
                          {cronResult.overdueInvoicesTransitioned !== null
                            ? formatNumber(cronResult.overdueInvoicesTransitioned)
                            : '0'}
                        </p>
                        {cronResult.overdueInvoicesDetail && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {cronResult.overdueInvoicesDetail}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg bg-white border border-emerald-200/80 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Scheduled Campaigns Processed
                        </p>
                        <p className="text-2xl font-bold text-[#024526] mt-1">
                          {cronResult.campaignsProcessed !== null
                            ? formatNumber(cronResult.campaignsProcessed)
                            : '0'}
                        </p>
                        {cronResult.campaignsDetail && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {cronResult.campaignsDetail}
                          </p>
                        )}
                      </div>
                    </div>

                    {cronResult.errors.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                        <p className="font-semibold">Execution Warnings ({cronResult.errors.length}):</p>
                        <ul className="list-disc list-inside space-y-0.5">
                          {cronResult.errors.map((errItem, idx) => (
                            <li key={idx}>{errItem}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <details className="text-xs">
                      <summary className="cursor-pointer font-semibold text-emerald-950">
                        View raw automation response
                      </summary>
                      <pre className="mt-2 p-3 rounded-lg bg-slate-950 text-emerald-100 font-mono text-[11px] overflow-x-auto">
                        {JSON.stringify(cronResult.raw, null, 2)}
                      </pre>
                    </details>
                  </div>
                )}
              </div>
            </AdminSectionCard>
          )}
        </div>
      )}

      {/* TAB 5: AUDIT LOGS & SECURITY GOVERNANCE */}
      {activeTab === 'audit' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-audit`} className="space-y-6">
          {/* Quick Links to Dedicated Governance Modules */}
          <AdminSectionCard
            title="Identity, Access & Compliance Governance"
            description="Staff account lifecycle, role-based permissions, and statutory compliance records are managed in dedicated modules."
            icon={<Users className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Link
                to="/admin/users"
                className="group p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460] hover:bg-[#EFFDFC]/50 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">Users &amp; RBAC Matrix</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Invite staff, assign roles, enforce password resets, and review the 8-role permission matrix.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C6460]">
                  Open Users &amp; RBAC
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </span>
              </Link>

              <Link
                to="/admin/compliance"
                className="group p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460] hover:bg-[#EFFDFC]/50 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Compliance &amp; Accessibility
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Triage WCAG 2.2 AA feedback reports and export Act 843 cookie consent audit records.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C6460]">
                  Open Compliance
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </span>
              </Link>

              <Link
                to="/admin/account"
                className="group p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-[#0C6460] hover:bg-[#EFFDFC]/50 transition-colors flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">My Account &amp; Security</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Update your profile, change your password, or sign out of active browser sessions.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C6460]">
                  Open Account Security
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </span>
              </Link>
            </div>
          </AdminSectionCard>

          {!canViewAudit ? (
            <AdminSectionCard
              title="Audit Log Access Restricted"
              description="Reading administrative security and operational audit logs requires the audit.view permission."
              icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <p className="text-sm text-slate-700">
                Contact a Super Administrator if your role requires access to the system audit trail.
              </p>
            </AdminSectionCard>
          ) : (
            <>
              {/* Cryptographic SHA-256 Audit Chain Integrity Card */}
              <AdminSectionCard
                title="Tamper-Evident SHA-256 Audit Chain Integrity"
                description="Administrative audit rows are append-only and cryptographically linked via SHA-256 hash chaining (prev_hash → entry_hash) so retroactive edits or deletions are detectable."
                icon={<Fingerprint className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                actions={
                  <button
                    type="button"
                    disabled={checkingAuditChain}
                    onClick={() => void handleVerifyAuditChain()}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    {checkingAuditChain ? (
                      <Loader2
                        className="w-4 h-4 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <FileCheck2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {checkingAuditChain
                      ? 'Checking SHA-256 Chain…'
                      : 'Check Audit Chain Integrity'}
                  </button>
                }
              >
                {auditChainResult ? (
                  auditChainResult.intact ? (
                    <div
                      role="status"
                      className="p-4 rounded-xl border border-emerald-300 bg-emerald-50/80 text-emerald-950 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold flex items-center gap-2">
                          <ShieldCheck
                            className="w-5 h-5 text-emerald-700 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>
                            Chain Intact — {formatNumber(auditChainResult.total_checked)} /{' '}
                            {formatNumber(auditChainResult.total_checked)} records confirmed via
                            SHA-256
                          </span>
                        </p>
                        <AdminStatusPill label="SHA-256 Confirmed" tone="emerald" dot />
                      </div>
                      <p className="text-xs text-emerald-900 tabular-nums">
                        Sequence range:{' '}
                        <code className="font-mono font-semibold" translate="no">
                          seq {auditChainResult.first_seq ?? '—'}..{auditChainResult.last_seq ?? '—'}
                        </code>{' '}
                        · Checked at {formatDate(auditChainResult.checked_at, true)}
                      </p>
                    </div>
                  ) : (
                    <div
                      role="alert"
                      className="p-4 rounded-xl border-2 border-red-400 bg-red-50 text-red-950 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold flex items-center gap-2">
                          <ShieldAlert
                            className="w-5 h-5 text-red-700 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Audit Chain Tamper Alert Detected</span>
                        </p>
                        <AdminStatusPill label="Integrity Break" tone="rose" dot />
                      </div>
                      <p className="text-xs text-red-900 leading-relaxed">
                        {auditChainResult.reason ||
                          'Hash link mismatch detected across the append-only audit log sequence.'}
                      </p>
                      <p className="text-xs font-mono text-red-900 tabular-nums" translate="no">
                        Broken seq: {auditChainResult.broken_seq ?? '—'} · Record ID:{' '}
                        {auditChainResult.broken_id ?? '—'} · Checked{' '}
                        {formatNumber(auditChainResult.total_checked)} record(s) at{' '}
                        {formatDate(auditChainResult.checked_at, true)}
                      </p>
                    </div>
                  )
                ) : (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-3">
                    Run an on-demand SHA-256 chain check to recompute and validate every cryptographic link from the earliest sequence record to the latest entry.
                  </p>
                )}
              </AdminSectionCard>

              {/* Forensic Security Center Sub-View Switcher */}
              <div
                role="tablist"
                aria-label="Forensic audit log ledgers"
                className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl bg-slate-100 border border-slate-200"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={auditSubView === 'chain'}
                  onClick={() => setAuditSubView('chain')}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    auditSubView === 'chain'
                      ? 'bg-white text-[#0C6460] shadow-sm border border-slate-200'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/60'
                  }`}
                >
                  <Shield className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>System Audit Chain ({formatNumber(audits.length)})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={auditSubView === 'fraud_webhooks'}
                  onClick={() => setAuditSubView('fraud_webhooks')}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    auditSubView === 'fraud_webhooks'
                      ? 'bg-white text-[#0C6460] shadow-sm border border-slate-200'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/60'
                  }`}
                >
                  <Webhook className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    Payment Fraud &amp; Webhook Ledger (
                    {formatNumber(fraudEvents.length + webhookEvents.length)})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={auditSubView === 'sms_ledger'}
                  onClick={() => setAuditSubView('sms_ledger')}
                  className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    auditSubView === 'sms_ledger'
                      ? 'bg-white text-[#0C6460] shadow-sm border border-slate-200'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/60'
                  }`}
                >
                  <MessageSquare
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>SMS Dispatch Ledger ({formatNumber(smsLogs.length)})</span>
                </button>
              </div>

              {/* SUB-VIEW 1: SYSTEM AUDIT CHAIN */}
              {auditSubView === 'chain' && (
                <AdminSectionCard
                  title={`System Audit Chain (${formatNumber(audits.length)})`}
                  description="Append-only forensic ledger tracking authentication, payment security, SMS guardrails, RBAC governance, provider diagnostics, and CMS changes."
                  icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  <AdminDataTable
                    caption="Administrative Audit Chain Logs"
                    data={audits}
                    columns={auditColumns}
                    getRowId={(l) => l.id}
                    loading={loading}
                    enableSelection={false}
                    searchPlaceholder="Search action, entity, actor email, IP hash, summary…"
                    searchAccessor={(l) =>
                      `${l.seq_id ?? ''} ${l.category ?? ''} ${l.severity ?? ''} ${l.action} ${l.entity_type} ${l.actor_email ?? ''} ${l.ip_hash ?? ''} ${l.summary ?? ''}`
                    }
                    filters={[
                      {
                        key: 'category',
                        label: 'Category',
                        options: [
                          { value: 'auth', label: 'Authentication' },
                          { value: 'payment', label: 'Payment' },
                          { value: 'sms', label: 'SMS' },
                          { value: 'email', label: 'Email' },
                          { value: 'fraud', label: 'Fraud Guard' },
                          { value: 'security', label: 'Security' },
                          { value: 'config', label: 'Configuration' },
                          { value: 'admin', label: 'Admin' },
                          { value: 'cms', label: 'CMS & Catalog' },
                          { value: 'events', label: 'Events & Certs' },
                          { value: 'compliance', label: 'Compliance' },
                          { value: 'system', label: 'System' },
                        ],
                        predicate: (l, v) => getAuditRowCategoryMeta(l).key === v,
                      },
                      {
                        key: 'severity',
                        label: 'Severity',
                        options: [
                          { value: 'info', label: 'Info' },
                          { value: 'warning', label: 'Warning' },
                          { value: 'high', label: 'High' },
                          { value: 'critical', label: 'Critical' },
                        ],
                        predicate: (l, v) => (l.severity ?? 'info') === v,
                      },
                      {
                        key: 'entity',
                        label: 'Entity',
                        options: Array.from(new Set(audits.map((a) => a.entity_type))).map((e) => ({
                          value: e,
                          label: e,
                        })),
                        predicate: (l, v) => l.entity_type === v,
                      },
                    ]}
                    dateAccessor={(l) => l.created_at}
                    dateFilterLabel="Date"
                    defaultSortKey="created_at"
                    defaultSortDir="desc"
                    csvFilename="tsl-audit-chain-logs.csv"
                  />
                </AdminSectionCard>
              )}

              {/* SUB-VIEW 2: PAYMENT FRAUD & WEBHOOK LEDGER */}
              {auditSubView === 'fraud_webhooks' && (
                <div className="space-y-6">
                  <AdminSectionCard
                    title={`Payment Fraud & Velocity Events (${formatNumber(fraudEvents.length)})`}
                    description="Immutable forensic trail of blocked checkouts, replay attempts, amount/mode mismatches, disposable-domain blocks, and high-value flags."
                    icon={<ShieldAlert className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    <AdminDataTable
                      caption="Payment Fraud and Velocity Security Events"
                      data={fraudEvents}
                      columns={fraudEventColumns}
                      getRowId={(e) => e.id}
                      loading={loading}
                      enableSelection={false}
                      searchPlaceholder="Search event type, provider, reference, IP hash…"
                      searchAccessor={(e) =>
                        `${e.event_type} ${e.severity} ${e.provider_key ?? ''} ${e.reference ?? ''} ${e.ip_hash ?? ''}`
                      }
                      filters={[
                        {
                          key: 'severity',
                          label: 'Severity',
                          options: [
                            { value: 'info', label: 'Info' },
                            { value: 'warning', label: 'Warning' },
                            { value: 'high', label: 'High' },
                            { value: 'critical', label: 'Critical' },
                          ],
                          predicate: (e, v) => e.severity === v,
                        },
                        {
                          key: 'provider',
                          label: 'Provider',
                          options: Array.from(
                            new Set(
                              fraudEvents
                                .map((e) => e.provider_key)
                                .filter((p): p is string => Boolean(p))
                            )
                          ).map((p) => ({ value: p, label: p })),
                          predicate: (e, v) => e.provider_key === v,
                        },
                      ]}
                      dateAccessor={(e) => e.created_at}
                      dateFilterLabel="Recorded"
                      defaultSortKey="created_at"
                      defaultSortDir="desc"
                      csvFilename="tsl-payment-fraud-events.csv"
                      emptyTitle="No payment fraud events recorded"
                      emptyDescription="Velocity limit triggers, replay rejections, amount mismatches, and high-value alerts appear here automatically."
                    />
                  </AdminSectionCard>

                  <AdminSectionCard
                    title={`Payment Gateway Webhook Audit (${formatNumber(webhookEvents.length)})`}
                    description="Complete webhook delivery ledger capturing signature validation outcomes, processing status, references, and raw payloads."
                    icon={<Webhook className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    <AdminDataTable
                      caption="Payment Gateway Webhook Events"
                      data={webhookEvents}
                      columns={webhookEventColumns}
                      getRowId={(w) => w.id}
                      loading={loading}
                      enableSelection={false}
                      searchPlaceholder="Search provider, event type, reference, error message…"
                      searchAccessor={(w) =>
                        `${w.provider} ${w.event_type} ${w.reference ?? ''} ${w.status} ${w.error_message ?? ''}`
                      }
                      filters={[
                        {
                          key: 'signature_valid',
                          label: 'Signature',
                          options: [
                            { value: 'valid', label: 'Valid Signature' },
                            { value: 'invalid', label: 'Invalid Signature' },
                          ],
                          predicate: (w, v) => (v === 'valid' ? w.signature_valid : !w.signature_valid),
                        },
                        {
                          key: 'status',
                          label: 'Status',
                          options: [
                            { value: 'processed', label: 'Processed' },
                            { value: 'received', label: 'Received' },
                            { value: 'ignored', label: 'Ignored' },
                            { value: 'failed', label: 'Failed' },
                          ],
                          predicate: (w, v) => w.status === v,
                        },
                        {
                          key: 'provider',
                          label: 'Provider',
                          options: Array.from(new Set(webhookEvents.map((w) => w.provider))).map(
                            (p) => ({ value: p, label: p })
                          ),
                          predicate: (w, v) => w.provider === v,
                        },
                      ]}
                      dateAccessor={(w) => w.created_at}
                      dateFilterLabel="Received"
                      defaultSortKey="created_at"
                      defaultSortDir="desc"
                      csvFilename="tsl-payment-webhook-events.csv"
                      emptyTitle="No gateway webhooks received yet"
                      emptyDescription="Inbound Paystack, Stripe, Flutterwave, and Hubtel webhook deliveries appear here with signature validation proof."
                    />
                  </AdminSectionCard>
                </div>
              )}

              {/* SUB-VIEW 3: SMS DISPATCH LEDGER */}
              {auditSubView === 'sms_ledger' && (
                <AdminSectionCard
                  title={`Forensic SMS Dispatch Ledger (${formatNumber(smsLogs.length)})`}
                  description="Immutable privacy-masked log of every SMS send, anti-pumping block, segment count, and carrier response."
                  icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  <AdminDataTable
                    caption="Forensic SMS Dispatch Ledger"
                    data={smsLogs}
                    columns={smsLogColumns}
                    getRowId={(s) => s.id}
                    loading={loading}
                    enableSelection={false}
                    searchPlaceholder="Search provider, masked phone, prefix, context, block code…"
                    searchAccessor={(s) =>
                      `${s.provider_key} ${s.recipient_phone_masked} ${s.country_prefix ?? ''} ${s.context} ${s.status} ${s.block_code ?? ''} ${s.error_message ?? ''}`
                    }
                    filters={[
                      {
                        key: 'status',
                        label: 'Status',
                        options: [
                          { value: 'sent', label: 'Sent' },
                          { value: 'blocked', label: 'Blocked' },
                          { value: 'failed', label: 'Failed' },
                          { value: 'test', label: 'Test' },
                        ],
                        predicate: (s, v) => s.status === v,
                      },
                      {
                        key: 'provider',
                        label: 'Provider',
                        options: Array.from(new Set(smsLogs.map((r) => r.provider_key))).map((p) => ({
                          value: p,
                          label: p,
                        })),
                        predicate: (s, v) => s.provider_key === v,
                      },
                    ]}
                    dateAccessor={(s) => s.created_at}
                    dateFilterLabel="Dispatched"
                    defaultSortKey="created_at"
                    defaultSortDir="desc"
                    csvFilename="tsl-sms-dispatch-forensic-logs.csv"
                    emptyTitle="No SMS dispatches logged yet"
                    emptyDescription="All sent, test, failed, and anti-pumping blocked SMS records appear here."
                  />
                </AdminSectionCard>
              )}
            </>
          )}
        </div>
      )}

      {/* AUDIT METADATA & CRYPTOGRAPHIC CHAIN DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(selectedAudit)}
        onClose={() => setSelectedAudit(null)}
        title={`Audit Event: ${selectedAudit?.action ?? ''}`}
        description={
          selectedAudit
            ? `${selectedAudit.seq_id ? `Seq #${selectedAudit.seq_id} · ` : ''}${formatDate(selectedAudit.created_at, true)}`
            : undefined
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedAudit(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedAudit && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Sequence &amp; Severity
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {selectedAudit.seq_id ? `#${selectedAudit.seq_id}` : 'Legacy'}
                  </span>
                  <AdminStatusPill
                    label={getAuditRowCategoryMeta(selectedAudit).label}
                    tone={getAuditRowCategoryMeta(selectedAudit).tone}
                  />
                  <AdminStatusPill
                    label={getAuditSeverityMeta(selectedAudit.severity).label}
                    tone={getAuditSeverityMeta(selectedAudit.severity).tone}
                    dot
                  />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Actor</p>
                <p className="font-semibold text-slate-900 mt-0.5 break-all">
                  {selectedAudit.actor_email || 'System'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Entity
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5 break-all">
                  {selectedAudit.entity_type}
                  {selectedAudit.entity_id ? ` / ${selectedAudit.entity_id}` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Client IP Hash (SHA-256)
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5" translate="no">
                  {selectedAudit.ip_hash || '—'}
                </p>
              </div>
              {selectedAudit.user_agent && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    User Agent
                  </p>
                  <p className="font-mono text-xs text-slate-700 break-all mt-0.5">
                    {selectedAudit.user_agent}
                  </p>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Summary
                </p>
                <p className="text-slate-800 mt-0.5">{selectedAudit.summary || '—'}</p>
              </div>
            </div>

            {(selectedAudit.prev_hash || selectedAudit.entry_hash) && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                  <Fingerprint className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  Cryptographic Chain Hashes (SHA-256)
                </p>
                <div className="space-y-1.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-600">prev_hash: </span>
                    <code className="font-mono text-slate-800 break-all" translate="no">
                      {selectedAudit.prev_hash || 'GENESIS'}
                    </code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">entry_hash: </span>
                    <code className="font-mono text-[#0C6460] break-all" translate="no">
                      {selectedAudit.entry_hash || '—'}
                    </code>
                  </div>
                </div>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Recorded Metadata (Including Before / After Diffs)
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(selectedAudit.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* PAYMENT FRAUD EVENT DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(selectedFraudEvent)}
        onClose={() => setSelectedFraudEvent(null)}
        title={`Payment Security Event: ${selectedFraudEvent ? formatEventSlug(selectedFraudEvent.event_type) : ''}`}
        description={selectedFraudEvent ? formatDate(selectedFraudEvent.created_at, true) : undefined}
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setSelectedFraudEvent(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedFraudEvent && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Severity &amp; Risk Score
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <AdminStatusPill
                    label={getAuditSeverityMeta(selectedFraudEvent.severity).label}
                    tone={getAuditSeverityMeta(selectedFraudEvent.severity).tone}
                    dot
                  />
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                    Score {selectedFraudEvent.risk_score}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Provider
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5 capitalize">
                  {selectedFraudEvent.provider_key || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Reference
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5" translate="no">
                  {selectedFraudEvent.reference || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Client IP Hash
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5" translate="no">
                  {selectedFraudEvent.ip_hash || '—'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Event Details
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(selectedFraudEvent.details ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* WEBHOOK EVENT DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(selectedWebhookEvent)}
        onClose={() => setSelectedWebhookEvent(null)}
        title={`Webhook Delivery: ${selectedWebhookEvent?.provider ?? ''} · ${selectedWebhookEvent?.event_type ?? ''}`}
        description={
          selectedWebhookEvent ? formatDate(selectedWebhookEvent.created_at, true) : undefined
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedWebhookEvent(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedWebhookEvent && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Signature &amp; Status
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <AdminStatusPill
                    label={selectedWebhookEvent.signature_valid ? 'Valid Signature' : 'Invalid Signature'}
                    tone={selectedWebhookEvent.signature_valid ? 'emerald' : 'rose'}
                    dot
                  />
                  <AdminStatusPill
                    label={getWebhookStatusMeta(selectedWebhookEvent.status).label}
                    tone={getWebhookStatusMeta(selectedWebhookEvent.status).tone}
                  />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Reference
                </p>
                <p className="font-mono text-xs text-slate-900 break-all mt-0.5" translate="no">
                  {selectedWebhookEvent.reference || '—'}
                </p>
              </div>
              {selectedWebhookEvent.error_message && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">
                    Error Message
                  </p>
                  <p className="text-xs text-red-900 mt-0.5">{selectedWebhookEvent.error_message}</p>
                </div>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Recorded Webhook Payload
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(selectedWebhookEvent.payload ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* SMS DISPATCH LOG DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(selectedSmsLog)}
        onClose={() => setSelectedSmsLog(null)}
        title={`SMS Dispatch Record: ${selectedSmsLog?.provider_key ?? ''}`}
        description={selectedSmsLog ? formatDate(selectedSmsLog.created_at, true) : undefined}
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setSelectedSmsLog(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedSmsLog && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Status &amp; Context
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <AdminStatusPill
                    label={getSmsStatusMeta(selectedSmsLog.status).label}
                    tone={getSmsStatusMeta(selectedSmsLog.status).tone}
                    dot
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    {formatEventSlug(selectedSmsLog.context)}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Masked Recipient
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5" translate="no">
                  {selectedSmsLog.recipient_phone_masked}
                  {selectedSmsLog.country_prefix ? ` (+${selectedSmsLog.country_prefix})` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Segments &amp; Encoding
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5 tabular-nums">
                  {selectedSmsLog.segments} segment(s) · {selectedSmsLog.encoding}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Provider Message ID
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5" translate="no">
                  {selectedSmsLog.provider_message_id || '—'}
                </p>
              </div>
              {(selectedSmsLog.block_code || selectedSmsLog.error_message) && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-red-700 uppercase tracking-wide">
                    Block / Error Reason
                  </p>
                  <p className="text-xs text-red-900 mt-0.5">
                    {selectedSmsLog.block_code ? `[${selectedSmsLog.block_code}] ` : ''}
                    {selectedSmsLog.error_message || ''}
                  </p>
                </div>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Metadata
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(selectedSmsLog.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* ANTI-ABUSE LOG DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(selectedAntiAbuseLog)}
        onClose={() => setSelectedAntiAbuseLog(null)}
        title={`Security Event: ${selectedAntiAbuseLog ? getAntiAbuseEventMeta(selectedAntiAbuseLog.event_type).label : ''}`}
        description={
          selectedAntiAbuseLog ? formatDate(selectedAntiAbuseLog.created_at, true) : undefined
        }
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setSelectedAntiAbuseLog(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {selectedAntiAbuseLog && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Event Key
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5">
                  {selectedAntiAbuseLog.event_type}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Form / Channel
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5">
                  {selectedAntiAbuseLog.form_type || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Recipient Domain
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5">
                  {selectedAntiAbuseLog.recipient_domain || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Provider Key
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5">
                  {selectedAntiAbuseLog.provider_key || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Client IP Hash (SHA-256)
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5">
                  {selectedAntiAbuseLog.ip_hash || '—'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Recorded Details
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(selectedAntiAbuseLog.details ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      <ConfirmDialog
        open={confirmPayKillSwitchTarget !== null}
        onClose={() => setConfirmPayKillSwitchTarget(null)}
        onConfirm={commitPayKillSwitchToggle}
        busy={savingPaySecurity}
        variant={confirmPayKillSwitchTarget === true ? 'danger' : 'warning'}
        title={
          confirmPayKillSwitchTarget === true
            ? 'Pause Online Payment Gateways'
            : 'Resume Online Payment Gateways'
        }
        message={
          confirmPayKillSwitchTarget === true
            ? 'Immediately pause online checkout sessions across Paystack, Stripe, Hubtel, and Flutterwave? Delegates can still complete registrations via Bank Transfer and Corporate Invoice.'
            : 'Re-enable online card and mobile-money checkout across all active payment gateways?'
        }
        confirmLabel={
          confirmPayKillSwitchTarget === true
            ? 'Pause Online Payments'
            : 'Resume Online Payments'
        }
      />

      <ConfirmDialog
        open={confirmSmsKillSwitchTarget !== null}
        onClose={() => setConfirmSmsKillSwitchTarget(null)}
        onConfirm={commitSmsKillSwitchToggle}
        busy={savingSmsSecurity}
        variant={confirmSmsKillSwitchTarget === false ? 'danger' : 'warning'}
        title={
          confirmSmsKillSwitchTarget === false
            ? 'Pause All Outbound SMS'
            : 'Resume Outbound SMS Dispatch'
        }
        message={
          confirmSmsKillSwitchTarget === false
            ? 'Immediately halt every automated and staff-initiated outbound SMS across Arkesel, Hubtel SMS, mNotify, and Twilio to protect credits from toll-pumping?'
            : 'Re-enable outbound SMS delivery under your configured country prefix allowlist, hourly recipient cap, and daily volume ceiling?'
        }
        confirmLabel={
          confirmSmsKillSwitchTarget === false ? 'Pause All Outbound SMS' : 'Resume Outbound SMS'
        }
      />

      <ConfirmDialog
        open={confirmKillSwitchTarget !== null}
        onClose={() => setConfirmKillSwitchTarget(null)}
        onConfirm={commitKillSwitchToggle}
        busy={savingAntiAbuse}
        variant={confirmKillSwitchTarget === false ? 'danger' : 'warning'}
        title={
          confirmKillSwitchTarget === false
            ? 'Pause All Outbound Emails (Fail-Closed)'
            : 'Resume Outbound Email Dispatch'
        }
        message={
          confirmKillSwitchTarget === false
            ? 'Immediately halt every automated and staff-initiated outbound email through Brevo, Resend, and Custom SMTP? Inbound form submissions will still be recorded safely in Supabase.'
            : 'Re-enable outbound email delivery for confirmed paid transactions and authenticated staff actions up to the configured daily cap?'
        }
        confirmLabel={
          confirmKillSwitchTarget === false ? 'Pause All Outbound Email' : 'Resume Outbound Email'
        }
      />

      <ConfirmDialog
        open={confirmMaintOpen}
        onClose={() => setConfirmMaintOpen(false)}
        onConfirm={commitMaintenanceSettings}
        busy={savingMaint}
        variant="warning"
        title="Enable Live Maintenance Mode"
        message="Activating Maintenance Mode immediately locks all public website routes behind the maintenance screen for every visitor. Admin Console access remains available. Proceed?"
        confirmLabel="Enable Maintenance Mode"
      />

      <ConfirmDialog
        open={cronConfirmOpen}
        onClose={() => setCronConfirmOpen(false)}
        onConfirm={handleRunCronNow}
        busy={runningCron}
        variant="primary"
        title="Run Scheduled Automation Now"
        message="Execute the scheduled automation runner (/api/cron-jobs) immediately? It will idempotently dispatch due 7-day and 24-hour event reminders, transition past-due invoices to overdue, and process scheduled or in-progress marketing campaigns."
        confirmLabel="Run Automation Now"
      />
    </div>
  );
}

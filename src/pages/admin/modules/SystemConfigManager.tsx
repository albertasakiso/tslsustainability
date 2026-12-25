import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  Play,
  RefreshCw,
  Save,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Power,
  Users,
  Wrench,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { TableRow } from '../../../lib/database.types';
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
type SystemTab = 'payments' | 'email' | 'anti-abuse' | 'sms' | 'alerts' | 'maintenance' | 'audit';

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

const INTERNAL_VAULT_PROVIDER_KEYS = new Set<string>(['backup_s3', 'ops_alerts']);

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
};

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
  unverified_reply_blocked: { label: 'Unverified Reply Blocked', tone: 'amber' },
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
  const canViewAudit = isSuperAdmin || hasPermission('audit.view');

  const fid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [loading, setLoading] = useState(true);
  const [paymentProviders, setPaymentProviders] = useState<AdminPaymentProviderViewRow[]>([]);
  const [notifProviders, setNotifProviders] = useState<AdminNotificationProviderViewRow[]>([]);
  const [secretStatusMap, setSecretStatusMap] = useState<Record<string, string[]>>({});
  const [settingsRow, setSettingsRow] = useState<SiteSettingsRow | null>(null);
  const [settingsLoadError, setSettingsLoadError] = useState(false);
  const [audits, setAudits] = useState<AuditLogRow[]>([]);
  const [inspectAudit, setInspectAudit] = useState<AuditLogRow | null>(null);
  const [copiedFeed, setCopiedFeed] = useState(false);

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
  const [inspectAntiAbuseLog, setInspectAntiAbuseLog] = useState<AntiAbuseLogRow | null>(null);
  const [aaOutboundEnabled, setAaOutboundEnabled] = useState(true);
  const [aaDisableUnverifiedReplies, setAaDisableUnverifiedReplies] = useState(true);
  const [aaRequireCaptcha, setAaRequireCaptcha] = useState(true);
  const [aaTurnstileSiteKey, setAaTurnstileSiteKey] = useState('');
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
    setAaRateLimitMax(s.rate_limit_max_submissions);
    setAaRateLimitWindowMin(s.rate_limit_window_minutes);
    setAaMinFillMs(s.min_form_fill_ms);
    setAaDailyCap(s.daily_outbound_email_cap);
    setAaAlertRecipientsText((s.internal_alert_recipients ?? []).join('\n'));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [payRes, notifRes, secRes, setRes, audRes, aaApiRes, aaLogsRes, alertApiRes] =
      await Promise.all([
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
    setLoading(false);
  }, [canManageAntiAbuse, canViewAudit, canViewSettings, hydrateAntiAbuseState, notify]);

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

  const testPaymentProvider = async (provider: AdminPaymentProviderViewRow) => {
    if (!canEditPayments) {
      notify('error', 'Your account does not have permission to test payment providers.');
      return;
    }
    setBusyKey(`pay-test-${provider.provider_key}`);
    try {
      const res = await callAdminApi<{ status?: string; message?: string }>('/api/payments', {
        action: 'test_provider',
        provider_key: provider.provider_key,
      });
      if (res.ok) {
        notify('success', res.data?.message || `${provider.display_name} connection passed.`);
      } else {
        notify('error', res.data?.message || res.error || 'Provider connection test failed.');
      }
      await loadAll();
    } finally {
      setBusyKey(null);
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
      const res = await callAdminApi<{ status?: string; message?: string }>('/api/notifications', {
        action: 'test_provider',
        provider_key: key,
        ...(recipient ? { test_recipient: recipient } : {}),
      });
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

    setSavingAntiAbuse(true);
    try {
      const apiRes = await callAdminApi<AntiAbuseStatusPayload>('/api/notifications', {
        action: 'save_anti_abuse_settings',
        disable_unverified_external_replies: aaDisableUnverifiedReplies,
        require_captcha_public_forms: aaRequireCaptcha,
        turnstile_site_key: aaTurnstileSiteKey.trim() || null,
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
      notify('success', 'Email security and anti-abuse policy saved live.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save anti-abuse policy.');
    } finally {
      setSavingAntiAbuse(false);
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
          onClick={() => setInspectAntiAbuseLog(l)}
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
      key: 'category',
      label: 'Category',
      sortable: true,
      sortValue: (l) => classifyAuditAction(l).label,
      exportValue: (l) => classifyAuditAction(l).label,
      render: (l) => {
        const cat = classifyAuditAction(l);
        return <AdminStatusPill label={cat.label} tone={cat.tone} />;
      },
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
        <span className="text-xs text-slate-800 block max-w-[195px] truncate" title={l.summary ?? ''}>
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
          className="text-xs text-slate-600 block max-w-[140px] truncate"
          title={l.actor_email || 'System'}
        >
          {l.actor_email || 'System'}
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
          onClick={() => setInspectAudit(l)}
          aria-label={`View audit entry ${l.action}`}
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
                {/* Credential Status Summary Strip */}
                {secretFields.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-xs font-semibold text-slate-700 mr-1">
                      Server Secret Status:
                    </span>
                    {secretFields.map((sf) => {
                      const isSet = configuredSecrets.includes(sf.key);
                      return (
                        <AdminStatusPill
                          key={sf.key}
                          label={`${sf.key}: ${isSet ? 'Configured' : 'Not set'}`}
                          tone={isSet ? 'emerald' : 'slate'}
                          dot
                        />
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
                    return (
                      <div key={sf.key}>
                        <div className="flex items-center justify-between gap-2 mb-1">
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
                          <AdminStatusPill
                            label={isSet ? 'Configured' : 'Not set'}
                            tone={isSet ? 'emerald' : 'slate'}
                            dot
                          />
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
          value={summaryKpis.defPay?.display_name ?? 'None'}
          hint={
            summaryKpis.defPay
              ? `Mode: ${summaryKpis.defPay.mode.toUpperCase()} · ${formatNumber(summaryKpis.activePayCount)} active`
              : 'Activate a payment gateway'
          }
          icon={<CreditCard className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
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
          value={summaryKpis.defSms?.display_name ?? 'None'}
          hint={`${formatNumber(summaryKpis.activeSmsCount)} active gateway(s)`}
          icon={<MessageSquare className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          loading={loading}
        />
        <AdminKpiCard
          label="Public Site State"
          value={settingsRow?.maintenance_mode ? 'Maintenance' : 'Operational'}
          hint={`${formatNumber(audits.length)} audit log records loaded`}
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
              {t.key === 'anti-abuse' && canManageAntiAbuse && !aaOutboundEnabled && (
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
        <div role="tabpanel" aria-labelledby={`${fid}-tab-payments`} className="space-y-5">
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
                          disabled={!canEditPay || busyKey === `pay-test-${key}`}
                          onClick={() => void testPaymentProvider(prov)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <Activity className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          {busyKey === `pay-test-${key}` ? 'Testing…' : 'Test Connection'}
                        </button>
                        {canEditPay && (
                          <button
                            type="button"
                            disabled={busyKey === `pay-save-${key}`}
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
                    {secFields.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-xs font-semibold text-slate-700 mr-1">
                          Server Key Status:
                        </span>
                        {secFields.map((sf) => {
                          const isSet = configuredSecrets.includes(sf.key);
                          return (
                            <AdminStatusPill
                              key={sf.key}
                              label={`${sf.key}: ${isSet ? 'Configured' : 'Not set'}`}
                              tone={isSet ? 'emerald' : 'slate'}
                              dot
                            />
                          );
                        })}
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
                        return (
                          <div key={sf.key}>
                            <div className="flex items-center justify-between gap-2 mb-1">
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
                              <AdminStatusPill
                                label={isSet ? 'Configured' : 'Not set'}
                                tone={isSet ? 'emerald' : 'slate'}
                                dot
                              />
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
                  </div>
                </AdminSectionCard>
              );
            })
          )}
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
                description="Protect SMTP and email providers from suspension caused by unverified form-bombing bots. Changes take effect immediately on all public submission endpoints."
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
                            Disable Automated Replies to Unverified Submitters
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
                          ? 'Protected — unverified external replies blocked'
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
                          Requires human verification on Contact, Academy Enquiry, Callback, Careers, Newsletter, Accessibility, and Event Registration forms alongside honeypot and minimum fill-time checks.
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

                  {/* Cloudflare Turnstile & Runtime Mode Status */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        CAPTCHA Provider &amp; Runtime Mode
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminStatusPill
                          label={
                            antiAbuseStatus?.turnstile_secret_configured
                              ? 'TURNSTILE_SECRET_KEY: Configured'
                              : 'TURNSTILE_SECRET_KEY: Not set'
                          }
                          tone={antiAbuseStatus?.turnstile_secret_configured ? 'emerald' : 'slate'}
                          dot
                        />
                        <AdminStatusPill
                          label={
                            antiAbuseStatus?.captcha_mode === 'turnstile'
                              ? 'Runtime: Cloudflare Turnstile'
                              : 'Runtime: Server SVG Arithmetic Challenge'
                          }
                          tone={antiAbuseStatus?.captcha_mode === 'turnstile' ? 'emerald' : 'teal'}
                          dot
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`${fid}-turnstile-key`}
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Cloudflare Turnstile Site Key (optional public key)
                      </label>
                      <input
                        id={`${fid}-turnstile-key`}
                        type="text"
                        spellCheck={false}
                        value={aaTurnstileSiteKey}
                        onChange={(e) => setAaTurnstileSiteKey(e.target.value)}
                        placeholder="0x4AAAAAAA… (leave blank to use server SVG arithmetic fallback)"
                        className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      <p className="text-[11px] text-slate-600 mt-1">
                        Cloudflare Turnstile activates automatically once both this Site Key and server environment variable <code className="font-mono text-slate-800">TURNSTILE_SECRET_KEY</code> are set. Otherwise, single-use server-issued cryptographic SVG arithmetic challenges protect every form automatically.
                      </p>
                    </div>
                  </div>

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
                description="Read-only server security log recording blocked unverified replies, CAPTCHA failures, rate limits, honeypot hits, kill-switch blocks, and allowed dispatches."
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

      {/* TAB 3: SMS PROVIDERS */}
      {activeTab === 'sms' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-sms`}>
          {renderNotifCards('sms')}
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
            <AdminSectionCard
              title={`Administrative Audit Logs (${formatNumber(audits.length)})`}
              description="Filter security events, account governance changes, bulk actions, provider tests, and CMS updates."
              icon={<Shield className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            >
              <AdminDataTable
                caption="Administrative Audit Logs"
                data={audits}
                columns={auditColumns}
                getRowId={(l) => l.id}
                loading={loading}
                enableSelection={false}
                searchPlaceholder="Search action, entity, actor email, summary…"
                searchAccessor={(l) =>
                  `${l.action} ${l.entity_type} ${l.actor_email ?? ''} ${l.summary ?? ''}`
                }
                filters={[
                  {
                    key: 'category',
                    label: 'Action Category',
                    options: [
                      { value: 'sign_in', label: 'Sign-In Events' },
                      { value: 'password_changed', label: 'Password Changes & Resets' },
                      { value: 'user_invited', label: 'User Invitations & Accounts' },
                      { value: 'role_changed', label: 'Role & Permission Changes' },
                      { value: 'bulk_action', label: 'Bulk Actions' },
                      { value: 'cms', label: 'CMS & Site Settings' },
                      { value: 'events', label: 'Events & Certificates' },
                      { value: 'providers', label: 'Payment & Notification Providers' },
                      { value: 'compliance', label: 'Compliance & Content' },
                    ],
                    predicate: (l, v) => classifyAuditAction(l).key === v,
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
                csvFilename="tsl-audit-logs.csv"
              />
            </AdminSectionCard>
          )}
        </div>
      )}

      {/* AUDIT METADATA DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(inspectAudit)}
        onClose={() => setInspectAudit(null)}
        title={`Audit Event: ${inspectAudit?.action ?? ''}`}
        description={inspectAudit ? formatDate(inspectAudit.created_at, true) : undefined}
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setInspectAudit(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
        }
      >
        {inspectAudit && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Actor</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {inspectAudit.actor_email || 'System'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Entity
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5">
                  {inspectAudit.entity_type}
                  {inspectAudit.entity_id ? ` / ${inspectAudit.entity_id}` : ''}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Summary
                </p>
                <p className="text-slate-800 mt-0.5">{inspectAudit.summary || '—'}</p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Recorded Metadata
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(inspectAudit.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

      {/* ANTI-ABUSE LOG DETAIL DIALOG */}
      <AdminDialog
        open={Boolean(inspectAntiAbuseLog)}
        onClose={() => setInspectAntiAbuseLog(null)}
        title={`Security Event: ${inspectAntiAbuseLog ? getAntiAbuseEventMeta(inspectAntiAbuseLog.event_type).label : ''}`}
        description={
          inspectAntiAbuseLog ? formatDate(inspectAntiAbuseLog.created_at, true) : undefined
        }
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setInspectAntiAbuseLog(null)}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close
          </button>
        }
      >
        {inspectAntiAbuseLog && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Event Key
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5">
                  {inspectAntiAbuseLog.event_type}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Form / Channel
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5">
                  {inspectAntiAbuseLog.form_type || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Recipient Domain
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5">
                  {inspectAntiAbuseLog.recipient_domain || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Provider Key
                </p>
                <p className="font-mono text-xs text-slate-800 mt-0.5">
                  {inspectAntiAbuseLog.provider_key || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Client IP Hash (SHA-256)
                </p>
                <p className="font-mono text-xs text-slate-800 break-all mt-0.5">
                  {inspectAntiAbuseLog.ip_hash || '—'}
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Recorded Details
              </p>
              <pre className="p-3.5 text-xs font-mono bg-slate-950 text-emerald-100 rounded-xl overflow-x-auto">
                {JSON.stringify(inspectAntiAbuseLog.details ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminDialog>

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

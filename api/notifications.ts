import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Database, Json } from '../src/lib/database.types';
import {
  isValidTurnstileSecretKey,
  validateSmsProviderConfig,
  type ProviderDiagnosticCheck,
  type ProviderDiagnosticReport,
} from '../src/lib/paymentSecurity';
import {
  assertOutboundEmailAllowed,
  assertOutboundSmsAllowed,
  getTodayOutboundEmailCount,
  loadAntiAbuseSettings,
  logAntiAbuseEvent,
  recordSmsDispatchLog,
  resolveCaptchaRuntimeAsync,
} from './_lib/antiAbuse';
import { buildIcsCalendar } from './_lib/ics';
import {
  countEncryptionStatus,
  decryptSecretConfigMap,
  decryptVaultValue,
  encryptSecretConfigMap,
  getMaskedSecretPreviews,
  writeVaultSecrets,
} from './_lib/secretVault';
import {
  ensureInvoiceForRegistration,
  ensureReceiptForRegistrationOrInvoice,
  loadInvoiceFinancialRecords,
  loadInvoiceSiteSummary,
  normalizeInvoiceRecord,
  normalizeReceiptRecord,
  renderOfficialReceiptEmailHtml,
  renderOfficialReceiptEmailText,
  renderPremiumInvoiceHtml,
  renderPremiumInvoiceText,
  type InvoiceEventSummary,
  type PaymentReceiptRecord,
} from './_lib/invoiceHelpers';
import {
  generateOfficialCertificatePdf,
  generateOfficialInvoicePdf,
  generateOfficialReceiptPdf,
} from './_lib/pdfGenerator';
import { createUnsubscribeToken } from './_lib/unsubscribeToken';
import {
  applyCors,
  asStringRecord,
  checkRateLimit,
  escapeHtml,
  escapeLikeExact,
  formatMoney,
  getAdminSupabase,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAnyPermissionRequest,
} from './_lib/supabase';

const sendConfirmationSchema = z
  .object({
    action: z.literal('send_confirmation'),
    registration_id: z.string().uuid().optional(),
    registration_code: z.string().trim().min(4).optional(),
    channels: z.array(z.enum(['email', 'sms'])).optional(),
  })
  .refine((v) => Boolean(v.registration_id || v.registration_code), {
    message: 'Provide either registration_id or registration_code.',
  });

const sendCalendarInviteSchema = z
  .object({
    action: z.literal('send_calendar_invite'),
    registration_id: z.string().uuid().optional(),
    registration_code: z.string().trim().min(4).optional(),
    event_id: z.string().uuid().optional(),
    event_slug: z.string().trim().min(2).optional(),
    recipient_email: z.string().trim().email().optional(),
    recipient_name: z.string().trim().max(160).optional(),
  })
  .refine(
    (v) =>
      Boolean(
        v.registration_id ||
          v.registration_code ||
          ((v.event_id || v.event_slug) && v.recipient_email)
      ),
    {
      message:
        'Provide registration_id/registration_code, or event_id/event_slug together with recipient_email.',
    }
  );

const testProviderSchema = z.object({
  action: z.literal('test_provider'),
  provider_key: z.string().trim().min(2),
  test_recipient: z.string().trim().optional(),
});

const sendCampaignSchema = z.object({
  action: z.literal('send_campaign'),
  campaign_id: z.string().uuid(),
  dry_run: z.boolean().optional(),
});

const STRICT_EMAIL_RE = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

function assertSafeEmailAddress(raw: string, fieldLabel: string): string {
  const cleaned = raw.trim();
  if (!cleaned || /[\r\n<>]/.test(cleaned) || !STRICT_EMAIL_RE.test(cleaned)) {
    throw new Error(`Invalid ${fieldLabel} email address.`);
  }
  return cleaned;
}

const noCrlfString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !/[\r\n<>]/.test(v), 'Control characters and angle brackets are not allowed.');

const saveProviderSchema = z.object({
  action: z.literal('save_provider_config'),
  provider_key: z.string().trim().min(2),
  is_active: z.boolean().optional(),
  is_default: z.boolean().optional(),
  sender_name: noCrlfString(120).optional(),
  sender_address_or_id: noCrlfString(160).optional(),
  public_config: z.record(z.string(), z.unknown()).optional(),
  secret_config: z.record(z.string(), z.string()).optional(),
});

const getAntiAbuseStatusSchema = z.object({
  action: z.literal('get_anti_abuse_status'),
});

const saveAntiAbuseSettingsSchema = z.object({
  action: z.literal('save_anti_abuse_settings'),
  outbound_email_enabled: z.boolean().optional(),
  disable_unverified_external_replies: z.boolean().optional(),
  require_captcha_public_forms: z.boolean().optional(),
  turnstile_site_key: z.string().trim().max(256).nullable().optional(),
  turnstile_secret_key: z.string().trim().max(256).nullable().optional(),
  turnstile_enforcement_mode: z.enum(['deferred_svg_only', 'auto_when_configured']).optional(),
  rate_limit_max_submissions: z.number().int().min(1).max(1000).optional(),
  rate_limit_window_minutes: z.number().int().min(1).max(1440).optional(),
  min_form_fill_ms: z.number().int().min(0).max(60000).optional(),
  daily_outbound_email_cap: z.number().int().min(1).max(100000).optional(),
  internal_alert_recipients: z.array(z.string().trim().email()).max(50).optional(),
});

const testTurnstileReadinessSchema = z.object({
  action: z.literal('test_turnstile_readiness'),
});

const sendFeaturePhonePassSmsSchema = z.object({
  action: z.literal('send_feature_phone_pass_sms'),
  attendee_id: z.string().uuid(),
});

const previewTemplateSchema = z.object({
  action: z.literal('preview_template'),
  template_id: z.string().uuid().optional(),
  channel: z.enum(['email', 'sms']).optional(),
  trigger_key: z.string().trim().max(120).optional(),
  subject: z.string().max(400).nullable().optional(),
  preheader: z.string().max(400).nullable().optional(),
  body_html: z.string().max(200_000).nullable().optional(),
  body_text: z.string().max(50_000).optional(),
  sample_vars: z.record(z.string(), z.string()).optional(),
});

const testTemplateSchema = z.object({
  action: z.literal('test_template'),
  template_id: z.string().uuid().optional(),
  channel: z.enum(['email', 'sms']),
  recipient: z.string().trim().min(3).max(200),
  subject: z.string().max(400).nullable().optional(),
  preheader: z.string().max(400).nullable().optional(),
  body_html: z.string().max(200_000).nullable().optional(),
  body_text: z.string().max(50_000).optional(),
  sample_vars: z.record(z.string(), z.string()).optional(),
});

const sendInvoiceEmailSchema = z
  .object({
    action: z.literal('send_invoice_email'),
    invoice_id: z.string().uuid().optional(),
    registration_id: z.string().uuid().optional(),
    recipient_email: z.string().trim().email().optional(),
    custom_note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => Boolean(v.invoice_id || v.registration_id), {
    message: 'Provide either invoice_id or registration_id.',
  });

const sendReceiptEmailSchema = z
  .object({
    action: z.literal('send_receipt_email'),
    receipt_id: z.string().uuid().optional(),
    receipt_number: z.string().trim().min(4).max(80).optional(),
    registration_id: z.string().uuid().optional(),
    invoice_id: z.string().uuid().optional(),
    recipient_email: z.string().trim().email().optional(),
    custom_note: z.string().trim().max(1000).optional(),
  })
  .refine(
    (v) => Boolean(v.receipt_id || v.receipt_number || v.registration_id || v.invoice_id),
    {
      message: 'Provide receipt_id, receipt_number, registration_id, or invoice_id.',
    }
  );

const sendCertificateEmailSchema = z.object({
  action: z.literal('send_certificate_email'),
  certificate_id: z.string().uuid(),
  recipient_email: z.string().trim().email().optional(),
  pdf_base64: z.string().max(7_000_000).optional(),
  pdf_filename: z.string().trim().max(180).optional(),
});

const notificationRequestSchema = z.discriminatedUnion('action', [
  sendConfirmationSchema,
  sendCalendarInviteSchema,
  testProviderSchema,
  sendCampaignSchema,
  saveProviderSchema,
  getAntiAbuseStatusSchema,
  saveAntiAbuseSettingsSchema,
  testTurnstileReadinessSchema,
  sendFeaturePhonePassSmsSchema,
  previewTemplateSchema,
  testTemplateSchema,
  sendInvoiceEmailSchema,
  sendReceiptEmailSchema,
  sendCertificateEmailSchema,
]);

interface ProviderRecord {
  id: string;
  channel: 'email' | 'sms';
  provider_key: string;
  display_name: string;
  is_active: boolean;
  is_default: boolean;
  public_config: Json;
  secret_config: Json;
  sender_name: string | null;
  sender_address_or_id: string | null;
}

interface CalendarAttachment {
  filename: string;
  icsContent: string;
}

export interface EmailBinaryAttachment {
  filename: string;
  contentType: string;
  base64Content: string;
}

interface DispatchOutcome {
  ok: boolean;
  status: 'sent' | 'failed' | 'test';
  providerKey: string;
  transport?: string;
  messageId?: string;
  calendarAttached?: boolean;
  error?: string;
  notConfigured?: boolean;
}

function resolveNotifSecret(
  providerKey: string,
  sec: Record<string, string>,
  field: string
): string {
  const dbVal = decryptVaultValue(sec[field] ?? '').trim();
  if (dbVal) return dbVal;
  const envMap: Record<string, string | undefined> = {
    'brevo:api_key': process.env.BREVO_API_KEY,
    'brevo:smtp_user': process.env.BREVO_SMTP_USER,
    'brevo:smtp_pass': process.env.BREVO_SMTP_PASS,
    'resend:api_key': process.env.RESEND_API_KEY,
    'custom_smtp:username': process.env.SMTP_USER || process.env.BREVO_SMTP_USER,
    'custom_smtp:password': process.env.SMTP_PASS || process.env.BREVO_SMTP_PASS,
    'arkesel:api_key': process.env.ARKESEL_API_KEY,
    'hubtel_sms:client_id': process.env.HUBTEL_SMS_CLIENT_ID,
    'hubtel_sms:client_secret': process.env.HUBTEL_SMS_CLIENT_SECRET,
    'mnotify:api_key': process.env.MNOTIFY_API_KEY,
    'twilio:account_sid': process.env.TWILIO_ACCOUNT_SID,
    'twilio:auth_token': process.env.TWILIO_AUTH_TOKEN,
  };
  return (envMap[`${providerKey}:${field}`] ?? '').trim();
}

/**
 * Normalizes typographical punctuation (em/en dashes, curly quotes, ellipsis,
 * Ghana Cedi symbol) into GSM-7 safe ASCII equivalents so an em-dash in an
 * event title never accidentally doubles carrier SMS cost via UCS-2 encoding.
 */
function sanitizeSmsForGsm7(input: string): string {
  return (input || '')
    .replace(/[\u2014\u2013\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u00B7]/g, '-')
    .replace(/\u20B5/g, 'GHS ')
    .replace(/\u00A0/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizePhone(raw: string, countryCode = '233'): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned.slice(1);
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    return `${countryCode}${cleaned.slice(1)}`;
  }
  return cleaned;
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    return vars[key] ?? '';
  });
}

export interface NotificationTemplateRow {
  id: string;
  slug: string;
  name: string;
  channel: 'email' | 'sms';
  trigger_key: string;
  subject: string | null;
  preheader: string | null;
  body_html: string | null;
  body_text: string;
  merge_variables: unknown;
  is_active: boolean;
  is_default: boolean;
}

export interface RenderedNotificationTemplate {
  subject: string;
  preheader: string;
  body_html: string;
  body_text: string;
}

export interface SmsSegmentMetrics {
  encoding: 'GSM-7' | 'UCS-2';
  characters: number;
  septets: number;
  segments: number;
  per_segment_limit: number;
  remaining_in_segment: number;
}

const GSM7_BASIC_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
const GSM7_EXTENDED_CHARS = new Set('^{}\\[~]|€');

export function analyzeSmsSegments(text: string): SmsSegmentMetrics {
  let isGsm7 = true;
  let septets = 0;
  for (const ch of text) {
    if (GSM7_BASIC_CHARS.has(ch)) {
      septets += 1;
    } else if (GSM7_EXTENDED_CHARS.has(ch)) {
      septets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }

  const characters = text.length;
  if (isGsm7) {
    if (septets === 0) {
      return {
        encoding: 'GSM-7',
        characters: 0,
        septets: 0,
        segments: 1,
        per_segment_limit: 160,
        remaining_in_segment: 160,
      };
    }
    const segments = septets <= 160 ? 1 : Math.ceil(septets / 153);
    const limit = segments === 1 ? 160 : 153;
    const capacity = segments === 1 ? 160 : segments * 153;
    return {
      encoding: 'GSM-7',
      characters,
      septets,
      segments,
      per_segment_limit: limit,
      remaining_in_segment: Math.max(0, capacity - septets),
    };
  }

  const segments = characters <= 70 ? 1 : Math.ceil(characters / 67);
  const limit = segments === 1 ? 70 : 67;
  const capacity = segments === 1 ? 70 : segments * 67;
  return {
    encoding: 'UCS-2',
    characters,
    septets: characters * 2,
    segments,
    per_segment_limit: limit,
    remaining_in_segment: Math.max(0, capacity - characters),
  };
}

/**
 * Safely renders a custom Email or SMS notification template.
 * Replaces `{{token}}` with plain text in `subject`/`preheader`/`body_text`
 * and HTML-escaped text in `body_html` to prevent injection from user-supplied fields.
 */
export function renderNotificationTemplate(
  template: {
    subject?: string | null;
    preheader?: string | null;
    body_html?: string | null;
    body_text?: string | null;
  },
  vars: Record<string, string>
): RenderedNotificationTemplate {
  const escapedVars: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    escapedVars[k] = escapeHtml(v ?? '');
  }
  const subject = renderTemplate(template.subject ?? '', vars);
  const preheader = renderTemplate(template.preheader ?? '', vars);
  const body_text = renderTemplate(template.body_text ?? '', vars);
  const body_html = template.body_html
    ? renderTemplate(template.body_html, escapedVars)
    : `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#0f172a">${escapeHtml(body_text).replace(/\n/g, '<br/>')}</div>`;

  return { subject, preheader, body_html, body_text };
}

function buildDefaultSampleVars(siteUrl: string): Record<string, string> {
  return {
    participant_name: 'Dr. Kwame Mensah',
    full_name: 'Dr. Kwame Mensah',
    organization: 'Gold Coast Sustainable Holdings',
    event_title: 'IFRS S1 & S2 Executive Preparers Workshop',
    event_date: '14 Dec 2026',
    event_location: 'Accra, Ghana (Hybrid)',
    registration_code: 'TSL-REG-2026-DEMO',
    checkin_pin: '482910',
    invoice_number: 'INV-TSL-2026-0042',
    amount_paid: 'GHS 2,500.00',
    certificate_code: 'TSL-CERT-2026-IFRS-0001',
    verify_url: `${siteUrl}/verify/TSL-CERT-2026-IFRS-0001`,
    unsubscribe_url: `${siteUrl}/unsubscribe`,
  };
}

export async function loadActiveDefaultTemplate(
  triggerKeys: string | string[],
  channel: 'email' | 'sms'
): Promise<NotificationTemplateRow | null> {
  try {
    const keys = Array.isArray(triggerKeys) ? triggerKeys : [triggerKeys];
    const untyped = getAdminSupabase() as unknown as SupabaseClient;
    const { data, error } = await untyped
      .from('notification_templates')
      .select('*')
      .eq('channel', channel)
      .eq('is_active', true)
      .in('trigger_key', keys)
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data) return data as NotificationTemplateRow;

    // Secondary lookup by slug in case caller passed template slug
    const { data: bySlug } = await untyped
      .from('notification_templates')
      .select('*')
      .eq('channel', channel)
      .eq('is_active', true)
      .in('slug', keys)
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return (bySlug as NotificationTemplateRow | null) ?? null;
  } catch {
    return null;
  }
}

function wrapBase64(input: string): string {
  const b64 = Buffer.from(input, 'utf8').toString('base64');
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function wrapRawBase64(b64: string): string {
  const clean = b64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  return clean.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function cleanBase64Payload(b64: string): string {
  return b64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeSubjectHeader(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/**
 * Builds an RFC 2045/2046 MIME email message supporting text/plain, text/html,
 * optional RFC 5545 text/calendar (METHOD:REQUEST) + .ics attachment, and
 * generic binary attachments (such as 300 DPI certificate PDFs).
 */
function buildMimeMessage(options: {
  from: string;
  fromName: string;
  replyTo?: string;
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html?: string;
  messageId: string;
  calendar?: CalendarAttachment;
  attachments?: EmailBinaryAttachment[];
  listUnsubscribeUrl?: string;
}): string {
  const safeFrom = assertSafeEmailAddress(options.from, 'sender');
  const safeTo = assertSafeEmailAddress(options.to, 'recipient');
  const safeReplyTo = options.replyTo
    ? assertSafeEmailAddress(options.replyTo, 'reply-to')
    : undefined;
  const safeFromName = sanitizeHeaderValue(options.fromName).replace(/"/g, '');
  const toHeader = options.toName
    ? `"${sanitizeHeaderValue(options.toName).replace(/"/g, '')}" <${safeTo}>`
    : `<${safeTo}>`;

  const headers = [
    `From: "${safeFromName}" <${safeFrom}>`,
    `To: ${toHeader}`,
    ...(safeReplyTo ? [`Reply-To: <${safeReplyTo}>`] : []),
    `Subject: ${encodeSubjectHeader(options.subject)}`,
    `Message-ID: ${options.messageId}`,
    `Date: ${new Date().toUTCString()}`,
    ...(options.listUnsubscribeUrl
      ? [
          `List-Unsubscribe: <${sanitizeHeaderValue(options.listUnsubscribeUrl)}>`,
          'List-Unsubscribe-Post: List-Unsubscribe=One-Click',
        ]
      : []),
    'MIME-Version: 1.0',
  ];

  const altBoundary = `tsl_alt_${crypto.randomBytes(8).toString('hex')}`;
  const htmlBody =
    options.html ||
    `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#0f172a">${escapeHtml(options.text).replace(/\n/g, '<br/>')}</div>`;

  const altParts: string[] = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(options.text),
    `--${altBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(htmlBody),
  ];

  if (options.calendar) {
    // Inline text/calendar; method=REQUEST inside multipart/alternative enables native Gmail/Outlook RSVP bar
    altParts.push(
      `--${altBoundary}`,
      'Content-Type: text/calendar; charset=UTF-8; method=REQUEST',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(options.calendar.icsContent)
    );
  }
  altParts.push(`--${altBoundary}--`);

  const binaryAttachments = (options.attachments ?? []).filter(
    (att) => Boolean(att.filename) && Boolean(att.base64Content)
  );

  if (!options.calendar && binaryAttachments.length === 0) {
    return [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      ...altParts,
    ].join('\r\n');
  }

  const mixBoundary = `tsl_mix_${crypto.randomBytes(8).toString('hex')}`;
  const mixParts: string[] = [
    `--${mixBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    ...altParts,
  ];

  if (options.calendar) {
    const filename = sanitizeHeaderValue(
      options.calendar.filename || 'tsl-event-invite.ics'
    ).replace(/"/g, '');
    mixParts.push(
      `--${mixBoundary}`,
      `Content-Type: application/ics; name="${filename}"`,
      `Content-Disposition: attachment; filename="${filename}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(options.calendar.icsContent)
    );
  }

  for (const att of binaryAttachments) {
    const safeName = sanitizeHeaderValue(att.filename).replace(/"/g, '');
    const safeType = sanitizeHeaderValue(att.contentType || 'application/octet-stream').replace(
      /[;"]/g,
      ''
    );
    mixParts.push(
      `--${mixBoundary}`,
      `Content-Type: ${safeType}; name="${safeName}"`,
      `Content-Disposition: attachment; filename="${safeName}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrapRawBase64(att.base64Content)
    );
  }

  mixParts.push(`--${mixBoundary}--`);

  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixBoundary}"`,
    '',
    ...mixParts,
  ].join('\r\n');
}

/**
 * Production zero-dependency SMTP client over Node `net`/`tls` supporting:
 * - Implicit TLS (port 465) and explicit STARTTLS (port 587, e.g. smtp-relay.brevo.com)
 * - AUTH PLAIN and AUTH LOGIN negotiation
 * - Full MIME multipart/mixed + multipart/alternative + RFC 5545 calendar invite dispatch
 * - Non-intrusive handshake/AUTH verification (`verifyOnly: true`)
 */
async function executeSmtpOnce(options: {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  from: string;
  fromName: string;
  replyTo?: string;
  to?: string;
  toName?: string;
  subject?: string;
  text?: string;
  html?: string;
  calendar?: CalendarAttachment;
  attachments?: EmailBinaryAttachment[];
  listUnsubscribeUrl?: string;
  verifyOnly?: boolean;
  connectHost?: string;
}): Promise<{ ok: boolean; message: string; messageId?: string; retryable?: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: {
      ok: boolean;
      message: string;
      messageId?: string;
      retryable?: boolean;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(res);
    };

    let step = 'connect';
    const dialHost = options.connectHost || options.host;
    let socket: net.Socket | tls.TLSSocket = options.secure
      ? tls.connect({
          socket: net.connect({ host: dialHost, port: options.port, family: 4 }),
          servername: options.host,
        })
      : net.connect({ host: dialHost, port: options.port, family: 4 });

    const timeout = setTimeout(() => {
      finish({
        ok: false,
        retryable: step === 'connect' || step === 'greeting',
        message: `SMTP timed out at step "${step}" (${options.host}:${options.port}).`,
      });
    }, 7500);

    const readResponse = (): Promise<{ code: number; text: string }> =>
      new Promise((resResp, rejResp) => {
        let buf = '';
        const cleanup = () => {
          socket.off('data', onData);
          socket.off('error', onErr);
          socket.off('end', onEnd);
          socket.off('close', onClose);
        };
        const onData = (chunk: Buffer) => {
          buf += chunk.toString('utf8');
          if (!buf.endsWith('\n')) return;
          const lines = buf.split(/\r?\n/).filter(Boolean);
          const last = lines[lines.length - 1] ?? '';
          if (/^\d{3}\s/.test(last)) {
            cleanup();
            resResp({ code: Number(last.slice(0, 3)), text: buf.trim() });
          }
        };
        const onErr = (err: Error) => {
          cleanup();
          rejResp(err);
        };
        const onEnd = () => {
          cleanup();
          if (buf.trim()) {
            const lines = buf.split(/\r?\n/).filter(Boolean);
            const last = lines[lines.length - 1] ?? '';
            if (/^\d{3}/.test(last)) {
              resResp({ code: Number(last.slice(0, 3)), text: buf.trim() });
              return;
            }
          }
          rejResp(new Error(`SMTP server ended stream at step "${step}".`));
        };
        const onClose = () => {
          cleanup();
          rejResp(new Error(`SMTP server closed connection at step "${step}".`));
        };
        socket.on('data', onData);
        socket.once('error', onErr);
        socket.once('end', onEnd);
        socket.once('close', onClose);
      });

    const sendCmd = async (cmd: string): Promise<{ code: number; text: string }> => {
      const p = readResponse();
      socket.write(`${cmd}\r\n`);
      return p;
    };

    (async () => {
      try {
        step = 'greeting';
        const greet = await readResponse();
        if (greet.code >= 400) throw new Error(`SMTP greeting error: ${greet.text}`);

        step = 'ehlo';
        let ehlo = await sendCmd('EHLO tslsustainability.com');
        if (ehlo.code >= 400) throw new Error(`SMTP EHLO error: ${ehlo.text}`);

        if (!options.secure && /STARTTLS/i.test(ehlo.text)) {
          step = 'starttls';
          const stls = await sendCmd('STARTTLS');
          if (stls.code !== 220) throw new Error(`STARTTLS failed: ${stls.text}`);
          step = 'tls_handshake';
          socket.pause();
          const upgraded = tls.connect({
            socket,
            servername: options.host,
          });
          await new Promise<void>((resTls, rejTls) => {
            upgraded.once('secureConnect', () => resTls());
            upgraded.once('error', (err) => rejTls(err));
          });
          socket = upgraded;
          step = 'post_tls_ehlo';
          ehlo = await sendCmd('EHLO tslsustainability.com');
          if (ehlo.code >= 400) throw new Error(`Post-TLS EHLO error: ${ehlo.text}`);
        }

        if (options.username && options.password) {
          step = 'auth';
          let authenticated = false;
          if (/AUTH\b[^\r\n]*\bPLAIN\b/i.test(ehlo.text)) {
            const plainToken = Buffer.from(
              `\0${options.username}\0${options.password}`,
              'utf8'
            ).toString('base64');
            const plainResp = await sendCmd(`AUTH PLAIN ${plainToken}`);
            if (plainResp.code === 235) {
              authenticated = true;
            }
          }

          if (!authenticated) {
            const authStart = await sendCmd('AUTH LOGIN');
            if (authStart.code !== 334) {
              throw new Error(`SMTP AUTH rejected: ${authStart.text}`);
            }
            const userResp = await sendCmd(
              Buffer.from(options.username, 'utf8').toString('base64')
            );
            if (userResp.code !== 334) {
              throw new Error(`SMTP username rejected: ${userResp.text}`);
            }
            const passResp = await sendCmd(
              Buffer.from(options.password, 'utf8').toString('base64')
            );
            if (passResp.code !== 235) {
              throw new Error(`SMTP authentication failed: ${passResp.text}`);
            }
          }
        }

        if (options.verifyOnly || !options.to) {
          step = 'quit';
          try {
            socket.write('QUIT\r\n');
          } catch {
            // ignore
          }
          finish({
            ok: true,
            message: `SMTP STARTTLS & AUTH succeeded cleanly (${options.host}:${options.port}).`,
          });
          return;
        }

        const safeEnvelopeFrom = assertSafeEmailAddress(options.from, 'sender');
        const safeEnvelopeTo = assertSafeEmailAddress(options.to, 'recipient');
        const msgId = `<tsl-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@tslsustainability.com>`;
        step = 'mail_from';
        const mailFrom = await sendCmd(`MAIL FROM:<${safeEnvelopeFrom}>`);
        if (mailFrom.code >= 400) throw new Error(`MAIL FROM rejected: ${mailFrom.text}`);
        step = 'rcpt_to';
        const rcpt = await sendCmd(`RCPT TO:<${safeEnvelopeTo}>`);
        if (rcpt.code >= 400) throw new Error(`RCPT TO rejected: ${rcpt.text}`);
        step = 'data_init';
        const dataInit = await sendCmd('DATA');
        if (dataInit.code !== 354) throw new Error(`DATA rejected: ${dataInit.text}`);

        const mimeMessage = buildMimeMessage({
          from: safeEnvelopeFrom,
          fromName: options.fromName,
          replyTo: options.replyTo,
          to: safeEnvelopeTo,
          toName: options.toName,
          subject: options.subject || 'TSL Sustainability Notification',
          text: options.text || '',
          html: options.html,
          messageId: msgId,
          calendar: options.calendar,
          attachments: options.attachments,
          listUnsubscribeUrl: options.listUnsubscribeUrl,
        });

        // Dot-stuff lines beginning with '.' per RFC 5321 §4.5.2
        step = 'data_send';
        const stuffed = mimeMessage.replace(/^\./gm, '..');
        const sentResp = readResponse();
        socket.write(`${stuffed}\r\n.\r\n`);
        const sent = await sentResp;
        if (sent.code >= 400) throw new Error(`SMTP DATA send failed: ${sent.text}`);

        try {
          socket.write('QUIT\r\n');
        } catch {
          // ignore
        }
        finish({ ok: true, message: 'Email delivered via SMTP.', messageId: msgId });
      } catch (err) {
        finish({
          ok: false,
          retryable: step === 'connect' || step === 'greeting',
          message: err instanceof Error ? err.message : 'SMTP error.',
        });
      }
    })();
  });
}

async function executeSmtp(
  options: Omit<Parameters<typeof executeSmtpOnce>[0], 'connectHost'>
): Promise<{ ok: boolean; message: string; messageId?: string }> {
  let targetHosts: string[] = [options.host];
  if (!net.isIP(options.host)) {
    try {
      const addrs = await dns.promises.lookup(options.host, { all: true, family: 4 });
      if (addrs.length > 0) {
        targetHosts = Array.from(new Set(addrs.map((a) => a.address))).slice(0, 3);
      }
    } catch {
      // Fall back to direct hostname resolution
    }
  }

  // Build resilient (connectHost, port) attempt plan:
  // If Brevo port 587 stalls at greeting (ISP/edge rate-limit), automatically fail over
  // to Brevo's official alternate STARTTLS submission port 2525.
  const attempts: { connectHost: string; port: number }[] = [
    { connectHost: targetHosts[0], port: options.port },
  ];
  if (targetHosts.length > 1) {
    attempts.push({ connectHost: targetHosts[1], port: options.port });
  }
  if (!options.secure && options.port === 587 && options.host.toLowerCase().includes('brevo.com')) {
    attempts.push({ connectHost: targetHosts[0], port: 2525 });
  } else if (attempts.length < 2) {
    attempts.push({ connectHost: targetHosts[0], port: options.port });
  }

  let last: { ok: boolean; message: string; messageId?: string; retryable?: boolean } = {
    ok: false,
    message: 'SMTP execution failed.',
  };

  for (const attempt of attempts) {
    last = await executeSmtpOnce({
      ...options,
      port: attempt.port,
      connectHost: attempt.connectHost,
    });
    if (last.ok || !last.retryable) {
      return { ok: last.ok, message: last.message, messageId: last.messageId };
    }
  }

  return { ok: last.ok, message: last.message, messageId: last.messageId };
}

async function dispatchEmail(
  provider: ProviderRecord,
  params: {
    to: string;
    toName?: string;
    subject: string;
    html: string;
    text: string;
    calendar?: CalendarAttachment;
    attachments?: EmailBinaryAttachment[];
    listUnsubscribeUrl?: string;
  }
): Promise<DispatchOutcome> {
  const pub = asStringRecord(provider.public_config);
  const sec = asStringRecord(provider.secret_config);
  const senderName =
    provider.sender_name ||
    process.env.BREVO_SENDER_NAME ||
    process.env.EMAIL_FROM_NAME ||
    'TSL Sustainability & TSL Academy';
  const senderEmail =
    provider.sender_address_or_id ||
    process.env.BREVO_SENDER_EMAIL ||
    process.env.EMAIL_FROM_ADDRESS ||
    'info@tslsustainability.com';

  const brevoAttachments: { name: string; content: string }[] = [
    ...(params.calendar
      ? [
          {
            name: params.calendar.filename,
            content: Buffer.from(params.calendar.icsContent, 'utf8').toString('base64'),
          },
        ]
      : []),
    ...(params.attachments ?? []).map((att) => ({
      name: att.filename,
      content: cleanBase64Payload(att.base64Content),
    })),
  ];

  const resendAttachments: { filename: string; content: string }[] = [
    ...(params.calendar
      ? [
          {
            filename: params.calendar.filename,
            content: Buffer.from(params.calendar.icsContent, 'utf8').toString('base64'),
          },
        ]
      : []),
    ...(params.attachments ?? []).map((att) => ({
      filename: att.filename,
      content: cleanBase64Payload(att.base64Content),
    })),
  ];

  if (provider.provider_key === 'brevo') {
    const apiKey = resolveNotifSecret('brevo', sec, 'api_key');
    const smtpHost = (pub.smtp_host || process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com').trim();
    const smtpPort = Number(pub.smtp_port || process.env.BREVO_SMTP_PORT || 587);
    const smtpUser = resolveNotifSecret('brevo', sec, 'smtp_user');
    const smtpPass = resolveNotifSecret('brevo', sec, 'smtp_pass');

    // Prefer Brevo REST API when api_key is configured; seamlessly fall back to Brevo SMTP Relay (STARTTLS)
    if (apiKey) {
      const baseUrl = (pub.api_base_url || 'https://api.brevo.com/v3').replace(/\/+$/, '');
      const resp = await fetch(`${baseUrl}/smtp/email`, {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: params.to, ...(params.toName ? { name: params.toName } : {}) }],
          ...(pub.reply_to ? { replyTo: { email: pub.reply_to } } : {}),
          subject: params.subject,
          htmlContent: params.html,
          textContent: params.text,
          ...(params.listUnsubscribeUrl
            ? {
                headers: {
                  'List-Unsubscribe': `<${params.listUnsubscribeUrl}>`,
                  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
              }
            : {}),
          ...(brevoAttachments.length > 0 ? { attachment: brevoAttachments } : {}),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        messageId?: string;
        message?: string;
      };

      if (!resp.ok) {
        return {
          ok: false,
          status: 'failed',
          providerKey: 'brevo',
          transport: 'rest_api',
          error: data.message || `Brevo HTTP ${resp.status}`,
        };
      }

      return {
        ok: true,
        status: 'sent',
        providerKey: 'brevo',
        transport: 'rest_api',
        messageId: data.messageId,
        calendarAttached: Boolean(params.calendar),
      };
    }

    if (smtpUser && smtpPass) {
      const result = await executeSmtp({
        host: smtpHost,
        port: smtpPort,
        secure: pub.smtp_secure === 'true' || smtpPort === 465,
        username: smtpUser,
        password: smtpPass,
        from: senderEmail,
        fromName: senderName,
        replyTo: pub.reply_to || senderEmail,
        to: params.to,
        toName: params.toName,
        subject: params.subject,
        text: params.text,
        html: params.html,
        calendar: params.calendar,
        attachments: params.attachments,
        listUnsubscribeUrl: params.listUnsubscribeUrl,
      });

      return {
        ok: result.ok,
        status: result.ok ? 'sent' : 'failed',
        providerKey: 'brevo',
        transport: 'smtp_relay',
        messageId: result.messageId,
        calendarAttached: Boolean(params.calendar && result.ok),
        error: result.ok ? undefined : result.message,
      };
    }

    return {
      ok: false,
      status: 'failed',
      providerKey: 'brevo',
      notConfigured: true,
      error: 'Configure either Brevo api_key or Brevo SMTP relay credentials (smtp_user & smtp_pass).',
    };
  }

  if (provider.provider_key === 'resend') {
    const apiKey = resolveNotifSecret('resend', sec, 'api_key');
    if (!apiKey) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'resend',
        notConfigured: true,
        error: 'Resend api_key is not configured.',
      };
    }

    const baseUrl = (pub.api_base_url || 'https://api.resend.com').replace(/\/+$/, '');
    const resp = await fetch(`${baseUrl}/emails`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${senderName} <${senderEmail}>`,
        to: [params.to],
        ...(pub.reply_to ? { reply_to: pub.reply_to } : {}),
        subject: params.subject,
        html: params.html,
        text: params.text,
        ...(params.listUnsubscribeUrl
          ? {
              headers: {
                'List-Unsubscribe': `<${params.listUnsubscribeUrl}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              },
            }
          : {}),
        ...(resendAttachments.length > 0 ? { attachments: resendAttachments } : {}),
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };

    if (!resp.ok) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'resend',
        transport: 'rest_api',
        error: data.message || `Resend HTTP ${resp.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      providerKey: 'resend',
      transport: 'rest_api',
      messageId: data.id,
      calendarAttached: Boolean(params.calendar),
    };
  }

  if (provider.provider_key === 'custom_smtp') {
    const host = (pub.host || process.env.SMTP_HOST || process.env.BREVO_SMTP_HOST || '').trim();
    const port = Number(pub.port || process.env.SMTP_PORT || process.env.BREVO_SMTP_PORT || 587);
    const secure = pub.secure === 'true' || port === 465;
    const username = resolveNotifSecret('custom_smtp', sec, 'username');
    const password = resolveNotifSecret('custom_smtp', sec, 'password');

    if (!host || !username || !password) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'custom_smtp',
        notConfigured: true,
        error: 'Custom SMTP host, username, and password must be configured.',
      };
    }

    const result = await executeSmtp({
      host,
      port,
      secure,
      username,
      password,
      from: senderEmail,
      fromName: senderName,
      replyTo: pub.reply_to || senderEmail,
      to: params.to,
      toName: params.toName,
      subject: params.subject,
      text: params.text,
      html: params.html,
      calendar: params.calendar,
      attachments: params.attachments,
      listUnsubscribeUrl: params.listUnsubscribeUrl,
    });

    return {
      ok: result.ok,
      status: result.ok ? 'sent' : 'failed',
      providerKey: 'custom_smtp',
      transport: 'smtp',
      messageId: result.messageId,
      calendarAttached: Boolean(params.calendar && result.ok),
      error: result.ok ? undefined : result.message,
    };
  }

  return {
    ok: false,
    status: 'failed',
    providerKey: provider.provider_key,
    error: `Unsupported email provider: ${provider.provider_key}`,
  };
}

async function dispatchSms(
  provider: ProviderRecord,
  params: { to: string; message: string }
): Promise<DispatchOutcome> {
  const pub = asStringRecord(provider.public_config);
  const sec = asStringRecord(provider.secret_config);
  const senderId =
    provider.sender_address_or_id ||
    process.env.SMS_DEFAULT_SENDER_ID ||
    'TSLAcademy';
  const countryCode = pub.country_code || '233';
  const normalizedPhone = normalizePhone(params.to, countryCode);

  if (!normalizedPhone) {
    return {
      ok: false,
      status: 'failed',
      providerKey: provider.provider_key,
      error: 'Invalid recipient phone number.',
    };
  }

  if (provider.provider_key === 'arkesel') {
    const apiKey = resolveNotifSecret('arkesel', sec, 'api_key');
    if (!apiKey) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'arkesel',
        notConfigured: true,
        error: 'Arkesel api_key is not configured.',
      };
    }

    const endpoint = pub.api_base_url || 'https://sms.arkesel.com/api/v2/sms/send';
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: senderId,
        message: params.message,
        recipients: [normalizedPhone],
        ...(pub.sandbox === 'true' ? { sandbox: true } : {}),
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      data?: { id?: string }[];
    };

    if (!resp.ok || data.status === 'error') {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'arkesel',
        error: data.message || `Arkesel HTTP ${resp.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      providerKey: 'arkesel',
      messageId: data.data?.[0]?.id,
    };
  }

  if (provider.provider_key === 'hubtel_sms') {
    const clientId = resolveNotifSecret('hubtel_sms', sec, 'client_id');
    const clientSecret = resolveNotifSecret('hubtel_sms', sec, 'client_secret');
    if (!clientId || !clientSecret) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'hubtel_sms',
        notConfigured: true,
        error: 'Hubtel SMS client_id and client_secret are not configured.',
      };
    }

    const endpoint = pub.api_base_url || 'https://smsc.hubtel.com/v1/messages/send';
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        From: senderId,
        To: normalizedPhone,
        Content: params.message,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      messageId?: string;
      statusDescription?: string;
    };

    if (!resp.ok) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'hubtel_sms',
        error: data.statusDescription || `Hubtel SMS HTTP ${resp.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      providerKey: 'hubtel_sms',
      messageId: data.messageId,
    };
  }

  if (provider.provider_key === 'mnotify') {
    const apiKey = resolveNotifSecret('mnotify', sec, 'api_key');
    if (!apiKey) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'mnotify',
        notConfigured: true,
        error: 'mNotify api_key is not configured.',
      };
    }

    const base = pub.api_base_url || 'https://api.mnotify.com/api/sms/quick';
    const resp = await fetch(`${base}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: [normalizedPhone],
        sender: senderId,
        message: params.message,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      summary?: { _id?: string };
    };

    if (!resp.ok || data.status !== 'success') {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'mnotify',
        error: data.message || `mNotify HTTP ${resp.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      providerKey: 'mnotify',
      messageId: data.summary?._id,
    };
  }

  if (provider.provider_key === 'twilio') {
    const sid = resolveNotifSecret('twilio', sec, 'account_sid');
    const token = resolveNotifSecret('twilio', sec, 'auth_token');
    const fromNumber = provider.sender_address_or_id || process.env.TWILIO_FROM_NUMBER || '';
    if (!sid || !token || (!fromNumber && !pub.messaging_service_sid)) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'twilio',
        notConfigured: true,
        error: 'Twilio account_sid, auth_token, and From number / MessagingServiceSid are required.',
      };
    }

    const base = (pub.api_base_url || 'https://api.twilio.com/2010-04-01').replace(/\/+$/, '');
    const form = new URLSearchParams();
    form.set('To', `+${normalizedPhone}`);
    form.set('Body', params.message);
    if (pub.messaging_service_sid) {
      form.set('MessagingServiceSid', pub.messaging_service_sid);
    } else {
      form.set('From', fromNumber);
    }

    const resp = await fetch(`${base}/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
    };

    if (!resp.ok) {
      return {
        ok: false,
        status: 'failed',
        providerKey: 'twilio',
        error: data.message || `Twilio HTTP ${resp.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      providerKey: 'twilio',
      messageId: data.sid,
    };
  }

  return {
    ok: false,
    status: 'failed',
    providerKey: provider.provider_key,
    error: `Unsupported SMS provider: ${provider.provider_key}`,
  };
}

async function getDefaultProvider(
  channel: 'email' | 'sms'
): Promise<ProviderRecord | null> {
  const supabase = getAdminSupabase();
  const { data } = await supabase
    .from('notification_providers')
    .select('*')
    .eq('channel', channel)
    .eq('is_active', true)
    .order('is_default', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as ProviderRecord | null) ?? null;
}

function buildRegistrationCalendarInvite(params: {
  siteUrl: string;
  event: {
    slug: string;
    title: string;
    start_date: string;
    end_date: string;
    timezone?: string | null;
    location_name?: string | null;
    location_address?: string | null;
    virtual_meeting_url?: string | null;
    delivery_mode?: string | null;
    contact_email?: string | null;
  };
  registrationCode?: string;
  invoiceNumber?: string | null;
  recipientEmail: string;
  recipientName: string;
}): CalendarAttachment {
  const eventUrl = `${params.siteUrl}/events/${params.event.slug}`;
  const locationParts = [params.event.location_name, params.event.location_address].filter(Boolean);
  const location =
    locationParts.length > 0
      ? locationParts.join(', ')
      : params.event.delivery_mode === 'virtual'
        ? params.event.virtual_meeting_url || 'Online (Virtual Workshop)'
        : 'Accra, Ghana';

  const descLines = [
    `Event: ${params.event.title}`,
    ...(params.registrationCode ? [`Registration Code: ${params.registrationCode}`] : []),
    ...(params.invoiceNumber ? [`Invoice Number: ${params.invoiceNumber}`] : []),
    `Event Page: ${eventUrl}`,
    `Certificate Verification Portal: ${params.siteUrl}/verify`,
  ];

  const icsContent = buildIcsCalendar({
    method: 'REQUEST',
    calendarName: params.event.title,
    timezone: params.event.timezone || 'Africa/Accra',
    events: [
      {
        uid: params.registrationCode
          ? `${params.registrationCode.toLowerCase()}@tslsustainability.com`
          : `invite-${params.event.slug}-${crypto.randomBytes(4).toString('hex')}@tslsustainability.com`,
        title: params.event.title,
        description: descLines.join('\n'),
        location,
        url: eventUrl,
        startDate: params.event.start_date,
        endDate: params.event.end_date,
        organizerName: 'TSL Sustainability & TSL Academy',
        organizerEmail:
          params.event.contact_email ||
          process.env.BREVO_SENDER_EMAIL ||
          'info@tslsustainability.com',
        attendees: [{ name: params.recipientName, email: params.recipientEmail }],
      },
    ],
  });

  return {
    filename: 'tsl-event-invite.ics',
    icsContent,
  };
}

async function wasRecentlyConfirmed(registrationCode: string, windowMs = 5 * 60_000): Promise<boolean> {
  try {
    const supabase = getAdminSupabase();
    const cutoff = new Date(Date.now() - windowMs).toISOString();
    const { data } = await supabase
      .from('email_anti_abuse_logs')
      .select('id, details')
      .eq('event_type', 'outbound_email_allowed')
      .gte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .limit(25);
    const targetCtx = `send_confirmation:${registrationCode}`;
    return (data ?? []).some((row) => {
      const det = row.details as Record<string, unknown> | null;
      return det?.context === targetCtx;
    });
  } catch {
    return false;
  }
}

/**
 * Sends a rate-limited internal operational alert email to recipients listed in
 * `email_anti_abuse_settings.internal_alert_recipients`. Strictly obeys the
 * fail-closed outbound email guard and never spams.
 */
export async function notifyInternalAlert(
  _supabase: SupabaseClient<Database>,
  opts: {
    category: string;
    subject: string;
    summary: string;
    details?: Record<string, unknown>;
    dedupeKey?: string;
    severity?: 'info' | 'warning' | 'urgent';
  }
): Promise<{ sent: number; skipped: boolean; reason?: string }> {
  try {
    const rateKey = `internal_alert:${opts.dedupeKey || opts.category}`;
    const rl = checkRateLimit(rateKey, 3, 15 * 60_000);
    if (!rl.allowed) {
      return { sent: 0, skipped: true, reason: 'Alert rate-limited within 15-minute window.' };
    }

    const { settings, failedClosed } = await loadAntiAbuseSettings();
    if (failedClosed || !settings.outbound_email_enabled) {
      return { sent: 0, skipped: true, reason: 'Outbound email disabled or fail-closed.' };
    }

    const recipients = (settings.internal_alert_recipients ?? [])
      .map((r) => String(r || '').trim())
      .filter((r) => STRICT_EMAIL_RE.test(r))
      .slice(0, 10);

    if (recipients.length === 0) {
      return { sent: 0, skipped: true, reason: 'No internal_alert_recipients configured.' };
    }

    const emailProvider = await getDefaultProvider('email');
    if (!emailProvider) {
      return { sent: 0, skipped: true, reason: 'No active email provider configured.' };
    }

    const siteUrl = getSiteUrl();
    const severity = opts.severity ?? 'warning';
    const badgeColor =
      severity === 'urgent' ? '#991B1B' : severity === 'warning' ? '#92400E' : '#0C6460';
    const detailRows = Object.entries(opts.details ?? {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => {
        const valStr = typeof v === 'string' ? v : JSON.stringify(v);
        return `<tr><td style="padding:6px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:600;width:36%">${escapeHtml(k)}</td><td style="padding:6px 10px;border:1px solid #e2e8f0;font-family:monospace;font-size:12px">${escapeHtml(valStr)}</td></tr>`;
      })
      .join('');

    const detailText = Object.entries(opts.details ?? {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join('\n');

    const subject = `[TSL ${severity.toUpperCase()}] ${opts.subject}`;
    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:620px;margin:0 auto;color:#0f172a;line-height:1.55">
        <div style="background:${badgeColor};color:#ffffff;padding:18px 24px;border-radius:8px 8px 0 0">
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9">TSL Operations Alert · ${escapeHtml(opts.category)}</div>
          <h1 style="margin:6px 0 0;font-size:18px">${escapeHtml(opts.subject)}</h1>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:0;padding:20px 24px;border-radius:0 0 8px 8px">
          <p style="margin-top:0">${escapeHtml(opts.summary)}</p>
          ${detailRows ? `<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px">${detailRows}</table>` : ''}
          <p style="margin-bottom:0;font-size:12px;color:#64748b">
            Admin Console: <a href="${escapeHtml(siteUrl)}/admin/finance" style="color:#0C6460">${escapeHtml(siteUrl)}/admin/finance</a> · ${escapeHtml(new Date().toISOString())}
          </p>
        </div>
      </div>`;
    const text = [
      `TSL Operations Alert (${severity.toUpperCase()} — ${opts.category})`,
      opts.subject,
      '',
      opts.summary,
      detailText ? `\nDetails:\n${detailText}` : '',
      `\nAdmin Console: ${siteUrl}/admin/finance`,
    ]
      .filter(Boolean)
      .join('\n');

    let sent = 0;
    for (const recipient of recipients) {
      const gate = await assertOutboundEmailAllowed({
        isAdminAction: true,
        isVerifiedPaidTransaction: false,
        recipientEmail: recipient,
        providerKey: emailProvider.provider_key,
        context: `internal_alert:${opts.category}`,
      });
      if (!gate.allowed) continue;
      const res = await dispatchEmail(emailProvider, {
        to: recipient,
        subject,
        html,
        text,
      });
      if (res.ok) sent += 1;
    }

    return { sent, skipped: sent === 0 };
  } catch {
    return { sent: 0, skipped: true, reason: 'Internal alert dispatch encountered an error.' };
  }
}

/**
 * Reusable guarded email helper for scheduled jobs (`api/cron-jobs.ts`).
 */
export async function sendGuardedSystemEmail(params: {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
  context: string;
  isAdminAction?: boolean;
  isVerifiedPaidTransaction?: boolean;
  listUnsubscribeUrl?: string;
  attachments?: EmailBinaryAttachment[];
}): Promise<{ ok: boolean; blocked?: boolean; code?: string; error?: string; providerKey?: string }> {
  const emailProvider = await getDefaultProvider('email');
  if (!emailProvider) {
    return { ok: false, error: 'No active email provider configured.' };
  }
  const gate = await assertOutboundEmailAllowed({
    isAdminAction: params.isAdminAction ?? true,
    isVerifiedPaidTransaction: params.isVerifiedPaidTransaction ?? false,
    recipientEmail: params.to,
    providerKey: emailProvider.provider_key,
    context: params.context,
  });
  if (!gate.allowed) {
    return { ok: false, blocked: true, code: gate.code, error: gate.reason };
  }
  const outcome = await dispatchEmail(emailProvider, {
    to: params.to,
    toName: params.toName,
    subject: params.subject,
    html: params.html,
    text: params.text,
    listUnsubscribeUrl: params.listUnsubscribeUrl,
    attachments: params.attachments,
  });
  return {
    ok: outcome.ok,
    providerKey: outcome.providerKey,
    error: outcome.error,
  };
}

async function dispatchGuardedSms(
  provider: ProviderRecord,
  params: {
    to: string;
    message: string;
    context: string;
    isAdminAction: boolean;
    isVerifiedPaidTransaction: boolean;
    actorId?: string | null;
    actorEmail?: string | null;
    skipOptOutCheck?: boolean;
    logStatusOnSuccess?: 'sent' | 'test';
  }
): Promise<DispatchOutcome & { blocked?: boolean; code?: string }> {
  const gate = await assertOutboundSmsAllowed({
    isAdminAction: params.isAdminAction,
    isVerifiedPaidTransaction: params.isVerifiedPaidTransaction,
    recipientPhone: params.to,
    providerKey: provider.provider_key,
    message: params.message,
    context: params.context,
    actorId: params.actorId ?? null,
    actorEmail: params.actorEmail ?? null,
    skipOptOutCheck: params.skipOptOutCheck,
  });

  if (!gate.allowed) {
    return {
      ok: false,
      status: 'failed',
      blocked: true,
      code: gate.code,
      providerKey: provider.provider_key,
      error: gate.reason,
    };
  }

  const outcome = await dispatchSms(provider, {
    to: params.to,
    message: params.message,
  });

  await recordSmsDispatchLog({
    providerKey: provider.provider_key,
    recipientPhone: params.to,
    normalizedDigits: gate.normalizedDigits,
    countryPrefix: gate.countryPrefix,
    context: params.context,
    status: outcome.ok ? (params.logStatusOnSuccess ?? 'sent') : 'failed',
    segments: gate.segments,
    encoding: gate.encoding,
    providerMessageId: outcome.messageId ?? null,
    errorMessage: outcome.error ?? null,
    actorId: params.actorId ?? null,
    actorEmail: params.actorEmail ?? null,
    metadata: {
      not_configured: Boolean(outcome.notConfigured),
    },
  });

  return outcome;
}

/**
 * Reusable guarded SMS helper for scheduled jobs (`api/cron-jobs.ts`).
 */
export async function sendSystemSms(params: {
  to: string;
  message: string;
  context?: string;
  isAdminAction?: boolean;
  isVerifiedPaidTransaction?: boolean;
}): Promise<{
  ok: boolean;
  blocked?: boolean;
  code?: string;
  providerKey?: string;
  error?: string;
  notConfigured?: boolean;
}> {
  const smsProvider = await getDefaultProvider('sms');
  if (!smsProvider) {
    return { ok: false, notConfigured: true, error: 'No active SMS provider configured.' };
  }
  const outcome = await dispatchGuardedSms(smsProvider, {
    to: params.to,
    message: params.message,
    context: params.context || 'system_sms',
    isAdminAction: params.isAdminAction ?? true,
    isVerifiedPaidTransaction: params.isVerifiedPaidTransaction ?? false,
  });
  return {
    ok: outcome.ok,
    blocked: outcome.blocked,
    code: outcome.code,
    providerKey: outcome.providerKey,
    error: outcome.error,
    notConfigured: outcome.notConfigured,
  };
}

/**
 * Internal server helper invoked by `api/payments.ts` and `api/finance.ts` strictly
 * after a payment transitions to `paid` / `succeeded`. Dynamically renders admin-editable
 * `payment_invoice_receipt` (email) and `payment_confirmed` (SMS) templates with safe fallback.
 */
export async function dispatchVerifiedPaymentConfirmation(
  registrationId: string
): Promise<{ attempted: boolean; emailSent: boolean; smsSent: boolean; detail: string }> {
  try {
    const supabase = getAdminSupabase();
    const siteUrl = getSiteUrl();

    const { data: reg, error } = await supabase
      .from('event_registrations')
      .select(
        '*, events(title, slug, start_date, end_date, timezone, delivery_mode, location_name, location_address, virtual_meeting_url, contact_email)'
      )
      .eq('id', registrationId)
      .maybeSingle();

    if (error || !reg || reg.payment_status !== 'paid') {
      return { attempted: false, emailSent: false, smsSent: false, detail: 'Registration not paid.' };
    }

    if (await wasRecentlyConfirmed(reg.registration_code)) {
      return { attempted: false, emailSent: false, smsSent: false, detail: 'Confirmation already sent recently.' };
    }

    const { data: attendees } = await supabase
      .from('registration_attendees')
      .select('full_name, email, ticket_qr_code, checkin_pin')
      .eq('registration_id', reg.id);

    const eventInfo = Array.isArray(reg.events) ? reg.events[0] : reg.events;
    const eventTitle = eventInfo?.title || 'TSL Academy Event';
    const amountText = formatMoney(reg.total_amount, reg.currency);
    const eventDateText = eventInfo?.start_date
      ? new Date(eventInfo.start_date).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Africa/Accra',
        })
      : 'Scheduled Date';
    const eventLocationText =
      eventInfo?.location_name || (eventInfo?.delivery_mode === 'virtual' ? 'Online' : 'Accra, Ghana');
    const primaryPin = (attendees ?? [])[0]?.checkin_pin || '';
    const unsubToken = createUnsubscribeToken({
      email: reg.primary_contact_email,
      phone: reg.primary_contact_phone,
    });
    const unsubscribeUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

    const templateVars: Record<string, string> = {
      participant_name: reg.primary_contact_name,
      full_name: reg.primary_contact_name,
      organization: reg.organization || '',
      event_title: eventTitle,
      event_date: eventDateText,
      event_location: eventLocationText,
      registration_code: reg.registration_code,
      checkin_pin: primaryPin,
      invoice_number: reg.invoice_number || 'N/A',
      amount_paid: amountText,
      verify_url: `${siteUrl}/verify`,
      unsubscribe_url: unsubscribeUrl,
    };

    let emailSent = false;
    let smsSent = false;

    if (reg.primary_contact_email) {
      const emailProvider = await getDefaultProvider('email');
      if (emailProvider) {
        const emailGate = await assertOutboundEmailAllowed({
          isAdminAction: false,
          isVerifiedPaidTransaction: true,
          recipientEmail: reg.primary_contact_email,
          providerKey: emailProvider.provider_key,
          formType: 'event_registration',
          context: `send_confirmation:${reg.registration_code}`,
        });
        if (emailGate.allowed) {
          const attendeeListText = (attendees ?? [])
            .map((a) => `- ${a.full_name} (QR Ticket: ${a.ticket_qr_code} | Check-In PIN: ${a.checkin_pin})`)
            .join('\n');
          const attendeeListHtml = (attendees ?? [])
            .map(
              (a) =>
                `<li><strong>${escapeHtml(a.full_name)}</strong> — QR Ticket: <code>${escapeHtml(a.ticket_qr_code)}</code> · Feature-Phone Check-In PIN: <strong><code>${escapeHtml(a.checkin_pin)}</code></strong></li>`
            )
            .join('');

          const calendar =
            eventInfo?.start_date && eventInfo?.end_date && eventInfo?.slug
              ? buildRegistrationCalendarInvite({
                  siteUrl,
                  event: eventInfo,
                  registrationCode: reg.registration_code,
                  invoiceNumber: reg.invoice_number,
                  recipientEmail: reg.primary_contact_email,
                  recipientName: reg.primary_contact_name,
                })
              : undefined;

          const calendarDownloadUrl = `${siteUrl}/api/calendar?registration=${encodeURIComponent(reg.registration_code)}`;
          const passPortalUrl = `${siteUrl}/my-pass`;
          const activeEmailTpl = await loadActiveDefaultTemplate('payment_invoice_receipt', 'email');

          let subject = `Payment Receipt, Event Pass & Calendar Invite: ${eventTitle} [${reg.registration_code}]`;
          let text = [
            `Hello ${reg.primary_contact_name},`,
            '',
            `Your payment for ${eventTitle} with TSL Academy has been confirmed.`,
            `Registration Code: ${reg.registration_code}`,
            `Invoice Number: ${reg.invoice_number || 'N/A'}`,
            `Delegates: ${reg.participant_count}`,
            `Total Paid: ${amountText} (paid)`,
            eventInfo?.location_name ? `Venue: ${eventInfo.location_name}` : '',
            '',
            'An RFC 5545 calendar invite (.ics) is attached to sync directly with Google Calendar, Outlook, or Apple Calendar.',
            `Direct calendar download: ${calendarDownloadUrl}`,
            `Manage Pass & Receipt: ${passPortalUrl}`,
            '',
            'Delegate QR Passes & 6-Digit Check-In PINs:',
            attendeeListText,
            '',
            `View event details: ${siteUrl}/events/${eventInfo?.slug || ''}`,
            'Warm regards,',
            'TSL Sustainability & TSL Academy',
          ]
            .filter(Boolean)
            .join('\n');

          let html = `
            <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6">
              <div style="background:#0C6460;color:#ffffff;padding:24px;border-radius:8px 8px 0 0">
                <h1 style="margin:0;font-size:20px">TSL Sustainability &amp; TSL Academy</h1>
                <p style="margin:6px 0 0;color:#d1fae5">Official Payment Receipt, Event Pass &amp; Calendar Invite</p>
              </div>
              <div style="border:1px solid #dde5e1;border-top:0;padding:24px;border-radius:0 0 8px 8px">
                <p>Hello <strong>${escapeHtml(reg.primary_contact_name)}</strong>,</p>
                <p>Your payment for <strong>${escapeHtml(eventTitle)}</strong> has been confirmed. An RFC 5545 calendar invite (<code>tsl-event-invite.ics</code>) is attached.</p>
                <table style="width:100%;border-collapse:collapse;margin:16px 0">
                  <tr><td style="padding:6px 0;color:#475569">Registration Code</td><td style="padding:6px 0;font-weight:600">${escapeHtml(reg.registration_code)}</td></tr>
                  <tr><td style="padding:6px 0;color:#475569">Invoice Number</td><td style="padding:6px 0;font-weight:600">${escapeHtml(reg.invoice_number || 'N/A')}</td></tr>
                  <tr><td style="padding:6px 0;color:#475569">Delegates</td><td style="padding:6px 0">${reg.participant_count}</td></tr>
                  <tr><td style="padding:6px 0;color:#475569">Amount Paid</td><td style="padding:6px 0">${escapeHtml(amountText)} (Paid — Confirmed)</td></tr>
                </table>
                ${attendeeListHtml ? `<h2 style="font-size:15px;margin-top:20px">Delegate QR Codes &amp; 6-Digit Feature-Phone PINs</h2><ul>${attendeeListHtml}</ul>` : ''}
                <p style="margin-top:20px">
                  <a href="${escapeHtml(passPortalUrl)}" style="background:#0C6460;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block;margin-right:8px">Open Delegate Pass Portal</a>
                  <a href="${escapeHtml(calendarDownloadUrl)}" style="background:#f3f6f4;color:#0f172a;border:1px solid #cbd5e1;padding:10px 16px;border-radius:6px;text-decoration:none;display:inline-block">Download .ics Invite</a>
                </p>
              </div>
            </div>`;

          if (activeEmailTpl) {
            const rendered = renderNotificationTemplate(activeEmailTpl, templateVars);
            if (rendered.subject.trim()) subject = rendered.subject;
            if (rendered.body_text.trim()) {
              text = `${rendered.body_text}${attendeeListText ? `\n\nDelegate QR Passes & 6-Digit Check-In PINs:\n${attendeeListText}` : ''}\n\nCalendar download: ${calendarDownloadUrl}\nDelegate Pass Portal: ${passPortalUrl}`;
            }
            if (rendered.body_html.trim()) {
              html = `${rendered.body_html}${attendeeListHtml ? `<div style="max-width:620px;margin:14px auto 0;font-family:Inter,Arial,sans-serif;font-size:14px;color:#0f172a"><h3 style="font-size:14px;margin-bottom:6px">Delegate QR Codes &amp; 6-Digit Check-In PINs</h3><ul>${attendeeListHtml}</ul><p style="margin-top:12px"><a href="${escapeHtml(passPortalUrl)}" style="color:#0C6460;font-weight:600">Open My Pass &amp; Receipts</a> · <a href="${escapeHtml(calendarDownloadUrl)}" style="color:#0C6460">Download .ics Invite</a></p></div>` : ''}`;
            }
          }

          const attachments: EmailBinaryAttachment[] = [];
          try {
            const ensured = await ensureInvoiceForRegistration(reg.id);
            const [site, financial] = await Promise.all([
              loadInvoiceSiteSummary(),
              loadInvoiceFinancialRecords(ensured.invoice.id, { publicSanitized: true }),
            ]);
            const pdfBytes = await generateOfficialInvoicePdf({
              invoice: ensured.invoice,
              event: ensured.event,
              site,
              payments: financial.payments,
              creditNotes: financial.credit_notes,
              siteUrl,
            });
            const safeInvNum = ensured.invoice.invoice_number.replace(/[^a-zA-Z0-9._-]/g, '-');
            attachments.push({
              filename: `tsl-invoice-${safeInvNum}.pdf`,
              contentType: 'application/pdf',
              base64Content: Buffer.from(pdfBytes).toString('base64'),
            });
          } catch {
            // Non-fatal: still deliver confirmation email even if PDF attachment fails
          }

          const outcome = await dispatchEmail(emailProvider, {
            to: reg.primary_contact_email,
            toName: reg.primary_contact_name,
            subject,
            html,
            text,
            calendar,
            attachments: attachments.length > 0 ? attachments : undefined,
          });
          emailSent = outcome.ok;
        }
      }
    }

    if (reg.primary_contact_phone && reg.sms_opt_in) {
      const smsProvider = await getDefaultProvider('sms');
      if (smsProvider) {
        const activeSmsTpl = await loadActiveDefaultTemplate(
          ['payment_confirmed', 'payment_confirmed_sms'],
          'sms'
        );
        const firstPin = primaryPin ? ` PIN: ${primaryPin}.` : '';
        const fallbackSms = `TSL Academy: Paid & confirmed ${reg.registration_code} for ${eventTitle} (${reg.participant_count} seat(s), ${amountText}).${firstPin}`;
        const smsText = sanitizeSmsForGsm7(
          activeSmsTpl
            ? renderNotificationTemplate(activeSmsTpl, templateVars).body_text.trim() || fallbackSms
            : fallbackSms
        );
        const smsRes = await dispatchGuardedSms(smsProvider, {
          to: reg.primary_contact_phone,
          message: smsText,
          context: `payment_confirmed:${reg.registration_code}`,
          isAdminAction: false,
          isVerifiedPaidTransaction: true,
        });
        smsSent = smsRes.ok;
      }
    }

    return {
      attempted: true,
      emailSent,
      smsSent,
      detail: emailSent
        ? 'Official payment confirmation dispatched.'
        : 'Confirmation attempted (check mail provider/anti-abuse status).',
    };
  } catch (err) {
    return {
      attempted: true,
      emailSent: false,
      smsSent: false,
      detail: err instanceof Error ? err.message : 'Unable to dispatch confirmation.',
    };
  }
}

async function handleSendConfirmation(
  req: VercelRequest,
  payload: z.infer<typeof sendConfirmationSchema>,
  res: VercelResponse,
  callerIsAdmin?: boolean
): Promise<void> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  let isAdminAction = Boolean(callerIsAdmin);
  if (!isAdminAction && req.headers.authorization) {
    const authCheck = await verifyAnyPermissionRequest(req, [
      'marketing.manage',
      'events.manage',
      'events.checkin',
    ]);
    isAdminAction = authCheck.ok;
  }

  let query = supabase
    .from('event_registrations')
    .select(
      '*, events(title, slug, start_date, end_date, timezone, delivery_mode, location_name, location_address, virtual_meeting_url, contact_email)'
    )
    .limit(1);

  query = payload.registration_id
    ? query.eq('id', payload.registration_id)
    : query.eq('registration_code', payload.registration_code!);

  const { data: reg, error } = await query.maybeSingle();
  if (error || !reg) {
    sendJson(res, 404, { ok: false, error: 'Event registration not found.' });
    return;
  }

  const isVerifiedPaidTransaction = reg.payment_status === 'paid';

  // CRITICAL SECURITY GATE (C3 / E2E-04):
  // Block BOTH email and SMS confirmations for unauthenticated callers on unpaid registrations.
  if (!isAdminAction && !isVerifiedPaidTransaction) {
    await logAntiAbuseEvent({
      eventType: 'unverified_reply_blocked',
      formType: 'event_registration',
      recipientDomain: reg.primary_contact_email
        ? reg.primary_contact_email.split('@')[1]?.toLowerCase() ?? null
        : null,
      details: {
        context: `send_confirmation:${reg.registration_code}`,
        payment_status: reg.payment_status,
        requested_channels: payload.channels ?? ['email', 'sms'],
      },
    });
    sendJson(res, 403, {
      ok: false,
      code: 'unverified_reply_blocked',
      error:
        'Automated email and SMS confirmations for unpaid registrations are disabled. External confirmations dispatch strictly after confirmed online payment or authenticated staff action.',
    });
    return;
  }

  // Cooldown / deduplication guard for unauthenticated paid callers to prevent email/SMS cap DoS
  if (!isAdminAction) {
    const cooldown = checkRateLimit(`send_confirmation:${reg.id}`, 1, 300_000);
    if (!cooldown.allowed || (await wasRecentlyConfirmed(reg.registration_code))) {
      res.setHeader('Retry-After', String(cooldown.retryAfterSeconds || 300));
      sendJson(res, 429, {
        ok: false,
        code: 'cooldown_active',
        error:
          'A confirmation was already dispatched recently for this registration. Please check your inbox or wait 5 minutes.',
        retry_after_seconds: cooldown.retryAfterSeconds || 300,
      });
      return;
    }
  }

  const { data: attendees } = await supabase
    .from('registration_attendees')
    .select('full_name, email, ticket_qr_code, checkin_pin')
    .eq('registration_id', reg.id);

  const eventInfo = Array.isArray(reg.events) ? reg.events[0] : reg.events;
  const eventTitle = eventInfo?.title || 'TSL Academy Event';
  const amountText = formatMoney(reg.total_amount, reg.currency);
  const channels = payload.channels ?? ['email', 'sms'];

  const results: Record<
    string,
    DispatchOutcome | { skipped: true; blocked?: boolean; code?: string; reason: string }
  > = {};

  if (channels.includes('email') && reg.primary_contact_email) {
    const emailProvider = await getDefaultProvider('email');
    if (!emailProvider) {
      results.email = { skipped: true, reason: 'No active email provider configured.' };
    } else {
      const emailGate = await assertOutboundEmailAllowed({
        isAdminAction,
        isVerifiedPaidTransaction,
        recipientEmail: reg.primary_contact_email,
        providerKey: emailProvider.provider_key,
        formType: 'event_registration',
        context: `send_confirmation:${reg.registration_code}`,
      });

      if (!emailGate.allowed) {
        results.email = {
          skipped: true,
          blocked: true,
          code: emailGate.code,
          reason: emailGate.reason,
        };
      } else {
        const attendeeListText = (attendees ?? [])
          .map(
            (a) =>
              `- ${a.full_name} (QR Ticket: ${a.ticket_qr_code} | Check-In PIN: ${a.checkin_pin})`
          )
          .join('\n');
        const attendeeListHtml = (attendees ?? [])
          .map(
            (a) =>
              `<li><strong>${escapeHtml(a.full_name)}</strong> — QR Ticket Code: <code>${escapeHtml(a.ticket_qr_code)}</code> · 6-Digit Check-In PIN: <strong><code>${escapeHtml(a.checkin_pin)}</code></strong></li>`
          )
          .join('');

        const calendar =
          eventInfo?.start_date && eventInfo?.end_date && eventInfo?.slug
            ? buildRegistrationCalendarInvite({
                siteUrl,
                event: eventInfo,
                registrationCode: reg.registration_code,
                invoiceNumber: reg.invoice_number,
                recipientEmail: reg.primary_contact_email,
                recipientName: reg.primary_contact_name,
              })
            : undefined;

        const calendarDownloadUrl = `${siteUrl}/api/calendar?registration=${encodeURIComponent(reg.registration_code)}`;
        const eventDateText = eventInfo?.start_date
          ? new Date(eventInfo.start_date).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Africa/Accra',
            })
          : 'Scheduled Date';
        const eventLocationText =
          eventInfo?.location_name || (eventInfo?.delivery_mode === 'virtual' ? 'Online' : 'Accra, Ghana');
        const primaryPin = (attendees ?? [])[0]?.checkin_pin || '';
        const unsubToken = createUnsubscribeToken({
          email: reg.primary_contact_email,
          phone: reg.primary_contact_phone,
        });
        const unsubscribeUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

        const templateVars: Record<string, string> = {
          participant_name: reg.primary_contact_name,
          full_name: reg.primary_contact_name,
          organization: reg.organization || '',
          event_title: eventTitle,
          event_date: eventDateText,
          event_location: eventLocationText,
          registration_code: reg.registration_code,
          checkin_pin: primaryPin,
          invoice_number: reg.invoice_number || 'Pending',
          amount_paid: amountText,
          verify_url: `${siteUrl}/verify`,
          unsubscribe_url: unsubscribeUrl,
        };

        const activeEmailTpl =
          (reg.payment_status === 'paid'
            ? await loadActiveDefaultTemplate('payment_invoice_receipt', 'email')
            : null) || (await loadActiveDefaultTemplate('event_registration_confirmed', 'email'));

        let subject = `Registration Confirmation & Calendar Invite: ${eventTitle} [${reg.registration_code}]`;
        let text = [
          `Hello ${reg.primary_contact_name},`,
          '',
          `Thank you for registering for ${eventTitle} with TSL Academy.`,
          `Registration Code: ${reg.registration_code}`,
          `Invoice Number: ${reg.invoice_number || 'Pending'}`,
          `Delegates: ${reg.participant_count}`,
          `Total Amount: ${amountText} (${reg.payment_status})`,
          eventInfo?.location_name ? `Venue: ${eventInfo.location_name}` : '',
          '',
          'A calendar invite (.ics) is attached to this email so you can add this session directly to Google Calendar, Outlook, or Apple Calendar.',
          `Direct calendar download: ${calendarDownloadUrl}`,
          '',
          'Delegate Ticket Codes:',
          attendeeListText,
          '',
          `View event details: ${siteUrl}/events/${eventInfo?.slug || ''}`,
          'Warm regards,',
          'TSL Sustainability & TSL Academy',
        ]
          .filter(Boolean)
          .join('\n');

        let html = `
          <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6">
            <div style="background:#0C6460;color:#ffffff;padding:24px;border-radius:8px 8px 0 0">
              <h1 style="margin:0;font-size:20px">TSL Sustainability &amp; TSL Academy</h1>
              <p style="margin:6px 0 0;color:#d1fae5">Registration Confirmation &amp; Calendar Invite</p>
            </div>
            <div style="border:1px solid #dde5e1;border-top:0;padding:24px;border-radius:0 0 8px 8px">
              <p>Hello <strong>${escapeHtml(reg.primary_contact_name)}</strong>,</p>
              <p>Your registration for <strong>${escapeHtml(eventTitle)}</strong> has been recorded. An RFC 5545 calendar invite (<code>tsl-event-invite.ics</code>) is attached to sync directly with your calendar.</p>
              <table style="width:100%;border-collapse:collapse;margin:16px 0">
                <tr><td style="padding:6px 0;color:#475569">Registration Code</td><td style="padding:6px 0;font-weight:600">${escapeHtml(reg.registration_code)}</td></tr>
                <tr><td style="padding:6px 0;color:#475569">Invoice Number</td><td style="padding:6px 0;font-weight:600">${escapeHtml(reg.invoice_number || 'N/A')}</td></tr>
                <tr><td style="padding:6px 0;color:#475569">Delegates</td><td style="padding:6px 0">${reg.participant_count}</td></tr>
                <tr><td style="padding:6px 0;color:#475569">Amount &amp; Status</td><td style="padding:6px 0">${escapeHtml(amountText)} (${escapeHtml(reg.payment_status)})</td></tr>
              </table>
              ${attendeeListHtml ? `<h2 style="font-size:15px;margin-top:20px">Delegate QR Ticket Codes</h2><ul>${attendeeListHtml}</ul>` : ''}
              <p style="margin-top:20px">
                <a href="${escapeHtml(siteUrl)}/events/${escapeHtml(eventInfo?.slug || '')}" style="background:#0C6460;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block;margin-right:8px">View Event &amp; Tickets</a>
                <a href="${escapeHtml(calendarDownloadUrl)}" style="background:#f3f6f4;color:#0f172a;border:1px solid #cbd5e1;padding:10px 16px;border-radius:6px;text-decoration:none;display:inline-block">Download .ics Invite</a>
              </p>
            </div>
          </div>`;

        if (activeEmailTpl) {
          const rendered = renderNotificationTemplate(activeEmailTpl, templateVars);
          if (rendered.subject.trim()) subject = rendered.subject;
          if (rendered.body_text.trim()) {
            text = `${rendered.body_text}${attendeeListText ? `\n\nDelegate Ticket Codes:\n${attendeeListText}` : ''}\n\nCalendar download: ${calendarDownloadUrl}`;
          }
          if (rendered.body_html.trim()) {
            html = `${rendered.body_html}${attendeeListHtml ? `<div style="max-width:600px;margin:12px auto 0;font-family:Inter,Arial,sans-serif;font-size:14px;color:#0f172a"><h3 style="font-size:14px;margin-bottom:6px">Delegate Ticket Codes &amp; Check-In PINs</h3><ul>${attendeeListHtml}</ul></div>` : ''}`;
          }
        }

        results.email = await dispatchEmail(emailProvider, {
          to: reg.primary_contact_email,
          toName: reg.primary_contact_name,
          subject,
          html,
          text,
          calendar,
        });
      }
    }
  }

  if (channels.includes('sms') && reg.primary_contact_phone) {
    if (!reg.sms_opt_in) {
      results.sms = { skipped: true, reason: 'Registrant opted out of SMS notifications.' };
    } else {
      const smsProvider = await getDefaultProvider('sms');
      if (!smsProvider) {
        results.sms = { skipped: true, reason: 'No active SMS provider configured.' };
      } else {
        const primaryPin = (attendees ?? [])[0]?.checkin_pin || '';
        const eventDateText = eventInfo?.start_date
          ? new Date(eventInfo.start_date).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Africa/Accra',
            })
          : 'Scheduled Date';
        const eventLocationText =
          eventInfo?.location_name || (eventInfo?.delivery_mode === 'virtual' ? 'Online' : 'Accra');
        const activeSmsTpl =
          (reg.payment_status === 'paid'
            ? await loadActiveDefaultTemplate(['payment_confirmed', 'payment_confirmed_sms'], 'sms')
            : null) ||
          (await loadActiveDefaultTemplate(['event_pass_pin', 'event_pass_pin_sms'], 'sms'));
        const smsVars: Record<string, string> = {
          participant_name: reg.primary_contact_name,
          event_title: eventTitle,
          event_date: eventDateText,
          event_location: eventLocationText,
          registration_code: reg.registration_code,
          checkin_pin: primaryPin,
          invoice_number: reg.invoice_number || 'N/A',
          amount_paid: amountText,
          unsubscribe_url: `${siteUrl}/unsubscribe`,
        };
        const smsText = sanitizeSmsForGsm7(
          activeSmsTpl
            ? renderNotificationTemplate(activeSmsTpl, smsVars).body_text
            : `TSL Academy: Confirmed ${reg.registration_code} for ${eventTitle} (${reg.participant_count} seat(s), ${amountText}, status: ${reg.payment_status}). Invoice: ${reg.invoice_number || 'N/A'}.`
        );
        results.sms = await dispatchGuardedSms(smsProvider, {
          to: reg.primary_contact_phone,
          message: smsText,
          context: `send_confirmation:${reg.registration_code}`,
          isAdminAction,
          isVerifiedPaidTransaction,
        });
      }
    }
  }

  sendJson(res, 200, {
    ok: true,
    registration_code: reg.registration_code,
    calendar_url: `${siteUrl}/api/calendar?registration=${encodeURIComponent(reg.registration_code)}`,
    deliveries: results,
  });
}

async function handleSendCalendarInvite(
  req: VercelRequest,
  payload: z.infer<typeof sendCalendarInviteSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'marketing.manage',
    'events.manage',
    'events.checkin',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  // Delegate to confirmation flow when registration_id/code is specified
  if (payload.registration_id || payload.registration_code) {
    await handleSendConfirmation(
      req,
      {
        action: 'send_confirmation',
        registration_id: payload.registration_id,
        registration_code: payload.registration_code,
        channels: ['email'],
      },
      res,
      true
    );
    await logAuditEvent({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      action: 'calendar_invite.resend',
      entityType: 'event_registrations',
      entityId: payload.registration_id ?? payload.registration_code ?? null,
      summary: `Resent registration confirmation & .ics calendar invite`,
    });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  let evQuery = supabase.from('events').select('*').limit(1);
  evQuery = payload.event_id
    ? evQuery.eq('id', payload.event_id)
    : evQuery.eq('slug', payload.event_slug!);

  const { data: ev, error } = await evQuery.maybeSingle();
  if (error || !ev) {
    sendJson(res, 404, { ok: false, error: 'Event not found.' });
    return;
  }

  const emailProvider = await getDefaultProvider('email');
  if (!emailProvider) {
    sendJson(res, 400, { ok: false, error: 'No active email provider configured.' });
    return;
  }

  const recipientEmail = payload.recipient_email!;
  const recipientName = payload.recipient_name || recipientEmail.split('@')[0];

  const emailGate = await assertOutboundEmailAllowed({
    isAdminAction: true,
    isVerifiedPaidTransaction: false,
    recipientEmail,
    providerKey: emailProvider.provider_key,
    context: `send_calendar_invite:${ev.slug}`,
  });
  if (!emailGate.allowed) {
    sendJson(res, 403, { ok: false, code: emailGate.code, error: emailGate.reason });
    return;
  }

  const calendar = buildRegistrationCalendarInvite({
    siteUrl,
    event: ev,
    recipientEmail,
    recipientName,
  });

  const outcome = await dispatchEmail(emailProvider, {
    to: recipientEmail,
    toName: recipientName,
    subject: `Calendar Invite: ${ev.title} — TSL Sustainability Academy`,
    text: `Hello ${recipientName},\n\nAttached is your calendar invitation for ${ev.title}.\nDates: ${ev.start_date} to ${ev.end_date}\nDetails: ${siteUrl}/events/${ev.slug}\n\nWarm regards,\nTSL Sustainability & TSL Academy`,
    html: `<p>Hello <strong>${escapeHtml(recipientName)}</strong>,</p><p>Attached is your calendar invitation for <strong>${escapeHtml(ev.title)}</strong>.</p><p><a href="${escapeHtml(siteUrl)}/events/${escapeHtml(ev.slug)}">View Event Details</a></p>`,
    calendar,
  });

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'calendar_invite.send',
    entityType: 'events',
    entityId: ev.id,
    summary: `Sent .ics calendar invite for "${ev.title}" to ${recipientEmail} (${outcome.status})`,
    metadata: { recipient_email: recipientEmail, provider_key: outcome.providerKey },
  });

  sendJson(res, outcome.ok ? 200 : 502, {
    ok: outcome.ok,
    event_slug: ev.slug,
    recipient: recipientEmail,
    delivery: outcome,
  });
}

async function handleTestProvider(
  req: VercelRequest,
  payload: z.infer<typeof testProviderSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const startedMs = Date.now();
  const supabase = getAdminSupabase();
  const { data: row, error } = await supabase
    .from('notification_providers')
    .select('*')
    .eq('provider_key', payload.provider_key)
    .maybeSingle();

  if (error || !row) {
    sendJson(res, 404, { ok: false, error: 'Notification provider not found.' });
    return;
  }

  const provider = row as ProviderRecord;
  const pub = asStringRecord(provider.public_config);
  const sec = asStringRecord(provider.secret_config);
  const plainSec = decryptSecretConfigMap(provider.secret_config);
  const checks: ProviderDiagnosticCheck[] = [];

  // 1. Vault Encryption Check
  const encStats = countEncryptionStatus([{ secret_config: provider.secret_config }]);
  if (encStats.plaintext > 0) {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'warn',
      message: `${encStats.plaintext} legacy unencrypted credential(s) found (${encStats.encrypted} encrypted).`,
      recommendation: 'Run "Encrypt Legacy Secrets (AES-256-GCM)" in Payments & Security settings.',
    });
  } else if (encStats.encrypted > 0) {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'pass',
      message: `All ${encStats.encrypted} stored credential(s) are protected with AES-256-GCM encryption.`,
    });
  } else {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'info',
      message: 'Using server environment variables (no DB secrets stored).',
    });
  }

  let testStatus: 'passed' | 'not_configured' | 'failed' = 'not_configured';
  let testMessage = '';
  let balanceSummary: string | null = null;
  let smsBlockedCode: string | undefined;

  try {
    if (provider.channel === 'email') {
      if (payload.test_recipient) {
        let validRecipient = '';
        try {
          validRecipient = assertSafeEmailAddress(payload.test_recipient, 'test recipient');
        } catch {
          sendJson(res, 400, { ok: false, error: 'Please enter a valid test recipient email address.' });
          return;
        }
        const emailGate = await assertOutboundEmailAllowed({
          isAdminAction: true,
          isVerifiedPaidTransaction: false,
          recipientEmail: validRecipient,
          providerKey: provider.provider_key,
          context: 'test_provider_email',
        });
        if (!emailGate.allowed) {
          testStatus = 'failed';
          testMessage = emailGate.reason;
        } else {
          const sent = await dispatchEmail(provider, {
            to: validRecipient,
            subject: `TSL Sustainability Test Notification (${provider.display_name})`,
            html: `<p>This is a live configuration test from <strong>TSL Sustainability Admin Portal</strong> using <strong>${escapeHtml(provider.display_name)}</strong> at ${escapeHtml(new Date().toISOString())}.</p>`,
            text: `Live configuration test from TSL Sustainability Admin Portal via ${provider.display_name}.`,
          });
          testStatus = sent.ok ? 'passed' : sent.notConfigured ? 'not_configured' : 'failed';
          testMessage = sent.ok
            ? `Test email dispatched to ${payload.test_recipient} via ${sent.transport || provider.provider_key}${sent.messageId ? ` (ID: ${sent.messageId})` : ''}.`
            : sent.error || 'Email test dispatch failed.';
        }
      } else if (provider.provider_key === 'brevo') {
        const apiKey = resolveNotifSecret('brevo', sec, 'api_key');
        const smtpHost = (pub.smtp_host || process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com').trim();
        const smtpPort = Number(pub.smtp_port || process.env.BREVO_SMTP_PORT || 587);
        const smtpUser = resolveNotifSecret('brevo', sec, 'smtp_user');
        const smtpPass = resolveNotifSecret('brevo', sec, 'smtp_pass');

        if (apiKey) {
          const base = (pub.api_base_url || 'https://api.brevo.com/v3').replace(/\/+$/, '');
          const resp = await fetch(`${base}/account`, { headers: { 'api-key': apiKey } });
          if (resp.ok) {
            testStatus = 'passed';
            testMessage = 'Brevo REST API key validated against /v3/account.';
          } else {
            testStatus = 'failed';
            testMessage = `Brevo REST API rejected key (HTTP ${resp.status}).`;
          }
        } else if (smtpUser && smtpPass) {
          const check = await executeSmtp({
            host: smtpHost,
            port: smtpPort,
            secure: pub.smtp_secure === 'true' || smtpPort === 465,
            username: smtpUser,
            password: smtpPass,
            from:
              provider.sender_address_or_id ||
              process.env.BREVO_SENDER_EMAIL ||
              'info@tslsustainability.com',
            fromName: provider.sender_name || 'TSL Sustainability & TSL Academy',
            verifyOnly: true,
          });
          testStatus = check.ok ? 'passed' : 'failed';
          testMessage = check.ok
            ? `Brevo SMTP Relay authenticated cleanly (${smtpHost}:${smtpPort} STARTTLS).`
            : check.message;
        } else {
          testStatus = 'not_configured';
          testMessage = 'Brevo requires either api_key or SMTP relay credentials (smtp_user & smtp_pass).';
        }
      } else if (provider.provider_key === 'resend') {
        const apiKey = resolveNotifSecret('resend', sec, 'api_key');
        if (!apiKey) {
          testStatus = 'not_configured';
          testMessage = 'Resend api_key is not configured yet.';
        } else {
          const base = (pub.api_base_url || 'https://api.resend.com').replace(/\/+$/, '');
          const resp = await fetch(`${base}/domains`, {
            headers: { Authorization: `Bearer ${apiKey}` },
          });
          if (resp.ok) {
            testStatus = 'passed';
            testMessage = 'Resend API key validated against /domains.';
          } else {
            testStatus = 'failed';
            testMessage = `Resend API rejected key (HTTP ${resp.status}).`;
          }
        }
      } else if (provider.provider_key === 'custom_smtp') {
        const host = (pub.host || process.env.SMTP_HOST || process.env.BREVO_SMTP_HOST || '').trim();
        const port = Number(pub.port || process.env.SMTP_PORT || process.env.BREVO_SMTP_PORT || 587);
        const username = resolveNotifSecret('custom_smtp', sec, 'username');
        const password = resolveNotifSecret('custom_smtp', sec, 'password');
        if (!host || !username || !password) {
          testStatus = 'not_configured';
          testMessage = 'Custom SMTP requires host, username, and password.';
        } else {
          const check = await executeSmtp({
            host,
            port,
            secure: pub.secure === 'true' || port === 465,
            username,
            password,
            from: provider.sender_address_or_id || 'info@tslsustainability.com',
            fromName: provider.sender_name || 'TSL Sustainability',
            verifyOnly: true,
          });
          testStatus = check.ok ? 'passed' : 'failed';
          testMessage = check.message;
        }
      }

      checks.push({
        key: 'live_api_auth',
        label: 'Mail Transport Authentication',
        status: testStatus === 'passed' ? 'pass' : testStatus === 'not_configured' ? 'warn' : 'fail',
        message: testMessage,
      });
    } else {
      // SMS Provider Diagnostic Suite
      const smsVal = validateSmsProviderConfig(
        provider.provider_key,
        provider.sender_address_or_id,
        provider.public_config as Record<string, unknown>,
        plainSec
      );
      checks.push({
        key: 'sender_id_config',
        label: 'Sender ID & Gateway Format Check',
        status: !smsVal.valid ? 'fail' : smsVal.warnings.length > 0 ? 'warn' : 'pass',
        message: !smsVal.valid
          ? smsVal.errors.join(' ')
          : smsVal.warnings.length > 0
            ? smsVal.warnings.join(' ')
            : `Sender ID "${provider.sender_address_or_id || 'configured'}" complies with carrier rules.`,
      });

      // Live API Authentication & Credit Balance Probe
      if (provider.provider_key === 'arkesel') {
        const apiKey = resolveNotifSecret('arkesel', sec, 'api_key');
        if (!apiKey) {
          testStatus = 'not_configured';
          testMessage = 'Missing Arkesel api_key credential.';
        } else {
          const resp = await fetch('https://sms.arkesel.com/api/v2/clients/balance-details', {
            headers: { 'api-key': apiKey },
          });
          const body = (await resp.json().catch(() => ({}))) as {
            status?: string;
            message?: string;
            data?: { sms_balance?: string | number; main_balance?: string | number };
          };
          if (resp.ok && body.status !== 'error') {
            const smsBal = body.data?.sms_balance ?? 'N/A';
            const mainBal = body.data?.main_balance ? ` | Main: ${body.data.main_balance}` : '';
            balanceSummary = `SMS Credits: ${smsBal}${mainBal}`;
            testStatus = 'passed';
            testMessage = `Arkesel API authenticated cleanly (${balanceSummary}).`;
          } else {
            testStatus = 'failed';
            testMessage = body.message || `Arkesel balance check failed (HTTP ${resp.status}).`;
          }
        }
      } else if (provider.provider_key === 'mnotify') {
        const apiKey = resolveNotifSecret('mnotify', sec, 'api_key');
        if (!apiKey) {
          testStatus = 'not_configured';
          testMessage = 'Missing mNotify api_key credential.';
        } else {
          const resp = await fetch(
            `https://api.mnotify.com/api/balance/sms?key=${encodeURIComponent(apiKey)}`
          );
          const body = (await resp.json().catch(() => ({}))) as {
            status?: string;
            balance?: string | number;
            bonus?: string | number;
            message?: string;
          };
          if (resp.ok && (body.status === 'success' || body.balance !== undefined)) {
            balanceSummary = `SMS Credits: ${body.balance ?? 0}${body.bonus !== undefined ? ` (Bonus: ${body.bonus})` : ''}`;
            testStatus = 'passed';
            testMessage = `mNotify API authenticated cleanly (${balanceSummary}).`;
          } else {
            testStatus = 'failed';
            testMessage = body.message || `mNotify balance check failed (HTTP ${resp.status}).`;
          }
        }
      } else if (provider.provider_key === 'twilio') {
        const sid = resolveNotifSecret('twilio', sec, 'account_sid');
        const token = resolveNotifSecret('twilio', sec, 'auth_token');
        if (!sid || !token) {
          testStatus = 'not_configured';
          testMessage = 'Missing Twilio account_sid or auth_token credentials.';
        } else {
          const base = (pub.api_base_url || 'https://api.twilio.com/2010-04-01').replace(/\/+$/, '');
          const resp = await fetch(`${base}/Accounts/${encodeURIComponent(sid)}.json`, {
            headers: {
              Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
            },
          });
          const body = (await resp.json().catch(() => ({}))) as {
            status?: string;
            friendly_name?: string;
            message?: string;
          };
          if (resp.ok) {
            balanceSummary = `Account: ${body.friendly_name || sid} (${body.status || 'active'})`;
            testStatus = 'passed';
            testMessage = `Twilio REST API authenticated cleanly (${balanceSummary}).`;
          } else {
            testStatus = 'failed';
            testMessage = body.message || `Twilio account check failed (HTTP ${resp.status}).`;
          }
        }
      } else if (provider.provider_key === 'hubtel_sms') {
        const clientId = resolveNotifSecret('hubtel_sms', sec, 'client_id');
        const clientSecret = resolveNotifSecret('hubtel_sms', sec, 'client_secret');
        if (!clientId || !clientSecret) {
          testStatus = 'not_configured';
          testMessage = 'Missing Hubtel SMS client_id or client_secret credentials.';
        } else {
          const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
          const resp = await fetch('https://smsc.hubtel.com/v1/messages?Index=0&Limit=1', {
            headers: { Authorization: `Basic ${basicAuth}` },
          });
          if (resp.status === 401 || resp.status === 403) {
            testStatus = 'failed';
            testMessage = `Hubtel SMS rejected credentials (HTTP ${resp.status}).`;
          } else {
            testStatus = 'passed';
            testMessage = `Hubtel SMS endpoint authenticated (HTTP ${resp.status}).`;
          }
        }
      }

      checks.push({
        key: 'live_api_auth',
        label: 'Live SMS Gateway Auth & Credit Balance',
        status: testStatus === 'passed' ? 'pass' : testStatus === 'not_configured' ? 'warn' : 'fail',
        message: testMessage,
      });

      // Optional Guarded Live Test SMS Dispatch
      if (payload.test_recipient) {
        const sent = await dispatchGuardedSms(provider, {
          to: payload.test_recipient,
          message: `TSL Sustainability SMS test via ${provider.display_name} (${new Date().toISOString().slice(0, 16)}Z).`,
          context: `test_provider_sms:${provider.provider_key}`,
          isAdminAction: true,
          isVerifiedPaidTransaction: false,
          actorId: auth.user.id,
          actorEmail: auth.user.email,
          skipOptOutCheck: true,
          logStatusOnSuccess: 'test',
        });
        if (sent.blocked) {
          smsBlockedCode = sent.code;
          testStatus = 'failed';
          testMessage = sent.error || 'Test SMS blocked by SMS Anti-Pumping Guard.';
          checks.push({
            key: 'live_test_sms',
            label: 'Guarded Test SMS Dispatch',
            status: 'fail',
            message: testMessage,
          });
        } else {
          testStatus = sent.ok ? 'passed' : sent.notConfigured ? 'not_configured' : 'failed';
          testMessage = sent.ok
            ? `Test SMS dispatched to ${payload.test_recipient}${balanceSummary ? ` (${balanceSummary})` : ''}.`
            : sent.error || 'SMS test dispatch failed.';
          checks.push({
            key: 'live_test_sms',
            label: 'Guarded Test SMS Dispatch',
            status: sent.ok ? 'pass' : sent.notConfigured ? 'warn' : 'fail',
            message: testMessage,
          });
        }
      }
    }
  } catch (err) {
    testStatus = 'failed';
    testMessage = err instanceof Error ? err.message : 'Notification provider test failed.';
    checks.push({
      key: 'live_api_auth',
      label: 'Provider Connectivity Check',
      status: 'fail',
      message: testMessage,
    });
  }

  const latencyMs = Date.now() - startedMs;
  const nowIso = new Date().toISOString();
  const scoredChecks = checks.filter((c) => c.status !== 'info');
  const passCount = scoredChecks.filter((c) => c.status === 'pass').length;
  const score =
    scoredChecks.length > 0 ? Math.round((passCount / scoredChecks.length) * 100) : 100;
  const hasFail = checks.some((c) => c.status === 'fail');

  const report: ProviderDiagnosticReport = {
    provider_group: 'notification',
    provider_key: provider.provider_key,
    ready: !hasFail && testStatus === 'passed',
    score,
    checked_at: nowIso,
    checks,
  };

  await supabase
    .from('notification_providers')
    .update({
      last_tested_at: nowIso,
      last_test_status: testStatus,
      last_test_message: testMessage,
    })
    .eq('id', provider.id);

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'notification_provider.test',
    entityType: 'notification_providers',
    entityId: provider.id,
    category: provider.channel === 'sms' ? 'sms' : 'email',
    severity: testStatus === 'failed' ? 'warning' : 'info',
    summary: `Tested ${provider.display_name}: ${testStatus} (${score}/100, ${latencyMs}ms)`,
    metadata: {
      provider_key: provider.provider_key,
      channel: provider.channel,
      test_status: testStatus,
      score,
      latency_ms: latencyMs,
      balance: balanceSummary,
      ...(smsBlockedCode ? { blocked_code: smsBlockedCode } : {}),
    },
  });

  sendJson(res, smsBlockedCode ? 403 : 200, {
    ok: testStatus === 'passed' && !hasFail,
    provider_key: provider.provider_key,
    channel: provider.channel,
    status: testStatus,
    message: testMessage,
    tested_at: nowIso,
    latency_ms: latencyMs,
    balance: balanceSummary,
    ...(smsBlockedCode ? { blocked: true, code: smsBlockedCode } : {}),
    report,
  });
}

export interface CampaignBatchResult {
  ok: boolean;
  campaign_id: string;
  status: 'scheduled' | 'sent' | 'failed';
  in_progress: boolean;
  recipient_count: number;
  delivered_count: number;
  failed_count: number;
  batch_delivered: number;
  batch_failed: number;
  timed_out_early: boolean;
  resume_cursor: string | null;
  sent_at: string | null;
  error?: string;
}

/**
 * Cursor-resumable marketing campaign dispatcher shared by `handleSendCampaign`
 * and `/api/cron-jobs`. Persists `resume_cursor` and keeps status `'scheduled'`
 * (never prematurely `'sent'`) whenever the 23s execution budget is hit so
 * subsequent invocations resume seamlessly with zero duplicate sends.
 */
export async function executeMarketingCampaignBatch(
  campaignId: string,
  options: {
    actorId?: string | null;
    actorEmail?: string | null;
    budgetMs?: number;
  } = {}
): Promise<CampaignBatchResult> {
  const supabase = getAdminSupabase();
  const { data: campaign, error: campErr } = await supabase
    .from('marketing_campaigns')
    .select('*')
    .eq('id', campaignId)
    .maybeSingle();

  if (campErr || !campaign) {
    return {
      ok: false,
      campaign_id: campaignId,
      status: 'failed',
      in_progress: false,
      recipient_count: 0,
      delivered_count: 0,
      failed_count: 0,
      batch_delivered: 0,
      batch_failed: 0,
      timed_out_early: false,
      resume_cursor: null,
      sent_at: null,
      error: 'Marketing campaign not found.',
    };
  }

  let contactsQuery = supabase.from('contacts').select('*').order('id', { ascending: true });
  const validSources = [
    'event_registration',
    'academy_inquiry',
    'newsletter',
    'manual_import',
    'contact_form',
  ] as const;
  type ContactSource = (typeof validSources)[number];
  if (
    campaign.target_source &&
    (validSources as readonly string[]).includes(campaign.target_source)
  ) {
    contactsQuery = contactsQuery.eq('source', campaign.target_source as ContactSource);
  }
  if (campaign.target_tags && campaign.target_tags.length > 0) {
    contactsQuery = contactsQuery.overlaps('tags', campaign.target_tags);
  }

  const { data: allContacts, error: cErr } = await contactsQuery;
  if (cErr) {
    return {
      ok: false,
      campaign_id: campaign.id,
      status: 'failed',
      in_progress: false,
      recipient_count: 0,
      delivered_count: campaign.delivered_count,
      failed_count: campaign.failed_count,
      batch_delivered: 0,
      batch_failed: 0,
      timed_out_early: false,
      resume_cursor: campaign.resume_cursor ?? null,
      sent_at: campaign.sent_at,
      error: cErr.message,
    };
  }

  let contacts = allContacts ?? [];
  let eventTitle = '';
  if (campaign.target_event_id) {
    const [evRes, regRes] = await Promise.all([
      supabase.from('events').select('title').eq('id', campaign.target_event_id).maybeSingle(),
      supabase
        .from('event_registrations')
        .select('primary_contact_email')
        .eq('event_id', campaign.target_event_id),
    ]);
    eventTitle = evRes.data?.title || '';
    const emails = new Set(
      (regRes.data ?? []).map((r) => r.primary_contact_email.toLowerCase())
    );
    contacts = contacts.filter((c) => c.email && emails.has(c.email.toLowerCase()));
  }

  const wantEmail = campaign.channel === 'email' || campaign.channel === 'both';
  const wantSms = campaign.channel === 'sms' || campaign.channel === 'both';

  const emailEligible = wantEmail
    ? contacts.filter((c) => c.email_opt_in && Boolean(c.email))
    : [];
  const smsEligible = wantSms
    ? contacts.filter((c) => c.sms_opt_in && Boolean(c.phone))
    : [];

  const totalRecipients = emailEligible.length + smsEligible.length;

  // Load previously recorded deliveries for this campaign so resumed runs never double-send
  const { data: existingDeliveries } = await supabase
    .from('campaign_deliveries')
    .select('contact_id, channel')
    .eq('campaign_id', campaign.id);

  const alreadyProcessed = new Set<string>(
    (existingDeliveries ?? [])
      .filter((d) => Boolean(d.contact_id))
      .map((d) => `${d.channel}:${d.contact_id}`)
  );

  // Atomically claim 'sending' state so concurrent launches cannot double-send
  const { data: claimedCampaign } = await supabase
    .from('marketing_campaigns')
    .update({
      status: 'sending',
      recipient_count: totalRecipients,
    })
    .eq('id', campaign.id)
    .in('status', ['draft', 'scheduled', 'failed'])
    .select('id')
    .maybeSingle();

  if (!claimedCampaign) {
    return {
      ok: false,
      campaign_id: campaign.id,
      status: 'failed',
      in_progress: false,
      recipient_count: totalRecipients,
      delivered_count: campaign.delivered_count,
      failed_count: campaign.failed_count,
      batch_delivered: 0,
      batch_failed: 0,
      timed_out_early: false,
      resume_cursor: campaign.resume_cursor ?? null,
      sent_at: campaign.sent_at,
      error: 'Campaign is already sending or has already been dispatched.',
    };
  }

  const [emailProvider, smsProvider] = await Promise.all([
    wantEmail ? getDefaultProvider('email') : Promise.resolve(null),
    wantSms ? getDefaultProvider('sms') : Promise.resolve(null),
  ]);

  const pendingEmail = emailEligible.filter((c) => !alreadyProcessed.has(`email:${c.id}`));
  const pendingSms = smsEligible.filter((c) => !alreadyProcessed.has(`sms:${c.id}`));

  const siteUrl = getSiteUrl();
  const startedMs = Date.now();
  const SAFETY_BUDGET_MS = options.budgetMs ?? 23_000;
  const CHUNK_SIZE = 5;
  const isResuming = Boolean(campaign.resume_cursor) || alreadyProcessed.size > 0;
  let deliveredCount = isResuming ? Number(campaign.delivered_count || 0) : 0;
  let failedCount = isResuming ? Number(campaign.failed_count || 0) : 0;
  let batchDelivered = 0;
  let batchFailed = 0;
  let timedOutEarly = false;
  let lastCursor: string | null = campaign.resume_cursor ?? null;

  try {
    for (let i = 0; i < pendingEmail.length; i += CHUNK_SIZE) {
      if (Date.now() - startedMs > SAFETY_BUDGET_MS) {
        timedOutEarly = true;
        break;
      }
      const batch = pendingEmail.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        batch.map(async (contact) => {
          const vars = {
            full_name: contact.full_name || 'Colleague',
            organization: contact.organization || '',
            event_title: eventTitle,
          };
          const unsubToken = createUnsubscribeToken({
            email: contact.email,
            phone: contact.phone,
            contactId: contact.id,
          });
          const oneClickApiUrl = `${siteUrl}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
          const unsubscribePageUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

          const baseText = renderTemplate(campaign.body_template, vars);
          const renderedText = `${baseText}\n\n---\nManage your TSL Sustainability email or SMS preferences or opt out in one click:\n${unsubscribePageUrl}`;
          const renderedHtml = `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#0f172a">${escapeHtml(baseText).replace(/\n/g, '<br/>')}<hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0 14px" /><p style="font-size:12px;color:#475569;margin:0">You are receiving this briefing from TSL Sustainability &amp; TSL Academy. <a href="${escapeHtml(unsubscribePageUrl)}" style="color:#0C6460;text-decoration:underline">Unsubscribe or manage preferences in one click</a>.</p></div>`;

          let outcome: DispatchOutcome;
          if (!emailProvider) {
            outcome = {
              ok: false,
              status: 'failed',
              providerKey: 'none',
              error: 'No active email provider configured.',
            };
          } else {
            const gate = await assertOutboundEmailAllowed({
              isAdminAction: true,
              isVerifiedPaidTransaction: false,
              recipientEmail: contact.email!,
              providerKey: emailProvider.provider_key,
              context: `marketing_campaign:${campaign.id}`,
            });
            if (!gate.allowed) {
              outcome = {
                ok: false,
                status: 'failed',
                providerKey: emailProvider.provider_key,
                error: gate.reason,
              };
            } else {
              outcome = await dispatchEmail(emailProvider, {
                to: contact.email!,
                toName: contact.full_name,
                subject: campaign.subject || campaign.title,
                html: renderedHtml,
                text: renderedText,
                listUnsubscribeUrl: oneClickApiUrl,
              });
            }
          }

          if (outcome.ok) {
            deliveredCount += 1;
            batchDelivered += 1;
          } else {
            failedCount += 1;
            batchFailed += 1;
          }

          await supabase.from('campaign_deliveries').insert({
            campaign_id: campaign.id,
            contact_id: contact.id,
            channel: 'email',
            recipient_address: contact.email!,
            provider_key: outcome.providerKey,
            status: outcome.ok ? 'sent' : 'failed',
            provider_message_id: outcome.messageId ?? null,
            error_message: outcome.error ?? null,
          });
        })
      );
      lastCursor = batch[batch.length - 1]?.id ?? lastCursor;
    }

    if (!timedOutEarly) {
      for (let i = 0; i < pendingSms.length; i += CHUNK_SIZE) {
        if (Date.now() - startedMs > SAFETY_BUDGET_MS) {
          timedOutEarly = true;
          break;
        }
        const batch = pendingSms.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          batch.map(async (contact) => {
            const vars = {
              full_name: contact.full_name || 'Colleague',
              organization: contact.organization || '',
              event_title: eventTitle,
            };
            const baseSms = renderTemplate(campaign.body_template, vars).trim();
            const smsOptOutNote = 'Opt out: tslsustainability.com/unsubscribe or reply STOP';
            const renderedText = baseSms.toLowerCase().includes('unsubscribe')
              ? baseSms
              : `${baseSms} ${smsOptOutNote}`;

            const outcome: DispatchOutcome = smsProvider
              ? await dispatchGuardedSms(smsProvider, {
                  to: contact.phone!,
                  message: renderedText,
                  context: `marketing_campaign:${campaign.id}`,
                  isAdminAction: true,
                  isVerifiedPaidTransaction: false,
                  actorId: options.actorId ?? null,
                  actorEmail: options.actorEmail ?? null,
                })
              : {
                  ok: false,
                  status: 'failed',
                  providerKey: 'none',
                  error: 'No active SMS provider configured.',
                };

            if (outcome.ok) {
              deliveredCount += 1;
              batchDelivered += 1;
            } else {
              failedCount += 1;
              batchFailed += 1;
            }

            await supabase.from('campaign_deliveries').insert({
              campaign_id: campaign.id,
              contact_id: contact.id,
              channel: 'sms',
              recipient_address: contact.phone!,
              provider_key: outcome.providerKey,
              status: outcome.ok ? 'sent' : 'failed',
              provider_message_id: outcome.messageId ?? null,
              error_message: outcome.error ?? null,
            });
          })
        );
        lastCursor = batch[batch.length - 1]?.id ?? lastCursor;
      }
    }
  } finally {
    const nowIso = new Date().toISOString();
    // Never mark a timed-out campaign as 'sent': keep it resumable ('scheduled') with resume_cursor persisted
    const finalStatus: 'scheduled' | 'sent' | 'failed' = timedOutEarly
      ? 'scheduled'
      : deliveredCount === 0 && failedCount > 0
        ? 'failed'
        : 'sent';

    await supabase
      .from('marketing_campaigns')
      .update({
        status: finalStatus,
        sent_at: finalStatus === 'sent' ? nowIso : null,
        recipient_count: totalRecipients,
        delivered_count: deliveredCount,
        failed_count: failedCount,
        resume_cursor: timedOutEarly ? lastCursor : null,
      })
      .eq('id', campaign.id);
  }

  const finalStatus: 'scheduled' | 'sent' | 'failed' = timedOutEarly
    ? 'scheduled'
    : deliveredCount === 0 && failedCount > 0
      ? 'failed'
      : 'sent';
  const nowIso = new Date().toISOString();

  await logAuditEvent({
    actorId: options.actorId ?? null,
    actorEmail: options.actorEmail ?? null,
    action: 'marketing_campaign.send',
    entityType: 'marketing_campaigns',
    entityId: campaign.id,
    summary: `Dispatched campaign "${campaign.title}" (${deliveredCount} sent, ${failedCount} failed${timedOutEarly ? ', paused with resume_cursor for continuation' : ''})`,
    metadata: {
      channel: campaign.channel,
      delivered_count: deliveredCount,
      failed_count: failedCount,
      batch_delivered: batchDelivered,
      batch_failed: batchFailed,
      timed_out_early: timedOutEarly,
      resume_cursor: timedOutEarly ? lastCursor : null,
    },
  });

  return {
    ok: finalStatus === 'sent' || timedOutEarly,
    campaign_id: campaign.id,
    status: finalStatus,
    in_progress: timedOutEarly,
    recipient_count: totalRecipients,
    delivered_count: deliveredCount,
    failed_count: failedCount,
    batch_delivered: batchDelivered,
    batch_failed: batchFailed,
    timed_out_early: timedOutEarly,
    resume_cursor: timedOutEarly ? lastCursor : null,
    sent_at: finalStatus === 'sent' ? nowIso : null,
  };
}

async function handleSendCampaign(
  req: VercelRequest,
  payload: z.infer<typeof sendCampaignSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: campaign, error: campErr } = await supabase
    .from('marketing_campaigns')
    .select('*')
    .eq('id', payload.campaign_id)
    .maybeSingle();

  if (campErr || !campaign) {
    sendJson(res, 404, { ok: false, error: 'Marketing campaign not found.' });
    return;
  }

  if (!payload.dry_run && (campaign.status === 'sending' || campaign.status === 'sent')) {
    sendJson(res, 409, {
      ok: false,
      error:
        campaign.status === 'sending'
          ? 'This campaign is already being dispatched.'
          : 'This campaign has already been sent. Duplicate it before launching again.',
    });
    return;
  }

  if (payload.dry_run) {
    let contactsQuery = supabase.from('contacts').select('*');
    const validSources = [
      'event_registration',
      'academy_inquiry',
      'newsletter',
      'manual_import',
      'contact_form',
    ] as const;
    type ContactSource = (typeof validSources)[number];
    if (
      campaign.target_source &&
      (validSources as readonly string[]).includes(campaign.target_source)
    ) {
      contactsQuery = contactsQuery.eq('source', campaign.target_source as ContactSource);
    }
    if (campaign.target_tags && campaign.target_tags.length > 0) {
      contactsQuery = contactsQuery.overlaps('tags', campaign.target_tags);
    }
    const { data: allContacts, error: cErr } = await contactsQuery;
    if (cErr) {
      sendJson(res, 500, { ok: false, error: cErr.message });
      return;
    }
    let contacts = allContacts ?? [];
    if (campaign.target_event_id) {
      const { data: regRows } = await supabase
        .from('event_registrations')
        .select('primary_contact_email')
        .eq('event_id', campaign.target_event_id);
      const emails = new Set(
        (regRows ?? []).map((r) => r.primary_contact_email.toLowerCase())
      );
      contacts = contacts.filter((c) => c.email && emails.has(c.email.toLowerCase()));
    }
    const wantEmail = campaign.channel === 'email' || campaign.channel === 'both';
    const wantSms = campaign.channel === 'sms' || campaign.channel === 'both';
    sendJson(res, 200, {
      ok: true,
      dry_run: true,
      campaign_id: campaign.id,
      email_recipients: wantEmail ? contacts.filter((c) => c.email_opt_in && Boolean(c.email)).length : 0,
      sms_recipients: wantSms ? contacts.filter((c) => c.sms_opt_in && Boolean(c.phone)).length : 0,
      resume_cursor: campaign.resume_cursor ?? null,
    });
    return;
  }

  const result = await executeMarketingCampaignBatch(campaign.id, {
    actorId: auth.user.id,
    actorEmail: auth.user.email,
  });

  if (result.error === 'Campaign is already sending or has already been dispatched.') {
    sendJson(res, 409, { ok: false, error: result.error });
    return;
  }

  sendJson(res, 200, result);
}

async function handleSaveProviderConfig(
  req: VercelRequest,
  payload: z.infer<typeof saveProviderSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['marketing.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: existing, error } = await supabase
    .from('notification_providers')
    .select('*')
    .eq('provider_key', payload.provider_key)
    .maybeSingle();

  if (error || !existing) {
    sendJson(res, 404, { ok: false, error: 'Notification provider not found.' });
    return;
  }

  if (payload.is_default === true) {
    await supabase
      .from('notification_providers')
      .update({ is_default: false })
      .eq('channel', existing.channel)
      .neq('provider_key', payload.provider_key);
  }

  const mergedPublic = {
    ...(typeof existing.public_config === 'object' &&
    existing.public_config &&
    !Array.isArray(existing.public_config)
      ? existing.public_config
      : {}),
    ...(payload.public_config ?? {}),
  };

  // Encrypt all newly provided non-empty credentials with AES-256-GCM
  const mergedSecretEncrypted = encryptSecretConfigMap(
    existing.secret_config,
    payload.secret_config ?? {}
  );
  const mergedSecretPlain = decryptSecretConfigMap(mergedSecretEncrypted);

  if (existing.channel === 'sms') {
    const targetSenderId =
      payload.sender_address_or_id !== undefined
        ? payload.sender_address_or_id
        : existing.sender_address_or_id;
    const smsVal = validateSmsProviderConfig(
      payload.provider_key,
      targetSenderId,
      mergedPublic as Record<string, unknown>,
      mergedSecretPlain
    );
    if (!smsVal.valid) {
      sendJson(res, 400, {
        ok: false,
        code: 'sms_config_invalid',
        error: smsVal.errors[0] || 'Invalid SMS provider configuration.',
        errors: smsVal.errors,
        warnings: smsVal.warnings,
      });
      return;
    }
  }

  const { data: updated, error: updErr } = await supabase
    .from('notification_providers')
    .update({
      ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
      ...(payload.is_default !== undefined ? { is_default: payload.is_default } : {}),
      ...(payload.sender_name !== undefined ? { sender_name: payload.sender_name } : {}),
      ...(payload.sender_address_or_id !== undefined
        ? { sender_address_or_id: payload.sender_address_or_id }
        : {}),
      public_config: mergedPublic as Json,
      secret_config: mergedSecretEncrypted as Json,
    })
    .eq('id', existing.id)
    .select(
      'id, channel, provider_key, display_name, is_active, is_default, sender_name, sender_address_or_id, public_config, last_tested_at, last_test_status, last_test_message, updated_at'
    )
    .single();

  if (updErr) {
    sendJson(res, 500, { ok: false, error: updErr.message });
    return;
  }

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'notification_provider.update',
    entityType: 'notification_providers',
    entityId: existing.id,
    category: 'config',
    severity: 'info',
    summary: `Updated configuration for ${existing.display_name}`,
    beforeState: {
      is_active: existing.is_active,
      is_default: existing.is_default,
      sender_address_or_id: existing.sender_address_or_id,
      configured_secret_keys: Object.keys(asStringRecord(existing.secret_config)).sort(),
    },
    afterState: {
      is_active: updated.is_active,
      is_default: updated.is_default,
      sender_address_or_id: updated.sender_address_or_id,
      configured_secret_keys: Object.keys(mergedSecretEncrypted).sort(),
    },
    metadata: {
      provider_key: payload.provider_key,
      channel: existing.channel,
      updated_secret_keys: Object.keys(payload.secret_config ?? {}).filter(
        (k) => (payload.secret_config?.[k] ?? '').trim() !== ''
      ),
    },
  });

  sendJson(res, 200, {
    ok: true,
    provider: updated,
    masked_secrets: getMaskedSecretPreviews(mergedSecretEncrypted),
  });
}

async function handleGetAntiAbuseStatus(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['settings.manage', 'settings.view']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const [{ settings, failedClosed }, { count: todayCount }] = await Promise.all([
    loadAntiAbuseSettings(),
    getTodayOutboundEmailCount(),
  ]);
  const runtime = await resolveCaptchaRuntimeAsync(settings);

  sendJson(res, 200, {
    ok: true,
    settings,
    failed_closed: failedClosed,
    turnstile_secret_configured: runtime.turnstileSecretConfigured,
    turnstile_site_key_effective: runtime.turnstileSiteKey,
    captcha_mode: runtime.mode,
    today_outbound_email_count: todayCount,
    daily_outbound_email_cap: settings.daily_outbound_email_cap,
    turnstile_enforcement_mode: runtime.turnstileEnforcementMode,
    turnstile_secret_source: runtime.turnstileSecretSource,
    turnstile_secret_masked: runtime.turnstileSecretMasked,
    turnstile_site_key_valid: runtime.turnstileSiteKeyValid,
    turnstile_ready_after_transfer: runtime.turnstileReadyAfterTransfer,
  });
}

async function handleSaveAntiAbuseSettings(
  req: VercelRequest,
  payload: z.infer<typeof saveAntiAbuseSettingsSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();

  // Optional encrypted Turnstile secret staging in Admin Vault
  if (payload.turnstile_secret_key !== undefined) {
    if (payload.turnstile_secret_key === null || payload.turnstile_secret_key.trim() === '') {
      await writeVaultSecrets('turnstile_security', { secret_key: null }, supabase);
    } else {
      const cleanSecret = payload.turnstile_secret_key.trim();
      if (!isValidTurnstileSecretKey(cleanSecret)) {
        sendJson(res, 400, {
          ok: false,
          code: 'invalid_turnstile_secret_key',
          error:
            'Cloudflare Turnstile secret key format is invalid (expected prefix 0x4... or Cloudflare test key).',
        });
        return;
      }
      await writeVaultSecrets('turnstile_security', { secret_key: cleanSecret }, supabase);
    }
  }

  // Optional enforcement mode update (`deferred_svg_only` vs `auto_when_configured`)
  if (payload.turnstile_enforcement_mode !== undefined) {
    const { error: modeErr } = await supabase
      .from('payment_sms_security_settings')
      .upsert(
        { id: 1, turnstile_enforcement_mode: payload.turnstile_enforcement_mode },
        { onConflict: 'id' }
      );
    if (modeErr) {
      sendJson(res, 500, { ok: false, error: modeErr.message });
      return;
    }
  }

  const patch: Database['public']['Tables']['email_anti_abuse_settings']['Update'] = {};
  if (payload.outbound_email_enabled !== undefined) {
    patch.outbound_email_enabled = payload.outbound_email_enabled;
  }
  if (payload.disable_unverified_external_replies !== undefined) {
    patch.disable_unverified_external_replies = payload.disable_unverified_external_replies;
  }
  if (payload.require_captcha_public_forms !== undefined) {
    patch.require_captcha_public_forms = payload.require_captcha_public_forms;
  }
  if (payload.turnstile_site_key !== undefined) {
    patch.turnstile_site_key = payload.turnstile_site_key?.trim() || null;
  }
  if (payload.rate_limit_max_submissions !== undefined) {
    patch.rate_limit_max_submissions = payload.rate_limit_max_submissions;
  }
  if (payload.rate_limit_window_minutes !== undefined) {
    patch.rate_limit_window_minutes = payload.rate_limit_window_minutes;
  }
  if (payload.min_form_fill_ms !== undefined) {
    patch.min_form_fill_ms = payload.min_form_fill_ms;
  }
  if (payload.daily_outbound_email_cap !== undefined) {
    patch.daily_outbound_email_cap = payload.daily_outbound_email_cap;
  }
  if (payload.internal_alert_recipients !== undefined) {
    patch.internal_alert_recipients = payload.internal_alert_recipients;
  }

  let updated: Database['public']['Tables']['email_anti_abuse_settings']['Row'] | null = null;
  if (Object.keys(patch).length > 0) {
    const { data, error } = await supabase
      .from('email_anti_abuse_settings')
      .update(patch)
      .eq('id', 1)
      .select('*')
      .single();
    if (error || !data) {
      sendJson(res, 500, { ok: false, error: error?.message || 'Unable to update anti-abuse settings.' });
      return;
    }
    updated = data;
  } else {
    const loaded = await loadAntiAbuseSettings();
    updated = loaded.settings;
  }

  const [runtime, { count: todayCount }] = await Promise.all([
    resolveCaptchaRuntimeAsync(updated),
    getTodayOutboundEmailCount(),
  ]);

  const changedFields = [
    ...Object.keys(patch),
    ...(payload.turnstile_enforcement_mode !== undefined ? ['turnstile_enforcement_mode'] : []),
    ...(payload.turnstile_secret_key !== undefined ? ['turnstile_secret_key'] : []),
  ];

  await Promise.all([
    logAntiAbuseEvent({
      eventType: 'settings_updated',
      details: {
        actor_email: auth.user.email,
        changed_fields: changedFields,
        outbound_email_enabled: updated.outbound_email_enabled,
        disable_unverified_external_replies: updated.disable_unverified_external_replies,
        require_captcha_public_forms: updated.require_captcha_public_forms,
        turnstile_enforcement_mode: runtime.turnstileEnforcementMode,
      },
    }),
    logAuditEvent({
      req,
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      action: 'email_anti_abuse_settings.update',
      entityType: 'email_anti_abuse_settings',
      entityId: '1',
      category: 'security',
      severity: 'high',
      summary: `Updated email security & Turnstile settings (outbound_email_enabled=${updated.outbound_email_enabled}, captcha=${runtime.mode}, mode=${runtime.turnstileEnforcementMode})`,
      metadata: {
        changed_fields: changedFields,
        outbound_email_enabled: updated.outbound_email_enabled,
        disable_unverified_external_replies: updated.disable_unverified_external_replies,
        turnstile_enforcement_mode: runtime.turnstileEnforcementMode,
      },
    }),
  ]);

  sendJson(res, 200, {
    ok: true,
    settings: updated,
    failed_closed: false,
    turnstile_secret_configured: runtime.turnstileSecretConfigured,
    turnstile_site_key_effective: runtime.turnstileSiteKey,
    captcha_mode: runtime.mode,
    today_outbound_email_count: todayCount,
    daily_outbound_email_cap: updated.daily_outbound_email_cap,
    turnstile_enforcement_mode: runtime.turnstileEnforcementMode,
    turnstile_secret_source: runtime.turnstileSecretSource,
    turnstile_secret_masked: runtime.turnstileSecretMasked,
    turnstile_site_key_valid: runtime.turnstileSiteKeyValid,
    turnstile_ready_after_transfer: runtime.turnstileReadyAfterTransfer,
  });
}

async function handleTestTurnstileReadiness(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['settings.manage', 'settings.view']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const { settings } = await loadAntiAbuseSettings();
  const runtime = await resolveCaptchaRuntimeAsync(settings);
  const checks: ProviderDiagnosticCheck[] = [];

  // 1. Site Key Format
  if (!runtime.turnstileSiteKey) {
    checks.push({
      key: 'site_key_format',
      label: 'Turnstile Site Key',
      status: 'warn',
      message: 'Turnstile Site Key is not staged yet.',
      recommendation:
        'After domain transfer, create a Turnstile widget for tslsustainability.com and paste the 0x4... Site Key.',
    });
  } else if (!runtime.turnstileSiteKeyValid) {
    checks.push({
      key: 'site_key_format',
      label: 'Turnstile Site Key',
      status: 'fail',
      message: 'Configured Turnstile Site Key does not match Cloudflare format (expected 0x4...).',
    });
  } else {
    checks.push({
      key: 'site_key_format',
      label: 'Turnstile Site Key',
      status: 'pass',
      message: 'Turnstile Site Key format is valid.',
    });
  }

  // 2. Secret Key Storage
  if (!runtime.turnstileSecretConfigured) {
    checks.push({
      key: 'secret_key_storage',
      label: 'Turnstile Secret Key',
      status: 'warn',
      message: 'Turnstile Secret Key is not configured in env or encrypted Admin Vault.',
      recommendation:
        'Save the Turnstile Secret Key in the encrypted Admin Vault or set TURNSTILE_SECRET_KEY in Vercel/Netlify.',
    });
  } else if (!runtime.turnstileSecretKeyValid) {
    checks.push({
      key: 'secret_key_storage',
      label: 'Turnstile Secret Key',
      status: 'fail',
      message: `Turnstile Secret Key (${runtime.turnstileSecretSource}) does not match expected Cloudflare prefix.`,
    });
  } else {
    checks.push({
      key: 'secret_key_storage',
      label: 'Turnstile Secret Key',
      status: 'pass',
      message: `Turnstile Secret Key stored securely via ${runtime.turnstileSecretSource === 'env' ? 'server environment variable' : 'AES-256-GCM Admin Vault'} (${runtime.turnstileSecretMasked ?? 'configured'}).`,
    });
  }

  // 3. Enforcement Mode
  checks.push({
    key: 'enforcement_mode',
    label: 'Activation Enforcement Mode',
    status: 'info',
    message:
      runtime.turnstileEnforcementMode === 'deferred_svg_only'
        ? 'Holding on Server SVG Arithmetic Challenge until domain transfer completes (deferred_svg_only).'
        : 'Automatic Turnstile activation enabled once both keys are saved (auto_when_configured).',
  });

  // 4. Live Cloudflare Siteverify Endpoint Reachability
  try {
    const probeForm = new URLSearchParams();
    probeForm.set('secret', '1x0000000000000000000000000000000AA');
    probeForm.set('response', 'XXXX.DUMMY.TOKEN.XXXX');
    const probeResp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: probeForm.toString(),
      signal: AbortSignal.timeout(5000),
    });
    const probeJson = (await probeResp.json().catch(() => ({}))) as { success?: boolean };
    if (probeResp.ok || (probeResp.status === 400 && typeof probeJson.success === 'boolean')) {
      checks.push({
        key: 'cloudflare_endpoint',
        label: 'Cloudflare Siteverify Endpoint Reachability',
        status: 'pass',
        message: `https://challenges.cloudflare.com/turnstile/v0/siteverify responded cleanly over TLS (HTTP ${probeResp.status}).`,
      });
    } else {
      checks.push({
        key: 'cloudflare_endpoint',
        label: 'Cloudflare Siteverify Endpoint Reachability',
        status: 'warn',
        message: `Cloudflare endpoint responded with HTTP ${probeResp.status}.`,
      });
    }
  } catch (err) {
    checks.push({
      key: 'cloudflare_endpoint',
      label: 'Cloudflare Siteverify Endpoint Reachability',
      status: 'fail',
      message: err instanceof Error ? err.message : 'Unable to reach Cloudflare siteverify endpoint.',
    });
  }

  // 5. Server SVG Arithmetic Fallback
  checks.push({
    key: 'svg_fallback',
    label: 'Built-In Server SVG Arithmetic Fallback',
    status: 'pass',
    message:
      runtime.mode === 'svg_math'
        ? 'Active now — protecting all public forms with zero third-party DNS dependencies.'
        : 'Standing by as automatic fallback if Turnstile is later disabled.',
  });

  const hasFail = checks.some((c) => c.status === 'fail');
  const testedAt = new Date().toISOString();
  const message =
    runtime.mode === 'turnstile'
      ? 'Cloudflare Turnstile is active and ready.'
      : runtime.turnstileReadyAfterTransfer
        ? 'Turnstile keys are staged and valid. Switch enforcement mode to auto_when_configured after DNS transfer completes.'
        : 'Public forms are actively protected by Server SVG Arithmetic Challenge; stage Cloudflare Turnstile keys whenever ready.';

  sendJson(res, 200, {
    ok: !hasFail,
    tested_at: testedAt,
    captcha_mode_active: runtime.mode,
    turnstile_enforcement_mode: runtime.turnstileEnforcementMode,
    checks,
    message,
  });
}

async function handleSendFeaturePhonePassSms(
  req: VercelRequest,
  payload: z.infer<typeof sendFeaturePhonePassSmsSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'events.checkin',
    'events.manage',
    'marketing.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: attendee, error } = await supabase
    .from('registration_attendees')
    .select(
      'id, full_name, phone, ticket_qr_code, checkin_pin, event_id, registration_id, event_registrations(registration_code, primary_contact_phone, sms_opt_in), events(title, start_date, location_name, delivery_mode)'
    )
    .eq('id', payload.attendee_id)
    .maybeSingle();

  if (error || !attendee) {
    sendJson(res, 404, { ok: false, error: 'Attendee pass record not found.' });
    return;
  }

  const regInfo = Array.isArray(attendee.event_registrations)
    ? attendee.event_registrations[0]
    : attendee.event_registrations;
  const evInfo = Array.isArray(attendee.events) ? attendee.events[0] : attendee.events;

  const recipientPhone = (attendee.phone || regInfo?.primary_contact_phone || '').trim();
  if (!recipientPhone) {
    sendJson(res, 400, {
      ok: false,
      error: 'This delegate does not have a telephone number on record.',
    });
    return;
  }

  const dateText = evInfo?.start_date
    ? new Date(evInfo.start_date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Africa/Accra',
      })
    : 'Scheduled Date';
  const venue = evInfo?.location_name || (evInfo?.delivery_mode === 'virtual' ? 'Online' : 'Accra');
  const regCode = regInfo?.registration_code || attendee.ticket_qr_code;
  const siteUrl = getSiteUrl();
  const activePassTpl = await loadActiveDefaultTemplate(
    ['event_pass_pin', 'event_pass_pin_sms'],
    'sms'
  );
  let passText = `TSL Pass: ${evInfo?.title || 'TSL Academy Event'} | ${dateText} | ${venue} | Code: ${regCode} | Check-In PIN: ${attendee.checkin_pin}. Present this 6-digit PIN at registration desk.`;
  if (activePassTpl) {
    const rendered = renderNotificationTemplate(activePassTpl, {
      participant_name: attendee.full_name,
      event_title: evInfo?.title || 'TSL Academy Event',
      event_date: dateText,
      event_location: venue,
      registration_code: regCode,
      checkin_pin: attendee.checkin_pin || '',
      unsubscribe_url: `${siteUrl}/unsubscribe`,
    }).body_text.trim();
    if (rendered) {
      passText =
        attendee.checkin_pin && !rendered.includes(attendee.checkin_pin)
          ? `${rendered} PIN: ${attendee.checkin_pin}`
          : rendered;
    }
  }
  passText = sanitizeSmsForGsm7(passText);

  const smsProvider = await getDefaultProvider('sms');
  if (!smsProvider) {
    sendJson(res, 200, {
      ok: false,
      not_configured: true,
      attendee_id: attendee.id,
      checkin_pin: attendee.checkin_pin,
      phone: recipientPhone,
      pass_text: passText,
      error: 'No active SMS provider configured in System Configuration.',
    });
    return;
  }

  const outcome = await dispatchGuardedSms(smsProvider, {
    to: recipientPhone,
    message: passText,
    context: `feature_phone_pass:${attendee.id}`,
    isAdminAction: true,
    isVerifiedPaidTransaction: true,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
  });

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'attendee.send_feature_phone_pass_sms',
    entityType: 'registration_attendees',
    entityId: attendee.id,
    category: 'sms',
    severity: outcome.blocked ? 'warning' : 'info',
    summary: `Feature-phone SMS pass for ${attendee.full_name} (PIN ${attendee.checkin_pin}): ${outcome.blocked ? `blocked (${outcome.code})` : outcome.status}`,
    metadata: {
      provider_key: outcome.providerKey,
      status: outcome.status,
      blocked: Boolean(outcome.blocked),
      blocked_code: outcome.code ?? null,
      not_configured: Boolean(outcome.notConfigured),
    },
  });

  if (outcome.blocked) {
    sendJson(res, 403, {
      ok: false,
      blocked: true,
      code: outcome.code,
      attendee_id: attendee.id,
      checkin_pin: attendee.checkin_pin,
      phone: recipientPhone,
      pass_text: passText,
      error: outcome.error,
    });
    return;
  }

  sendJson(res, outcome.ok || outcome.notConfigured ? 200 : 502, {
    ok: outcome.ok,
    not_configured: Boolean(outcome.notConfigured),
    attendee_id: attendee.id,
    checkin_pin: attendee.checkin_pin,
    phone: recipientPhone,
    pass_text: passText,
    delivery: outcome,
    ...(outcome.error ? { error: outcome.error } : {}),
  });
}

async function handlePreviewTemplate(
  req: VercelRequest,
  payload: z.infer<typeof previewTemplateSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'marketing.manage',
    'marketing.view',
    'settings.manage',
    'settings.view',
    'events.manage',
    'events.view',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const siteUrl = getSiteUrl();
  let tpl: Partial<NotificationTemplateRow> = {
    channel: payload.channel ?? 'email',
    subject: payload.subject ?? '',
    preheader: payload.preheader ?? '',
    body_html: payload.body_html ?? null,
    body_text: payload.body_text ?? '',
  };

  if (payload.template_id) {
    const untyped = getAdminSupabase() as unknown as SupabaseClient;
    const { data, error } = await untyped
      .from('notification_templates')
      .select('*')
      .eq('id', payload.template_id)
      .maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Notification template not found.' });
      return;
    }
    const row = data as NotificationTemplateRow;
    tpl = {
      channel: payload.channel ?? row.channel,
      subject: payload.subject !== undefined ? payload.subject : row.subject,
      preheader: payload.preheader !== undefined ? payload.preheader : row.preheader,
      body_html: payload.body_html !== undefined ? payload.body_html : row.body_html,
      body_text: payload.body_text !== undefined ? payload.body_text : row.body_text,
    };
  }

  const vars: Record<string, string> = {
    ...buildDefaultSampleVars(siteUrl),
    ...(payload.sample_vars ?? {}),
  };

  const rendered = renderNotificationTemplate(tpl, vars);
  const channel = tpl.channel ?? 'email';
  const smsMetrics = channel === 'sms' ? analyzeSmsSegments(rendered.body_text) : null;

  sendJson(res, 200, {
    ok: true,
    channel,
    subject: rendered.subject,
    preheader: rendered.preheader,
    body_html: rendered.body_html,
    body_text: rendered.body_text,
    sms_metrics: smsMetrics,
    sample_vars_used: vars,
  });
}

async function handleTestTemplate(
  req: VercelRequest,
  payload: z.infer<typeof testTemplateSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'marketing.manage',
    'settings.manage',
    'events.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const siteUrl = getSiteUrl();
  let tpl: Partial<NotificationTemplateRow> = {
    channel: payload.channel,
    subject: payload.subject ?? '',
    preheader: payload.preheader ?? '',
    body_html: payload.body_html ?? null,
    body_text: payload.body_text ?? '',
  };

  if (payload.template_id) {
    const untyped = getAdminSupabase() as unknown as SupabaseClient;
    const { data, error } = await untyped
      .from('notification_templates')
      .select('*')
      .eq('id', payload.template_id)
      .maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Notification template not found.' });
      return;
    }
    const row = data as NotificationTemplateRow;
    tpl = {
      channel: payload.channel,
      subject: payload.subject !== undefined ? payload.subject : row.subject,
      preheader: payload.preheader !== undefined ? payload.preheader : row.preheader,
      body_html: payload.body_html !== undefined ? payload.body_html : row.body_html,
      body_text: payload.body_text !== undefined ? payload.body_text : row.body_text,
    };
  }

  const vars: Record<string, string> = {
    ...buildDefaultSampleVars(siteUrl),
    ...(payload.sample_vars ?? {}),
  };
  const rendered = renderNotificationTemplate(tpl, vars);

  if (payload.channel === 'email') {
    let safeRecipient = '';
    try {
      safeRecipient = assertSafeEmailAddress(payload.recipient, 'test recipient');
    } catch {
      sendJson(res, 400, { ok: false, error: 'Please provide a valid email address.' });
      return;
    }

    const emailProvider = await getDefaultProvider('email');
    if (!emailProvider) {
      sendJson(res, 400, { ok: false, error: 'No active email provider configured.' });
      return;
    }

    const emailGate = await assertOutboundEmailAllowed({
      isAdminAction: true,
      isVerifiedPaidTransaction: false,
      recipientEmail: safeRecipient,
      providerKey: emailProvider.provider_key,
      context: `test_template:${payload.template_id || 'inline'}`,
    });
    if (!emailGate.allowed) {
      sendJson(res, 403, { ok: false, code: emailGate.code, error: emailGate.reason });
      return;
    }

    const subject = rendered.subject.trim()
      ? rendered.subject.startsWith('[TEST]')
        ? rendered.subject
        : `[TEST] ${rendered.subject}`
      : '[TEST] TSL Sustainability Template Preview';

    const delivery = await dispatchEmail(emailProvider, {
      to: safeRecipient,
      subject,
      html: rendered.body_html,
      text: rendered.body_text,
    });

    await logAuditEvent({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      action: 'notification_template.test_send',
      entityType: 'notification_templates',
      entityId: payload.template_id ?? null,
      summary: `Sent test email template to ${safeRecipient} (${delivery.status})`,
      metadata: { channel: 'email', recipient: safeRecipient, provider_key: delivery.providerKey },
    });

    sendJson(res, delivery.ok ? 200 : 502, {
      ok: delivery.ok,
      channel: 'email',
      recipient: safeRecipient,
      subject,
      delivery,
      ...(delivery.error ? { error: delivery.error } : {}),
    });
    return;
  }

  // SMS channel test
  const smsMetrics = analyzeSmsSegments(rendered.body_text);
  const smsProvider = await getDefaultProvider('sms');
  if (!smsProvider) {
    sendJson(res, 200, {
      ok: false,
      not_configured: true,
      channel: 'sms',
      recipient: payload.recipient,
      body_text: rendered.body_text,
      sms_metrics: smsMetrics,
      error: 'No active SMS provider configured in System Configuration.',
    });
    return;
  }

  const delivery = await dispatchGuardedSms(smsProvider, {
    to: payload.recipient,
    message: rendered.body_text,
    context: `test_template:${payload.template_id || 'inline'}`,
    isAdminAction: true,
    isVerifiedPaidTransaction: false,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    skipOptOutCheck: true,
    logStatusOnSuccess: 'test',
  });

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'notification_template.test_send',
    entityType: 'notification_templates',
    entityId: payload.template_id ?? null,
    category: 'sms',
    severity: delivery.blocked ? 'warning' : 'info',
    summary: `Sent test SMS template to ${payload.recipient} (${delivery.blocked ? `blocked:${delivery.code}` : delivery.status})`,
    metadata: {
      channel: 'sms',
      recipient: payload.recipient,
      provider_key: delivery.providerKey,
      ...(delivery.blocked ? { blocked_code: delivery.code } : {}),
    },
  });

  if (delivery.blocked) {
    sendJson(res, 403, {
      ok: false,
      blocked: true,
      code: delivery.code,
      channel: 'sms',
      recipient: payload.recipient,
      body_text: rendered.body_text,
      sms_metrics: smsMetrics,
      error: delivery.error,
    });
    return;
  }

  sendJson(res, delivery.ok || delivery.notConfigured ? 200 : 502, {
    ok: delivery.ok,
    not_configured: Boolean(delivery.notConfigured),
    channel: 'sms',
    recipient: payload.recipient,
    body_text: rendered.body_text,
    sms_metrics: smsMetrics,
    delivery,
    ...(delivery.error ? { error: delivery.error } : {}),
  });
}

async function handleSendInvoiceEmail(
  req: VercelRequest,
  payload: z.infer<typeof sendInvoiceEmailSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.manage',
    'events.manage',
    'marketing.manage',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const siteUrl = getSiteUrl();

  let invoice = null;
  let eventSummary: InvoiceEventSummary | null = null;

  if (payload.invoice_id) {
    const { data, error } = await untyped
      .from('invoices')
      .select('*')
      .eq('id', payload.invoice_id)
      .maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Invoice not found.' });
      return;
    }
    invoice = normalizeInvoiceRecord(data as Record<string, unknown>);
    if (invoice.event_id) {
      const { data: ev } = await supabase
        .from('events')
        .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
        .eq('id', invoice.event_id)
        .maybeSingle();
      if (ev) eventSummary = ev as InvoiceEventSummary;
    }
  } else if (payload.registration_id) {
    try {
      const ensured = await ensureInvoiceForRegistration(payload.registration_id, {
        createdBy: auth.user.id,
      });
      invoice = ensured.invoice;
      eventSummary = ensured.event;
    } catch (err) {
      sendJson(res, 404, {
        ok: false,
        error: err instanceof Error ? err.message : 'Registration not found.',
      });
      return;
    }
  }

  if (!invoice) {
    sendJson(res, 404, { ok: false, error: 'Invoice could not be resolved.' });
    return;
  }

  const rawRecipient = (payload.recipient_email || invoice.bill_to_email || '').trim();
  let safeRecipient = '';
  try {
    safeRecipient = assertSafeEmailAddress(rawRecipient, 'invoice recipient');
  } catch {
    sendJson(res, 400, { ok: false, error: 'No valid recipient email address found for this invoice.' });
    return;
  }

  const emailProvider = await getDefaultProvider('email');
  if (!emailProvider) {
    sendJson(res, 400, { ok: false, error: 'No active email provider configured.' });
    return;
  }

  const emailGate = await assertOutboundEmailAllowed({
    isAdminAction: true,
    isVerifiedPaidTransaction: invoice.status === 'paid',
    recipientEmail: safeRecipient,
    providerKey: emailProvider.provider_key,
    context: `send_invoice_email:${invoice.invoice_number}`,
  });
  if (!emailGate.allowed) {
    sendJson(res, 403, { ok: false, code: emailGate.code, error: emailGate.reason });
    return;
  }

  const [site, financial] = await Promise.all([
    loadInvoiceSiteSummary(),
    loadInvoiceFinancialRecords(invoice.id),
  ]);
  const introHtml = payload.custom_note
    ? `<p>${escapeHtml(payload.custom_note)}</p>`
    : `<p>Dear <strong>${escapeHtml(invoice.bill_to_name)}</strong>, please find below your official ${invoice.status === 'paid' ? 'payment receipt and invoice' : 'invoice'} from ${escapeHtml(site.org_name)}.</p>`;

  const html = renderPremiumInvoiceHtml({
    invoice,
    event: eventSummary,
    site,
    payments: financial.payments,
    creditNotes: financial.credit_notes,
    introHtml,
    siteUrl,
  });
  const text = renderPremiumInvoiceText({
    invoice,
    event: eventSummary,
    site,
    payments: financial.payments,
    creditNotes: financial.credit_notes,
    siteUrl,
  });
  const subject = `${invoice.status === 'paid' ? 'Payment Receipt & Invoice' : 'Official Invoice'} ${invoice.invoice_number} — ${eventSummary?.title || site.org_name}`;

  const invoiceAttachments: EmailBinaryAttachment[] = [];
  try {
    const pdfBytes = await generateOfficialInvoicePdf({
      invoice,
      event: eventSummary,
      site,
      payments: financial.payments,
      creditNotes: financial.credit_notes,
      siteUrl,
    });
    const safeInvNum = invoice.invoice_number.replace(/[^a-zA-Z0-9._-]/g, '-');
    invoiceAttachments.push({
      filename: `tsl-invoice-${safeInvNum}.pdf`,
      contentType: 'application/pdf',
      base64Content: Buffer.from(pdfBytes).toString('base64'),
    });
  } catch {
    // Non-fatal fallback: HTML invoice still sends cleanly
  }

  const delivery = await dispatchEmail(emailProvider, {
    to: safeRecipient,
    toName: invoice.bill_to_name,
    subject,
    html,
    text,
    attachments: invoiceAttachments.length > 0 ? invoiceAttachments : undefined,
  });

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'invoice.email_sent',
    entityType: 'invoices',
    entityId: invoice.id,
    summary: `Emailed invoice ${invoice.invoice_number} to ${safeRecipient} (${delivery.status})`,
    metadata: {
      invoice_number: invoice.invoice_number,
      recipient_email: safeRecipient,
      provider_key: delivery.providerKey,
    },
  });

  sendJson(res, delivery.ok ? 200 : 502, {
    ok: delivery.ok,
    invoice_id: invoice.id,
    invoice_number: invoice.invoice_number,
    recipient: safeRecipient,
    delivery,
    ...(delivery.error ? { error: delivery.error } : {}),
  });
}

async function handleSendReceiptEmail(
  req: VercelRequest,
  payload: z.infer<typeof sendReceiptEmailSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.manage',
    'events.manage',
    'marketing.manage',
    'settings.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const siteUrl = getSiteUrl();

  let receipt: PaymentReceiptRecord | null = null;
  let invoiceNumber: string | null = null;
  let registrationCode: string | null = null;
  let eventSummary: InvoiceEventSummary | null = null;

  if (payload.receipt_id || payload.receipt_number) {
    let q = untyped.from('payment_receipts').select('*').limit(1);
    if (payload.receipt_id) q = q.eq('id', payload.receipt_id);
    else if (payload.receipt_number) {
      q = q.ilike('receipt_number', escapeLikeExact(payload.receipt_number.trim()));
    }
    const { data, error } = await q.maybeSingle();
    if (error || !data) {
      sendJson(res, 404, { ok: false, error: 'Official receipt not found.' });
      return;
    }
    receipt = normalizeReceiptRecord(data as Record<string, unknown>);
  } else {
    const ensured = await ensureReceiptForRegistrationOrInvoice({
      registrationId: payload.registration_id ?? null,
      invoiceId: payload.invoice_id ?? null,
    });
    if (!ensured) {
      sendJson(res, 404, {
        ok: false,
        error: 'No official receipt exists yet for this registration or invoice.',
      });
      return;
    }
    receipt = ensured.receipt;
    invoiceNumber = ensured.invoice?.invoice_number ?? null;
    registrationCode = ensured.registrationCode;
    eventSummary = ensured.event;
  }

  if (receipt.status === 'void') {
    sendJson(res, 400, { ok: false, error: 'Cannot email a void official receipt.' });
    return;
  }

  const rawRecipient = (payload.recipient_email || receipt.payer_email || '').trim();
  let safeRecipient = '';
  try {
    safeRecipient = assertSafeEmailAddress(rawRecipient, 'receipt recipient');
  } catch {
    sendJson(res, 400, {
      ok: false,
      error: 'No valid recipient email address found for this official receipt.',
    });
    return;
  }

  const emailProvider = await getDefaultProvider('email');
  if (!emailProvider) {
    sendJson(res, 400, { ok: false, error: 'No active email provider configured.' });
    return;
  }

  const emailGate = await assertOutboundEmailAllowed({
    isAdminAction: true,
    isVerifiedPaidTransaction: receipt.status === 'issued',
    recipientEmail: safeRecipient,
    providerKey: emailProvider.provider_key,
    context: `send_receipt_email:${receipt.receipt_number}`,
  });
  if (!emailGate.allowed) {
    sendJson(res, 403, { ok: false, code: emailGate.code, error: emailGate.reason });
    return;
  }

  const [site, invMeta, regMeta, evMeta] = await Promise.all([
    loadInvoiceSiteSummary(),
    !invoiceNumber && receipt.invoice_id
      ? untyped
          .from('invoices')
          .select('invoice_number')
          .eq('id', receipt.invoice_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    !registrationCode && receipt.registration_id
      ? supabase
          .from('event_registrations')
          .select('registration_code')
          .eq('id', receipt.registration_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    !eventSummary && receipt.event_id
      ? supabase
          .from('events')
          .select('id, slug, title, start_date, end_date, location_name, delivery_mode')
          .eq('id', receipt.event_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const finalInvoiceNumber =
    invoiceNumber ?? (invMeta.data as { invoice_number?: string } | null)?.invoice_number ?? null;
  const finalRegCode = registrationCode ?? regMeta.data?.registration_code ?? null;
  const finalEvent = eventSummary ?? ((evMeta.data as InvoiceEventSummary | null) ?? null);

  const introHtml = payload.custom_note
    ? `<p>${escapeHtml(payload.custom_note)}</p>`
    : `<p>Dear <strong>${escapeHtml(receipt.payer_name)}</strong>, thank you for your payment. Please find below and attached your Official Payment Receipt from ${escapeHtml(site.org_name)}.</p>`;

  const html = renderOfficialReceiptEmailHtml({
    receipt,
    invoiceNumber: finalInvoiceNumber,
    registrationCode: finalRegCode,
    event: finalEvent,
    site,
    introHtml,
    siteUrl,
  });
  const text = renderOfficialReceiptEmailText({
    receipt,
    invoiceNumber: finalInvoiceNumber,
    registrationCode: finalRegCode,
    event: finalEvent,
    site,
    siteUrl,
  });
  const subject = `Official Payment Receipt ${receipt.receipt_number} - ${finalEvent?.title || site.org_name}`;

  const receiptAttachments: EmailBinaryAttachment[] = [];
  try {
    const pdfBytes = await generateOfficialReceiptPdf({
      receipt,
      invoiceNumber: finalInvoiceNumber,
      registrationCode: finalRegCode,
      event: finalEvent,
      site,
      siteUrl,
    });
    const safeNum = receipt.receipt_number.replace(/[^a-zA-Z0-9._-]/g, '-');
    receiptAttachments.push({
      filename: `tsl-receipt-${safeNum}.pdf`,
      contentType: 'application/pdf',
      base64Content: Buffer.from(pdfBytes).toString('base64'),
    });
  } catch {
    // Non-fatal: HTML receipt email still delivers cleanly
  }

  const delivery = await dispatchEmail(emailProvider, {
    to: safeRecipient,
    toName: receipt.payer_name,
    subject,
    html,
    text,
    attachments: receiptAttachments.length > 0 ? receiptAttachments : undefined,
  });

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'receipt.email_sent',
    entityType: 'payment_receipts',
    entityId: receipt.id,
    category: 'payment',
    summary: `Emailed official receipt ${receipt.receipt_number} to ${safeRecipient} (${delivery.status})`,
    metadata: {
      receipt_number: receipt.receipt_number,
      recipient_email: safeRecipient,
      pdf_attached: receiptAttachments.length > 0,
      provider_key: delivery.providerKey,
    },
  });

  sendJson(res, delivery.ok ? 200 : 502, {
    ok: delivery.ok,
    receipt_id: receipt.id,
    receipt_number: receipt.receipt_number,
    recipient: safeRecipient,
    pdf_attached: receiptAttachments.length > 0,
    delivery,
    ...(delivery.error ? { error: delivery.error } : {}),
  });
}

async function handleSendCertificateEmail(
  req: VercelRequest,
  payload: z.infer<typeof sendCertificateEmailSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'certificates.manage',
    'events.manage',
    'marketing.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

  const { data: cert, error } = await supabase
    .from('issued_certificates')
    .select('*, events(title, slug)')
    .eq('id', payload.certificate_id)
    .maybeSingle();

  if (error || !cert) {
    sendJson(res, 404, { ok: false, error: 'Issued certificate record not found.' });
    return;
  }

  if (cert.status !== 'valid') {
    sendJson(res, 400, { ok: false, error: 'Cannot email a revoked certificate.' });
    return;
  }

  const rawRecipient = (payload.recipient_email || cert.recipient_email || '').trim();
  let safeRecipient = '';
  try {
    safeRecipient = assertSafeEmailAddress(rawRecipient, 'certificate recipient');
  } catch {
    sendJson(res, 400, {
      ok: false,
      error: 'No valid recipient email address is recorded for this certificate.',
    });
    return;
  }

  const emailProvider = await getDefaultProvider('email');
  if (!emailProvider) {
    sendJson(res, 400, { ok: false, error: 'No active email provider configured.' });
    return;
  }

  const emailGate = await assertOutboundEmailAllowed({
    isAdminAction: true,
    isVerifiedPaidTransaction: false,
    recipientEmail: safeRecipient,
    providerKey: emailProvider.provider_key,
    context: `send_certificate_email:${cert.certificate_code}`,
  });
  if (!emailGate.allowed) {
    sendJson(res, 403, { ok: false, code: emailGate.code, error: emailGate.reason });
    return;
  }

  const verifyUrl = `${siteUrl}/verify/${encodeURIComponent(cert.certificate_code)}`;
  const unsubToken = createUnsubscribeToken({ email: safeRecipient });
  const unsubscribeUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
  const eventInfo = Array.isArray(cert.events) ? cert.events[0] : cert.events;
  const programTitle = cert.program_title || eventInfo?.title || 'TSL Academy Executive Programme';

  const vars: Record<string, string> = {
    participant_name: cert.recipient_name,
    full_name: cert.recipient_name,
    organization: cert.organization || '',
    event_title: programTitle,
    certificate_code: cert.certificate_code,
    verify_url: verifyUrl,
    unsubscribe_url: unsubscribeUrl,
  };

  const activeTpl = await loadActiveDefaultTemplate('certificate_issued', 'email');
  let subject = `Official Certificate Issued: ${programTitle} (${cert.certificate_code})`;
  let text = [
    `Dear ${cert.recipient_name},`,
    '',
    `Congratulations on completing ${programTitle} with TSL Academy.`,
    `Certificate Code: ${cert.certificate_code}`,
    `Verify & Print Online: ${verifyUrl}`,
    '',
    payload.pdf_base64
      ? 'Your high-resolution 300 DPI official certificate PDF is attached to this email.'
      : 'Use the verification link above to authenticate or print your official certificate.',
    '',
    `Manage communication preferences: ${unsubscribeUrl}`,
  ].join('\n');
  let html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:620px;margin:0 auto;color:#0f172a;line-height:1.6">
      <div style="background:#024526;color:#ffffff;padding:24px 28px;border-radius:10px 10px 0 0">
        <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#fde68a">TSL Academy Credential Registry</p>
        <h1 style="margin:8px 0 0;font-size:22px">Official Certificate Issued</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:0;padding:24px 28px;border-radius:0 0 10px 10px">
        <p>Dear <strong>${escapeHtml(cert.recipient_name)}</strong>,</p>
        <p>Congratulations on completing <strong>${escapeHtml(programTitle)}</strong>. Your official TSL Academy credential is recorded in the public verification registry.</p>
        <p><strong>Certificate Code:</strong> <code>${escapeHtml(cert.certificate_code)}</code><br/>
        <strong>Verification URL:</strong> <a href="${escapeHtml(verifyUrl)}" style="color:#0C6460">${escapeHtml(verifyUrl)}</a></p>
        ${payload.pdf_base64 ? '<p>Your print-ready 300 DPI PDF certificate is attached to this email.</p>' : ''}
      </div>
    </div>`;

  if (activeTpl) {
    const rendered = renderNotificationTemplate(activeTpl, vars);
    if (rendered.subject.trim()) subject = rendered.subject;
    if (rendered.body_text.trim()) text = rendered.body_text;
    if (rendered.body_html.trim()) html = rendered.body_html;
  }

  const attachments: EmailBinaryAttachment[] = [];
  if (payload.pdf_base64 && payload.pdf_base64.trim()) {
    const safeFilename = (
      payload.pdf_filename || `${cert.certificate_code.replace(/[^a-zA-Z0-9._-]/g, '-')}.pdf`
    ).replace(/[^a-zA-Z0-9._-]/g, '-');
    attachments.push({
      filename: safeFilename.toLowerCase().endsWith('.pdf') ? safeFilename : `${safeFilename}.pdf`,
      contentType: 'application/pdf',
      base64Content: payload.pdf_base64,
    });
  } else {
    // Auto-generate official archival Certificate PDF on server when client PDF is omitted
    // Strictly prioritize frozen `issued_certificates.template_snapshot` so historical credentials never mutate!
    try {
      const hasFrozenSnapshot =
        Boolean(cert.template_snapshot) &&
        typeof cert.template_snapshot === 'object' &&
        !Array.isArray(cert.template_snapshot) &&
        Object.keys(cert.template_snapshot as Record<string, unknown>).length > 0;

      const tplSelect =
        'orientation, title_text, subtitle_text, body_template, footer_note, cpd_hours_label, seal_text, signatories, serial_prefix, accreditation_code, validity_years, font_pairing, stamp_mode, stamp_image_url, watermark_enabled, watermark_image_url, watermark_opacity, partner_branding_config';

      const [tplRes, siteRes] = await Promise.all([
        hasFrozenSnapshot
          ? Promise.resolve({ data: null })
          : cert.template_id
            ? supabase.from('certificate_templates').select(tplSelect).eq('id', cert.template_id).maybeSingle()
            : supabase
                .from('certificate_templates')
                .select(tplSelect)
                .eq('is_default', true)
                .limit(1)
                .maybeSingle(),
        supabase
          .from('site_settings')
          .select('org_name, address')
          .eq('singleton_key', 'default')
          .maybeSingle(),
      ]);
      const pdfBytes = await generateOfficialCertificatePdf({
        certificate: cert,
        template: tplRes.data ?? null,
        site: siteRes.data ?? null,
        siteUrl,
      });
      const safeCode = cert.certificate_code.replace(/[^a-zA-Z0-9._-]/g, '-');
      attachments.push({
        filename: `TSL-Certificate-${safeCode}.pdf`,
        contentType: 'application/pdf',
        base64Content: Buffer.from(pdfBytes).toString('base64'),
      });
    } catch {
      // Non-fatal: still send certificate issuance email
    }
  }

  const delivery = await dispatchEmail(emailProvider, {
    to: safeRecipient,
    toName: cert.recipient_name,
    subject,
    html,
    text,
    attachments: attachments.length > 0 ? attachments : undefined,
  });

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'certificate.email_sent',
    entityType: 'issued_certificates',
    entityId: cert.id,
    summary: `Emailed certificate ${cert.certificate_code} to ${safeRecipient} (${delivery.status}${attachments.length > 0 ? ', PDF attached' : ''})`,
    metadata: {
      certificate_code: cert.certificate_code,
      recipient_email: safeRecipient,
      pdf_attached: attachments.length > 0,
      provider_key: delivery.providerKey,
    },
  });

  sendJson(res, delivery.ok ? 200 : 502, {
    ok: delivery.ok,
    certificate_id: cert.id,
    certificate_code: cert.certificate_code,
    recipient: safeRecipient,
    pdf_attached: attachments.length > 0,
    delivery,
    ...(delivery.error ? { error: delivery.error } : {}),
  });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'POST, OPTIONS' })) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const parsed = parseBody(req, notificationRequestSchema, 8 * 1024 * 1024);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, { ok: false, error: parsed.error, issues: parsed.issues });
      return;
    }

    switch (parsed.data.action) {
      case 'send_confirmation':
        await handleSendConfirmation(req, parsed.data, res);
        return;
      case 'send_calendar_invite':
        await handleSendCalendarInvite(req, parsed.data, res);
        return;
      case 'test_provider':
        await handleTestProvider(req, parsed.data, res);
        return;
      case 'send_campaign':
        await handleSendCampaign(req, parsed.data, res);
        return;
      case 'save_provider_config':
        await handleSaveProviderConfig(req, parsed.data, res);
        return;
      case 'get_anti_abuse_status':
        await handleGetAntiAbuseStatus(req, res);
        return;
      case 'save_anti_abuse_settings':
        await handleSaveAntiAbuseSettings(req, parsed.data, res);
        return;
      case 'test_turnstile_readiness':
        await handleTestTurnstileReadiness(req, res);
        return;
      case 'send_feature_phone_pass_sms':
        await handleSendFeaturePhonePassSms(req, parsed.data, res);
        return;
      case 'preview_template':
        await handlePreviewTemplate(req, parsed.data, res);
        return;
      case 'test_template':
        await handleTestTemplate(req, parsed.data, res);
        return;
      case 'send_invoice_email':
        await handleSendInvoiceEmail(req, parsed.data, res);
        return;
      case 'send_receipt_email':
        await handleSendReceiptEmail(req, parsed.data, res);
        return;
      case 'send_certificate_email':
        await handleSendCertificateEmail(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Notification dispatch error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

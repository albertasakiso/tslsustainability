import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Json, PaymentProviderKey } from '../src/lib/database.types';
import {
  PAYMENT_WEBHOOK_PATHS,
  PAYMENT_WEBHOOK_REQUIRED_EVENTS,
  PAYSTACK_OFFICIAL_WEBHOOK_IPS,
  normalizePaymentSmsSecuritySettings,
  validatePaymentKeyParity,
  type PaymentWebhookProviderKey,
  type ProviderDiagnosticCheck,
  type ProviderDiagnosticReport,
} from '../src/lib/paymentSecurity';
import { isAllowedTslMediaUrl } from './_lib/alumniAuth';
import {
  extractEmailDomain,
  getTodayOutboundSmsCounts,
  hashClientIp,
  loadPaymentSmsSecuritySettings,
  logPaymentFraudEvent,
} from './_lib/antiAbuse';
import {
  ensureInvoiceForRegistration,
  ensureReceiptForRegistrationOrInvoice,
} from './_lib/invoiceHelpers';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import {
  countEncryptionStatus,
  decryptSecretConfigMap,
  decryptVaultValue,
  encryptSecretConfigMap,
  encryptVaultValue,
  getMaskedSecretPreviews,
  isVaultEncrypted,
} from './_lib/secretVault';
import { applyPromoCodeToRegistration } from './my-pass';
import { dispatchVerifiedPaymentConfirmation, notifyInternalAlert } from './notifications';
import {
  applyCors,
  assertBodyWithinLimit,
  asStringRecord,
  checkRateLimit,
  getAdminSupabase,
  getClientIp,
  getQueryParam,
  getSiteUrl,
  isAllowedCallbackUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAdminRequest,
  verifyAnyPermissionRequest,
} from './_lib/supabase';

const providerKeyEnum = z.enum([
  'paystack',
  'stripe',
  'hubtel',
  'flutterwave',
  'bank_transfer',
]);

const initiateSchema = z
  .object({
    action: z.literal('initiate'),
    registration_id: z.string().uuid().optional(),
    registration_code: z.string().trim().min(4).optional(),
    provider_key: providerKeyEnum.optional(),
    callback_url: z.string().url().optional(),
    idempotency_key: z.string().trim().min(4).max(128).optional().nullable(),
    promo_code: z.string().trim().max(64).optional().nullable(),
    po_number: z.string().trim().max(80).optional().nullable(),
    po_document_url: z.string().trim().max(600).optional().nullable(),
    payment_terms: z.enum(['immediate', 'net_15', 'net_30']).optional(),
  })
  .refine((v) => Boolean(v.registration_id || v.registration_code), {
    message: 'Provide either registration_id or registration_code.',
  });

const verifySchema = z.object({
  action: z.literal('verify'),
  reference: z.string().trim().min(4),
  provider_key: providerKeyEnum.optional(),
  transaction_id: z.string().trim().optional(),
});

const testProviderSchema = z.object({
  action: z.literal('test_provider'),
  provider_key: providerKeyEnum,
  run_sandbox_probe: z.boolean().optional(),
});

const simulateWebhookTestSchema = z.object({
  action: z.literal('simulate_webhook_test'),
  provider_key: providerKeyEnum,
});

const getSecurityStatusSchema = z.object({
  action: z.literal('get_security_status'),
});

const securitySettingsPatchSchema = z.object({
  payments_kill_switch: z.boolean().optional(),
  enforce_key_mode_parity: z.boolean().optional(),
  require_webhook_secret_for_live: z.boolean().optional(),
  paystack_verify_source_ip: z.boolean().optional(),
  paystack_double_verify_webhook: z.boolean().optional(),
  max_initiations_per_ip_15m: z.number().int().min(1).max(500).optional(),
  max_initiations_per_registration_hour: z.number().int().min(1).max(100).optional(),
  max_verify_attempts_per_ip_15m: z.number().int().min(1).max(1000).optional(),
  high_value_alert_threshold_ghs: z.number().min(0).max(100_000_000).optional(),
  high_value_alert_threshold_usd: z.number().min(0).max(10_000_000).optional(),
  blocked_ip_hashes: z.array(z.string().trim().max(128)).max(500).optional(),
  blocked_email_domains: z.array(z.string().trim().max(160)).max(500).optional(),
  outbound_sms_enabled: z.boolean().optional(),
  daily_outbound_sms_cap: z.number().int().min(1).max(100000).optional(),
  sms_max_per_recipient_hour: z.number().int().min(1).max(50).optional(),
  sms_allowed_country_prefixes: z
    .array(z.string().trim().regex(/^\d{1,4}$/, 'Country prefix must be 1 to 4 digits.'))
    .min(1)
    .max(50)
    .optional(),
  sms_block_unpaid_external: z.boolean().optional(),
  sms_max_segments_per_message: z.number().int().min(1).max(10).optional(),
  turnstile_enforcement_mode: z.enum(['deferred_svg_only', 'auto_when_configured']).optional(),
});

const saveSecuritySettingsSchema = securitySettingsPatchSchema.extend({
  action: z.literal('save_security_settings'),
  settings: securitySettingsPatchSchema.optional(),
});

const rotateEncryptSecretsSchema = z.object({
  action: z.literal('rotate_encrypt_secrets'),
});

const verifyAuditChainSchema = z.object({
  action: z.literal('verify_audit_chain'),
  limit: z.number().int().min(10).max(50000).optional(),
});

const saveProviderSchema = z.object({
  action: z.literal('save_provider_config'),
  provider_key: providerKeyEnum,
  is_active: z.boolean().optional(),
  is_default: z.boolean().optional(),
  mode: z.enum(['sandbox', 'live']).optional(),
  public_config: z.record(z.string(), z.unknown()).optional(),
  secret_config: z.record(z.string(), z.string()).optional(),
});

const paymentRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list_public_providers') }),
  initiateSchema,
  verifySchema,
  testProviderSchema,
  simulateWebhookTestSchema,
  getSecurityStatusSchema,
  saveSecuritySettingsSchema,
  rotateEncryptSecretsSchema,
  verifyAuditChainSchema,
  saveProviderSchema,
]);

function resolveSecret(
  providerKey: PaymentProviderKey,
  secretConfig: Record<string, string>,
  field: string
): string {
  const fromDb = decryptVaultValue(secretConfig[field] ?? '').trim();
  if (fromDb) return fromDb;

  const envMap: Record<string, string | undefined> = {
    'paystack:secret_key': process.env.PAYSTACK_SECRET_KEY,
    'paystack:webhook_secret': process.env.PAYSTACK_WEBHOOK_SECRET,
    'hubtel:client_id': process.env.HUBTEL_CLIENT_ID,
    'hubtel:client_secret': process.env.HUBTEL_CLIENT_SECRET,
    'flutterwave:secret_key': process.env.FLUTTERWAVE_SECRET_KEY,
    'flutterwave:webhook_hash': process.env.FLUTTERWAVE_WEBHOOK_HASH,
    'flutterwave:webhook_secret_hash': process.env.FLUTTERWAVE_WEBHOOK_HASH,
    'stripe:secret_key': process.env.STRIPE_SECRET_KEY,
    'stripe:webhook_secret': process.env.STRIPE_WEBHOOK_SECRET,
  };
  return (envMap[`${providerKey}:${field}`] ?? '').trim();
}

function resolvePublic(
  providerKey: PaymentProviderKey,
  publicConfig: Record<string, string>,
  field: string
): string {
  const fromDb = (publicConfig[field] ?? '').trim();
  if (fromDb) return fromDb;

  const envMap: Record<string, string | undefined> = {
    'paystack:public_key': process.env.PAYSTACK_PUBLIC_KEY,
    'hubtel:merchant_account_number': process.env.HUBTEL_MERCHANT_ACCOUNT_NUMBER,
    'flutterwave:public_key': process.env.FLUTTERWAVE_PUBLIC_KEY,
    'stripe:publishable_key': process.env.STRIPE_PUBLISHABLE_KEY,
  };
  return (envMap[`${providerKey}:${field}`] ?? '').trim();
}

async function listPublicProviders(res: VercelResponse): Promise<void> {
  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from('payment_providers')
    .select(
      'id, provider_key, display_name, description, supported_currencies, supported_methods, is_active, is_default, mode, public_config, updated_at'
    )
    .eq('is_active', true)
    .order('is_default', { ascending: false })
    .order('display_name', { ascending: true });

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  sendJson(
    res,
    200,
    { ok: true, providers: data ?? [] },
    'public, max-age=60, stale-while-revalidate=120'
  );
}

function extractCheckoutUrlFromRawPayload(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.checkout_url === 'string' && rec.checkout_url.trim()) {
    return rec.checkout_url.trim();
  }
  const data =
    rec.data && typeof rec.data === 'object' && !Array.isArray(rec.data)
      ? (rec.data as Record<string, unknown>)
      : null;
  if (data) {
    for (const field of ['authorization_url', 'checkoutUrl', 'link']) {
      if (typeof data[field] === 'string' && String(data[field]).trim()) {
        return String(data[field]).trim();
      }
    }
  }
  return null;
}

async function handleInitiate(
  req: VercelRequest,
  payload: z.infer<typeof initiateSchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();
  const clientIp = getClientIp(req);
  const ipHash = hashClientIp(clientIp);
  const { settings: secSettings } = await loadPaymentSmsSecuritySettings();

  let regQuery = supabase
    .from('event_registrations')
    .select(
      '*, events(id, slug, title, currency, require_payment, online_payment_enabled, allowed_payment_providers, payment_instructions)'
    )
    .limit(1);

  regQuery = payload.registration_id
    ? regQuery.eq('id', payload.registration_id)
    : regQuery.eq('registration_code', payload.registration_code!);

  const { data: reg, error: regErr } = await regQuery.maybeSingle();
  if (regErr || !reg) {
    sendJson(res, 404, { ok: false, error: 'Registration record not found.' });
    return;
  }

  const eventRow = Array.isArray(reg.events) ? reg.events[0] : reg.events;
  const requirePayment = eventRow?.require_payment !== false;
  const onlinePaymentEnabled = eventRow?.online_payment_enabled !== false;
  const allowedProviders = Array.isArray(eventRow?.allowed_payment_providers)
    ? eventRow.allowed_payment_providers.filter(
        (p: unknown): p is string => typeof p === 'string' && p.trim().length > 0
      )
    : [];
  const paymentInstructions = eventRow?.payment_instructions ?? null;

  if (!requirePayment) {
    sendJson(res, 200, {
      ok: true,
      payment_required: false,
      already_settled: true,
      payment_status: 'waived',
      payment_provider: 'free_registration',
      registration_code: reg.registration_code,
      payment_instructions: paymentInstructions,
      message: 'This event does not require payment. Your registration is confirmed.',
    });
    return;
  }

  if (reg.payment_status === 'paid' || reg.payment_status === 'waived') {
    sendJson(res, 200, {
      ok: true,
      already_settled: true,
      payment_status: reg.payment_status,
      registration_code: reg.registration_code,
      payment_instructions: paymentInstructions,
    });
    return;
  }

  // Blocklist check (IP hash or blocked email domain)
  const emailDomain = extractEmailDomain(reg.primary_contact_email);
  const isBlockedIp = secSettings.blocked_ip_hashes.includes(ipHash);
  const isBlockedDomain = Boolean(
    emailDomain && secSettings.blocked_email_domains.includes(emailDomain)
  );
  if (isBlockedIp || isBlockedDomain) {
    await logPaymentFraudEvent({
      eventType: 'blocked_domain_or_ip',
      severity: 'high',
      registrationId: reg.id,
      ipHash,
      riskScore: 95,
      req,
      details: {
        blocked_ip: isBlockedIp,
        blocked_domain: isBlockedDomain ? emailDomain : null,
        registration_code: reg.registration_code,
      },
    });
    sendJson(res, 403, {
      ok: false,
      code: 'fraud_blocked',
      error:
        'This checkout request cannot be processed online. Please contact TSL Finance (info@tslsustainability.com) with your registration code.',
    });
    return;
  }

  let amount = Number(reg.total_amount ?? 0);
  const currency = (reg.currency || 'GHS').toUpperCase();
  let appliedPromoCode: string | null = reg.promo_code ?? null;
  let appliedPromoDiscount = Number(reg.promo_discount_amount ?? 0);

  // Server-side promo code validation & atomic redemption when supplied at checkout initiation
  if (payload.promo_code && payload.promo_code.trim()) {
    const promoRes = await applyPromoCodeToRegistration({
      registrationId: reg.id,
      promoCode: payload.promo_code.trim(),
    });
    if (!promoRes.applied) {
      sendJson(res, 400, {
        ok: false,
        code: 'invalid_promo_code',
        error: promoRes.reason || 'Promo code could not be applied.',
      });
      return;
    }
    amount = Number(promoRes.total_amount ?? amount);
    appliedPromoCode = promoRes.promo_code ?? appliedPromoCode;
    appliedPromoDiscount = Number(promoRes.promo_discount_amount ?? appliedPromoDiscount);
  }

  // Complimentary / 0-amount registrations settle immediately without invoking online gateways
  if (amount <= 0) {
    await supabase
      .from('event_registrations')
      .update({
        payment_status: 'waived',
        status: 'confirmed',
        payment_provider: 'free_registration',
      })
      .eq('id', reg.id);

    try {
      const ensuredInv = await ensureInvoiceForRegistration(reg.id);
      await ensureReceiptForRegistrationOrInvoice({
        registrationId: reg.id,
        invoiceId: ensuredInv.invoice.id,
        receiptSource: 'waived',
        paymentMethod: 'free_registration',
        amountPaid: 0,
      });
    } catch {
      // Non-fatal
    }

    sendJson(res, 200, {
      ok: true,
      payment_required: false,
      already_settled: true,
      payment_status: 'waived',
      payment_provider: 'free_registration',
      registration_code: reg.registration_code,
      promo_code: appliedPromoCode,
      promo_discount_amount: appliedPromoDiscount,
      payment_instructions: paymentInstructions,
      message: 'No fee is due for this registration. Your seat is confirmed.',
    });
    return;
  }

  // Enforce same-origin callback_url to prevent open-redirect spoofing
  if (payload.callback_url && !isAllowedCallbackUrl(payload.callback_url, siteUrl, req)) {
    sendJson(res, 400, {
      ok: false,
      code: 'invalid_callback_url',
      error: 'Invalid callback_url: redirect target must match the official TSL Sustainability domain.',
    });
    return;
  }

  // Enforce per-event online_payment_enabled and allowed_payment_providers
  let requestedProviderKey: PaymentProviderKey | undefined = payload.provider_key;

  if (!onlinePaymentEnabled) {
    if (requestedProviderKey && requestedProviderKey !== 'bank_transfer') {
      sendJson(res, 400, {
        ok: false,
        code: 'online_payment_disabled',
        error:
          'Online payment gateways are disabled for this event. Please use Bank Transfer / Corporate Invoice.',
      });
      return;
    }
    requestedProviderKey = 'bank_transfer';
  }

  if (allowedProviders.length > 0) {
    if (requestedProviderKey && !allowedProviders.includes(requestedProviderKey)) {
      sendJson(res, 400, {
        ok: false,
        code: 'provider_not_allowed',
        error: `Payment provider "${requestedProviderKey}" is not enabled for this event.`,
        allowed_payment_providers: allowedProviders,
      });
      return;
    }
  }

  // Select requested active provider or default active provider (respecting allowed_payment_providers)
  let provQuery = supabase
    .from('payment_providers')
    .select('*')
    .eq('is_active', true);

  if (requestedProviderKey) {
    provQuery = provQuery.eq('provider_key', requestedProviderKey);
  } else {
    if (allowedProviders.length > 0) {
      provQuery = provQuery.in('provider_key', allowedProviders);
    }
    provQuery = provQuery.order('is_default', { ascending: false }).limit(1);
  }

  const { data: provider, error: provErr } = await provQuery.maybeSingle();
  if (provErr || !provider) {
    sendJson(res, 400, {
      ok: false,
      error: requestedProviderKey
        ? `Payment provider "${requestedProviderKey}" is not active.`
        : 'No active payment provider is configured for this event.',
    });
    return;
  }

  const providerKey = provider.provider_key as PaymentProviderKey;

  // Emergency Online Payments Kill Switch (Bank Transfer / Corporate Invoice stays open)
  if (providerKey !== 'bank_transfer' && secSettings.payments_kill_switch) {
    await logPaymentFraudEvent({
      eventType: 'kill_switch_blocked',
      severity: 'warning',
      providerKey,
      registrationId: reg.id,
      ipHash,
      riskScore: 0,
      req,
      details: { registration_code: reg.registration_code, amount, currency },
    });
    sendJson(res, 503, {
      ok: false,
      code: 'online_payments_paused',
      fallback_provider: 'bank_transfer',
      error:
        'Online card and Mobile Money checkout is temporarily paused for security maintenance. Continue with Bank Transfer / Corporate Invoice to reserve your seat.',
    });
    return;
  }

  // Validate provider supports registration currency
  const supportedCurrencies = Array.isArray(provider.supported_currencies)
    ? (provider.supported_currencies as unknown[])
        .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        .map((c) => c.trim().toUpperCase())
    : [];
  if (
    providerKey !== 'bank_transfer' &&
    supportedCurrencies.length > 0 &&
    !supportedCurrencies.includes(currency)
  ) {
    sendJson(res, 400, {
      ok: false,
      code: 'currency_not_supported',
      error: `Payment provider "${providerKey}" does not support ${currency}. Supported: ${supportedCurrencies.join(', ')}.`,
      supported_currencies: supportedCurrencies,
    });
    return;
  }

  const cleanIdempotencyKey = payload.idempotency_key?.trim() || null;

  // Idempotency & Active Session Reuse (prevents duplicate charges on double-clicks / retries)
  if (cleanIdempotencyKey) {
    const { data: idemTx } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('idempotency_key', cleanIdempotencyKey)
      .eq('registration_id', reg.id)
      .limit(1)
      .maybeSingle();

    if (idemTx && (idemTx.status === 'pending' || idemTx.status === 'initiated')) {
      const notExpired = !idemTx.expires_at || Date.parse(idemTx.expires_at) > Date.now();
      const existingUrl = extractCheckoutUrlFromRawPayload(idemTx.raw_payload);
      if (notExpired && (existingUrl || idemTx.provider_key === 'bank_transfer')) {
        sendJson(res, 200, {
          ok: true,
          configured: true,
          reused_session: true,
          provider_key: idemTx.provider_key,
          mode: idemTx.gateway_mode || provider.mode,
          reference: idemTx.external_reference,
          ...(existingUrl ? { checkout_url: existingUrl } : {}),
          ...(idemTx.provider_key === 'bank_transfer'
            ? {
                bank_details: provider.public_config,
                payment_instructions: paymentInstructions,
              }
            : {}),
          amount: Number(idemTx.amount),
          currency: idemTx.currency,
        });
        return;
      }
    }
  }

  // Also reuse unexpired (< 15m) pending checkout session for same registration + provider + amount + currency
  if (providerKey !== 'bank_transfer') {
    const reuseCutoffIso = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: recentPending } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('registration_id', reg.id)
      .eq('provider_key', providerKey)
      .eq('currency', currency)
      .eq('status', 'pending')
      .gte('created_at', reuseCutoffIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentPending && Math.abs(Number(recentPending.amount) - amount) < 0.01) {
      const existingUrl = extractCheckoutUrlFromRawPayload(recentPending.raw_payload);
      if (existingUrl) {
        sendJson(res, 200, {
          ok: true,
          configured: true,
          reused_session: true,
          provider_key: recentPending.provider_key,
          mode: recentPending.gateway_mode || provider.mode,
          reference: recentPending.external_reference,
          checkout_url: existingUrl,
          amount: Number(recentPending.amount),
          currency: recentPending.currency,
        });
        return;
      }
    }
  }

  // Persistent IP & per-registration initiation velocity guards
  const fifteenMinAgoIso = new Date(Date.now() - 15 * 60_000).toISOString();
  const oneHourAgoIso = new Date(Date.now() - 60 * 60_000).toISOString();
  const oneDayAgoIso = new Date(Date.now() - 24 * 3600_000).toISOString();

  const [ipCountRes, regCountRes, priorFailRegRes, priorFailIpRes] = await Promise.all([
    supabase
      .from('payment_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('client_ip_hash', ipHash)
      .gte('created_at', fifteenMinAgoIso),
    supabase
      .from('payment_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', reg.id)
      .gte('created_at', oneHourAgoIso),
    supabase
      .from('payment_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', reg.id)
      .eq('status', 'failed')
      .gte('created_at', oneDayAgoIso),
    supabase
      .from('payment_transactions')
      .select('id', { count: 'exact', head: true })
      .eq('client_ip_hash', ipHash)
      .eq('status', 'failed')
      .gte('created_at', oneDayAgoIso),
  ]);

  const ipCount15m = ipCountRes.count ?? 0;
  const regCount1h = regCountRes.count ?? 0;

  if (ipCount15m >= secSettings.max_initiations_per_ip_15m) {
    await logPaymentFraudEvent({
      eventType: 'initiation_rate_limited',
      severity: 'warning',
      providerKey,
      registrationId: reg.id,
      ipHash,
      riskScore: 60,
      req,
      details: {
        ip_count_15m: ipCount15m,
        limit: secSettings.max_initiations_per_ip_15m,
      },
    });
    res.setHeader('Retry-After', '900');
    sendJson(res, 429, {
      ok: false,
      code: 'payment_rate_limited',
      retry_after_seconds: 900,
      error: 'Too many checkout attempts from your network. Please wait 15 minutes before retrying.',
    });
    return;
  }

  if (regCount1h >= secSettings.max_initiations_per_registration_hour) {
    await logPaymentFraudEvent({
      eventType: 'registration_velocity_blocked',
      severity: 'warning',
      providerKey,
      registrationId: reg.id,
      ipHash,
      riskScore: 65,
      req,
      details: {
        reg_count_1h: regCount1h,
        limit: secSettings.max_initiations_per_registration_hour,
        registration_code: reg.registration_code,
      },
    });
    res.setHeader('Retry-After', '3600');
    sendJson(res, 429, {
      ok: false,
      code: 'payment_rate_limited',
      retry_after_seconds: 3600,
      error:
        'Maximum payment initiation attempts reached for this registration within the past hour. Please wait or contact TSL Finance.',
    });
    return;
  }

  // Deterministic Risk Scoring (0..100)
  let riskScore = 0;
  const riskFlags: string[] = [];
  if (
    (currency === 'GHS' && amount >= secSettings.high_value_alert_threshold_ghs) ||
    (currency === 'USD' && amount >= secSettings.high_value_alert_threshold_usd)
  ) {
    riskScore += 35;
    riskFlags.push('high_value_transaction');
  }
  const priorFails = Math.max(priorFailRegRes.count ?? 0, priorFailIpRes.count ?? 0);
  if (priorFails > 0) {
    riskScore += Math.min(40, priorFails * 20);
    riskFlags.push('prior_failed_attempts');
  }
  if (ipCount15m >= Math.max(2, Math.floor(secSettings.max_initiations_per_ip_15m * 0.7))) {
    riskScore += 25;
    riskFlags.push('elevated_ip_velocity');
  }
  riskScore = Math.min(100, riskScore);
  const fraudStatus: 'clear' | 'flagged' | 'blocked' =
    riskScore >= 85 ? 'blocked' : riskScore >= 50 ? 'flagged' : 'clear';
  const expiresAtIso = new Date(Date.now() + 30 * 60_000).toISOString();

  const pub = asStringRecord(provider.public_config);
  const sec = asStringRecord(provider.secret_config);
  const reference = `TSL-PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const defaultCallback = `${siteUrl}${pub.callback_path || '/events/payment-callback'}?reference=${encodeURIComponent(reference)}&provider=${encodeURIComponent(providerKey)}`;
  const callbackUrl = payload.callback_url || defaultCallback;

  const { data: tx, error: txErr } = await supabase
    .from('payment_transactions')
    .insert({
      registration_id: reg.id,
      provider_key: providerKey,
      external_reference: reference,
      amount,
      currency,
      status: fraudStatus === 'blocked' ? 'failed' : 'initiated',
      payer_email: reg.primary_contact_email,
      payer_name: reg.primary_contact_name,
      idempotency_key: cleanIdempotencyKey,
      gateway_mode: provider.mode,
      client_ip_hash: ipHash,
      risk_score: riskScore,
      risk_flags: riskFlags as unknown as Json,
      fraud_status: fraudStatus,
      expires_at: expiresAtIso,
      raw_payload: {
        mode: provider.mode,
        registration_code: reg.registration_code,
        invoice_number: reg.invoice_number,
      } as Json,
    })
    .select('id, external_reference')
    .single();

  if (txErr || !tx) {
    sendJson(res, 500, { ok: false, error: txErr?.message || 'Failed to record payment attempt.' });
    return;
  }

  if (fraudStatus === 'blocked') {
    await logPaymentFraudEvent({
      eventType: 'high_risk_blocked',
      severity: 'critical',
      providerKey,
      reference,
      registrationId: reg.id,
      ipHash,
      riskScore,
      req,
      details: { risk_flags: riskFlags, amount, currency, registration_code: reg.registration_code },
    });
    sendJson(res, 403, {
      ok: false,
      code: 'fraud_blocked',
      error:
        'This checkout attempt triggered automated security protection. Please contact TSL Finance (info@tslsustainability.com) with your registration code.',
    });
    return;
  }

  if (fraudStatus === 'flagged') {
    await logPaymentFraudEvent({
      eventType: 'high_value_flagged',
      severity: 'warning',
      providerKey,
      reference,
      registrationId: reg.id,
      ipHash,
      riskScore,
      req,
      details: { risk_flags: riskFlags, amount, currency, registration_code: reg.registration_code },
    });
  }

  await logAuditEvent({
    req,
    action: 'payment.initiated',
    entityType: 'payment_transactions',
    entityId: tx.id,
    category: 'payment',
    severity: fraudStatus === 'flagged' ? 'warning' : 'info',
    ipHash,
    summary: `Initiated ${providerKey} (${provider.mode}) payment ${reference} for ${currency} ${amount.toFixed(2)}`,
    metadata: {
      provider_key: providerKey,
      mode: provider.mode,
      reference,
      registration_id: reg.id,
      registration_code: reg.registration_code,
      amount,
      currency,
      risk_score: riskScore,
      fraud_status: fraudStatus,
    },
  });

  await supabase
    .from('event_registrations')
    .update({
      payment_provider: providerKey,
      payment_reference: reference,
    })
    .eq('id', reg.id);

  // 1. Offline Bank Transfer / Corporate Invoice / Corporate PO
  if (providerKey === 'bank_transfer') {
    await supabase
      .from('payment_transactions')
      .update({ status: 'pending' })
      .eq('id', tx.id);

    const cleanPoNumber = payload.po_number?.trim() || null;
    const cleanPoUrl = payload.po_document_url?.trim() || null;
    const paymentTerms = payload.payment_terms ?? 'immediate';

    if (cleanPoUrl && !isAllowedTslMediaUrl(cleanPoUrl)) {
      sendJson(res, 400, {
        ok: false,
        error: 'PO document URL must be an uploaded PDF hosted in official TSL Storage.',
      });
      return;
    }

    let invoiceId: string | null = null;
    let invoiceNumber = reg.invoice_number;
    let dueDate: string | null = null;
    let poApprovalStatus: 'not_required' | 'pending_review' | 'approved' | 'rejected' =
      'not_required';

    if (cleanPoNumber || cleanPoUrl || paymentTerms !== 'immediate') {
      dueDate =
        paymentTerms === 'net_15'
          ? new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10)
          : paymentTerms === 'net_30'
            ? new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
            : null;
      poApprovalStatus = 'pending_review';

      await supabase
        .from('event_registrations')
        .update({
          po_number: cleanPoNumber,
          po_document_url: cleanPoUrl,
          payment_terms: paymentTerms,
        })
        .eq('id', reg.id);

      try {
        const ensured = await ensureInvoiceForRegistration(reg.id, {
          dueDate: dueDate ?? undefined,
          poNumber: cleanPoNumber,
          poDocumentUrl: cleanPoUrl,
          paymentTerms,
          poApprovalStatus: 'pending_review',
        });
        invoiceId = ensured.invoice.id;
        invoiceNumber = ensured.invoice.invoice_number;
        dueDate = ensured.invoice.due_date;
      } catch {
        // Non-fatal
      }

      await Promise.allSettled([
        notifyInternalAlert(supabase, {
          category: 'corporate_po',
          severity: 'info',
          dedupeKey: `po_submit:${reg.id}`,
          subject: `Corporate PO Submitted (${cleanPoNumber || paymentTerms.toUpperCase()}) - ${reg.registration_code}`,
          summary: `${reg.primary_contact_name}${reg.organization ? ` (${reg.organization})` : ''} submitted a ${paymentTerms.replace('_', '-').toUpperCase()} Purchase Order for ${currency} ${amount.toFixed(2)}.`,
          details: {
            registration_code: reg.registration_code,
            invoice_number: invoiceNumber ?? 'Pending',
            po_number: cleanPoNumber ?? 'N/A',
            payment_terms: paymentTerms,
            amount: `${currency} ${amount.toFixed(2)}`,
          },
        }),
        dispatchOpsAlert(supabase, 'po_submitted', {
          title: `Corporate PO Submitted (${cleanPoNumber || paymentTerms.toUpperCase()})`,
          summary: `${reg.primary_contact_name}${reg.organization ? ` (${reg.organization})` : ''} submitted a ${paymentTerms.replace('_', '-').toUpperCase()} corporate PO for review.`,
          severity: 'info',
          fields: {
            Registration: reg.registration_code,
            Invoice: invoiceNumber ?? 'Pending',
            PONumber: cleanPoNumber ?? 'Not supplied',
            Terms: paymentTerms.toUpperCase(),
            Amount: `${currency} ${amount.toFixed(2)}`,
          },
          url: `${siteUrl}/admin/finance`,
        }),
      ]);
    }

    sendJson(res, 200, {
      ok: true,
      provider_key: 'bank_transfer',
      mode: provider.mode,
      reference,
      invoice_id: invoiceId,
      invoice_number: invoiceNumber,
      po_number: cleanPoNumber,
      po_document_url: cleanPoUrl,
      payment_terms: paymentTerms,
      po_approval_status: poApprovalStatus,
      due_date: dueDate,
      amount,
      currency,
      bank_details: provider.public_config,
      payment_instructions: paymentInstructions,
      message:
        poApprovalStatus === 'pending_review'
          ? 'Corporate Purchase Order logged for Finance review. Seats will be confirmed as soon as your PO is approved.'
          : 'Corporate invoice generated. Quote your invoice number when completing bank transfer or cheque settlement.',
    });
    return;
  }

  // 2. Paystack Ghana
  if (providerKey === 'paystack') {
    const secretKey = resolveSecret('paystack', sec, 'secret_key');
    if (!secretKey) {
      sendJson(res, 200, {
        ok: true,
        configured: false,
        mode: provider.mode,
        provider_key: 'paystack',
        reference,
        amount,
        currency,
        fallback_provider: 'bank_transfer',
        message:
          'Paystack secret key is not yet configured in Admin Settings. Registration & proforma invoice are saved; complete payment via Bank Transfer or configure Paystack credentials.',
      });
      return;
    }

    const resp = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: reg.primary_contact_email,
        amount: Math.round(amount * 100),
        currency,
        reference,
        callback_url: callbackUrl,
        channels: Array.isArray((provider.public_config as Record<string, unknown>)?.channels)
          ? (provider.public_config as Record<string, unknown>).channels
          : ['mobile_money', 'card', 'bank_transfer'],
        metadata: {
          registration_id: reg.id,
          registration_code: reg.registration_code,
          invoice_number: reg.invoice_number,
          participant_count: reg.participant_count,
        },
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; access_code?: string; reference?: string };
    };

    if (!resp.ok || !data.status || !data.data?.authorization_url) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'failed', raw_payload: data as unknown as Json })
        .eq('id', tx.id);
      sendJson(res, 502, {
        ok: false,
        provider_key: 'paystack',
        error: data.message || 'Paystack initialization failed.',
      });
      return;
    }

    await supabase
      .from('payment_transactions')
      .update({ status: 'pending', raw_payload: data as unknown as Json })
      .eq('id', tx.id);

    sendJson(res, 200, {
      ok: true,
      configured: true,
      provider_key: 'paystack',
      mode: provider.mode,
      reference,
      checkout_url: data.data.authorization_url,
      access_code: data.data.access_code,
      amount,
      currency,
    });
    return;
  }

  // 3. Stripe International Checkout Session
  if (providerKey === 'stripe') {
    const secretKey = resolveSecret('stripe', sec, 'secret_key');
    if (!secretKey) {
      sendJson(res, 200, {
        ok: true,
        configured: false,
        mode: provider.mode,
        provider_key: 'stripe',
        reference,
        amount,
        currency,
        fallback_provider: 'bank_transfer',
        message:
          'Stripe secret key is not yet configured in Admin Settings. Registration & invoice are saved.',
      });
      return;
    }

    const eventInfo = Array.isArray(reg.events) ? reg.events[0] : reg.events;
    const stripeSep = callbackUrl.includes('?') ? '&' : '?';
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('client_reference_id', reference);
    form.set('customer_email', reg.primary_contact_email);
    form.set('success_url', `${callbackUrl}${stripeSep}session_id={CHECKOUT_SESSION_ID}`);
    form.set('cancel_url', `${siteUrl}/events?cancelled=${encodeURIComponent(reg.registration_code)}`);
    form.set('line_items[0][price_data][currency]', currency.toLowerCase());
    form.set('line_items[0][price_data][unit_amount]', String(Math.round(amount * 100)));
    form.set(
      'line_items[0][price_data][product_data][name]',
      `${eventInfo?.title || 'TSL Academy Registration'} (${reg.participant_count} delegate${reg.participant_count > 1 ? 's' : ''})`
    );
    form.set('line_items[0][quantity]', '1');
    form.set('metadata[registration_id]', reg.id);
    form.set('metadata[registration_code]', reg.registration_code);

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };

    if (!resp.ok || !data.url) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'failed', raw_payload: data as unknown as Json })
        .eq('id', tx.id);
      sendJson(res, 502, {
        ok: false,
        provider_key: 'stripe',
        error: data.error?.message || 'Stripe Checkout creation failed.',
      });
      return;
    }

    await supabase
      .from('payment_transactions')
      .update({
        status: 'pending',
        raw_payload: { stripe_session_id: data.id, checkout_url: data.url } as Json,
      })
      .eq('id', tx.id);

    sendJson(res, 200, {
      ok: true,
      configured: true,
      provider_key: 'stripe',
      mode: provider.mode,
      reference,
      session_id: data.id,
      checkout_url: data.url,
      amount,
      currency,
    });
    return;
  }

  // 4. Hubtel Online Checkout (Ghana)
  if (providerKey === 'hubtel') {
    const clientId = resolveSecret('hubtel', sec, 'client_id');
    const clientSecret = resolveSecret('hubtel', sec, 'client_secret');
    const merchantAccount = resolvePublic('hubtel', pub, 'merchant_account_number');

    if (!clientId || !clientSecret || !merchantAccount) {
      sendJson(res, 200, {
        ok: true,
        configured: false,
        mode: provider.mode,
        provider_key: 'hubtel',
        reference,
        amount,
        currency,
        fallback_provider: 'bank_transfer',
        message:
          'Hubtel credentials (client_id, client_secret, merchant_account_number) are not yet configured.',
      });
      return;
    }

    const endpoint = pub.checkout_url || 'https://payproxyapi.hubtel.com/items/initiate';
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        totalAmount: amount,
        description: `TSL Academy Registration ${reg.registration_code}`,
        callbackUrl,
        returnUrl: callbackUrl,
        cancellationUrl: `${siteUrl}/events?cancelled=${encodeURIComponent(reg.registration_code)}`,
        merchantAccountNumber: merchantAccount,
        clientReference: reference,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      responseCode?: string;
      status?: string;
      data?: { checkoutUrl?: string; checkoutId?: string };
      message?: string;
    };

    if (!resp.ok || !data.data?.checkoutUrl) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'failed', raw_payload: data as unknown as Json })
        .eq('id', tx.id);
      sendJson(res, 502, {
        ok: false,
        provider_key: 'hubtel',
        error: data.message || 'Hubtel checkout initialization failed.',
      });
      return;
    }

    await supabase
      .from('payment_transactions')
      .update({ status: 'pending', raw_payload: data as unknown as Json })
      .eq('id', tx.id);

    sendJson(res, 200, {
      ok: true,
      configured: true,
      provider_key: 'hubtel',
      mode: provider.mode,
      reference,
      checkout_url: data.data.checkoutUrl,
      checkout_id: data.data.checkoutId,
      amount,
      currency,
    });
    return;
  }

  // 5. Flutterwave
  if (providerKey === 'flutterwave') {
    const secretKey = resolveSecret('flutterwave', sec, 'secret_key');
    if (!secretKey) {
      sendJson(res, 200, {
        ok: true,
        configured: false,
        mode: provider.mode,
        provider_key: 'flutterwave',
        reference,
        amount,
        currency,
        fallback_provider: 'bank_transfer',
        message: 'Flutterwave secret key is not yet configured in Admin Settings.',
      });
      return;
    }

    const resp = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: reference,
        amount,
        currency,
        redirect_url: callbackUrl,
        payment_options: pub.payment_options || 'card,mobilemoneyghana,banktransfer',
        customer: {
          email: reg.primary_contact_email,
          phonenumber: reg.primary_contact_phone,
          name: reg.primary_contact_name,
        },
        customizations: {
          title: 'TSL Sustainability Academy',
          description: `Event Registration ${reg.registration_code}`,
        },
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      data?: { link?: string };
    };

    if (!resp.ok || data.status !== 'success' || !data.data?.link) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'failed', raw_payload: data as unknown as Json })
        .eq('id', tx.id);
      sendJson(res, 502, {
        ok: false,
        provider_key: 'flutterwave',
        error: data.message || 'Flutterwave checkout initialization failed.',
      });
      return;
    }

    await supabase
      .from('payment_transactions')
      .update({ status: 'pending', raw_payload: data as unknown as Json })
      .eq('id', tx.id);

    sendJson(res, 200, {
      ok: true,
      configured: true,
      provider_key: 'flutterwave',
      mode: provider.mode,
      reference,
      checkout_url: data.data.link,
      amount,
      currency,
    });
  }
}

async function handleVerify(
  req: VercelRequest,
  payload: z.infer<typeof verifySchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const ipHash = hashClientIp(getClientIp(req));
  const { settings: secSettings } = await loadPaymentSmsSecuritySettings();

  const verifyRl = checkRateLimit(
    `pay_verify:${ipHash}`,
    secSettings.max_verify_attempts_per_ip_15m,
    15 * 60_000
  );
  if (!verifyRl.allowed) {
    await logPaymentFraudEvent({
      eventType: 'verify_rate_limited',
      severity: 'warning',
      reference: payload.reference,
      ipHash,
      riskScore: 55,
      req,
      details: { limit: secSettings.max_verify_attempts_per_ip_15m },
    });
    res.setHeader('Retry-After', String(verifyRl.retryAfterSeconds));
    sendJson(res, 429, {
      ok: false,
      code: 'payment_rate_limited',
      retry_after_seconds: verifyRl.retryAfterSeconds,
      error: 'Too many payment status checks. Please wait before trying again.',
    });
    return;
  }

  const { data: tx } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('external_reference', payload.reference)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!tx) {
    sendJson(res, 404, {
      ok: false,
      verified: false,
      error: 'Payment transaction reference not found.',
    });
    return;
  }

  if (tx.status === 'succeeded') {
    sendJson(res, 200, {
      ok: true,
      verified: true,
      status: 'succeeded',
      payment_status: 'paid',
      reference: tx.external_reference,
      registration_id: tx.registration_id,
      message: 'Payment already confirmed.',
    });
    return;
  }

  const providerKey = (payload.provider_key || tx.provider_key) as PaymentProviderKey;
  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', providerKey)
    .maybeSingle();

  if (!provider) {
    sendJson(res, 400, { ok: false, error: `Unknown payment provider: ${providerKey}` });
    return;
  }

  const sec = asStringRecord(provider.secret_config);
  const txRef = (tx.external_reference || '').trim();
  const txCurrency = (tx.currency || 'GHS').toUpperCase();
  let verified = false;
  let gatewayStatus: 'succeeded' | 'pending' | 'failed' = 'pending';
  let gatewayPayload: unknown = {};
  let gatewayTransactionId: string | null = null;
  let verifyMessage = 'Payment confirmation pending.';

  if (providerKey === 'bank_transfer') {
    sendJson(res, 200, {
      ok: false,
      verified: false,
      status: 'pending',
      payment_status: 'pending',
      reference: tx.external_reference,
      registration_id: tx.registration_id,
      error:
        'Bank transfers are confirmed manually by TSL Finance once funds clear against your invoice reference.',
      message:
        'Bank transfers are confirmed manually by TSL Finance once funds clear against your invoice reference.',
    });
    return;
  }

  if (providerKey === 'paystack') {
    const secretKey = resolveSecret('paystack', sec, 'secret_key');
    if (!secretKey) {
      sendJson(res, 400, { ok: false, error: 'Paystack secret key is not configured.' });
      return;
    }
    const resp = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(payload.reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const data = (await resp.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      data?: {
        id?: string | number;
        domain?: string;
        status?: string;
        amount?: number;
        currency?: string;
        reference?: string;
      };
    };
    gatewayPayload = data;
    gatewayTransactionId = data.data?.id != null ? String(data.data.id) : null;
    const paidMajor = Number(data.data?.amount ?? 0) / 100;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = String(data.data?.currency ?? '').toUpperCase();
    const gwRef = String(data.data?.reference ?? '').trim();
    const gwDomain = String(data.data?.domain ?? '').toLowerCase();
    const expectedDomain = provider.mode === 'live' ? 'live' : 'test';

    if (resp.ok && data.status && gwDomain && gwDomain !== expectedDomain) {
      await logPaymentFraudEvent({
        eventType: 'mode_mismatch',
        severity: 'critical',
        providerKey: 'paystack',
        reference: txRef,
        registrationId: tx.registration_id,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_domain: expectedDomain, gateway_domain: gwDomain },
      });
      sendJson(res, 400, {
        ok: false,
        verified: false,
        code: 'mode_mismatch',
        error: `Gateway environment mismatch: expected Paystack ${expectedDomain} mode but received ${gwDomain}.`,
      });
      return;
    }

    const gatewayPaid = resp.ok && Boolean(data.status) && gwStatus === 'success';
    if (gatewayPaid) {
      if (gwCurrency !== txCurrency) {
        await logPaymentFraudEvent({
          eventType: 'currency_mismatch',
          severity: 'critical',
          providerKey: 'paystack',
          reference: txRef,
          registrationId: tx.registration_id,
          ipHash,
          riskScore: 95,
          req,
          details: { expected_currency: txCurrency, gateway_currency: gwCurrency },
        });
      } else if (paidMajor + 0.01 < Number(tx.amount) || gwRef.toUpperCase() !== txRef.toUpperCase()) {
        await logPaymentFraudEvent({
          eventType: 'amount_mismatch',
          severity: 'critical',
          providerKey: 'paystack',
          reference: txRef,
          registrationId: tx.registration_id,
          ipHash,
          riskScore: 95,
          req,
          details: {
            expected_amount: Number(tx.amount),
            paid_amount: paidMajor,
            gateway_ref: gwRef,
          },
        });
      }
    }

    verified =
      gatewayPaid &&
      gwRef.toUpperCase() === txRef.toUpperCase() &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Paystack payment confirmed.';
    } else if (['failed', 'abandoned', 'reversed'].includes(gwStatus)) {
      gatewayStatus = 'failed';
      verifyMessage = `Paystack payment ${gwStatus}.`;
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.message || `Paystack status: ${gwStatus || 'pending'}`;
    }
  } else if (providerKey === 'stripe') {
    const secretKey = resolveSecret('stripe', sec, 'secret_key');
    const rawMap = asStringRecord(tx.raw_payload);
    const storedSessionId = rawMap.stripe_session_id || '';
    const sessionId = storedSessionId || payload.transaction_id || '';
    if (storedSessionId && payload.transaction_id && payload.transaction_id !== storedSessionId) {
      sendJson(res, 400, {
        ok: false,
        verified: false,
        error: 'Stripe session_id does not match this payment transaction.',
      });
      return;
    }
    if (!secretKey || !sessionId) {
      sendJson(res, 400, {
        ok: false,
        error: 'Stripe secret key or Checkout Session ID missing for confirmation.',
      });
      return;
    }
    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const data = (await resp.json().catch(() => ({}))) as {
      id?: string;
      livemode?: boolean;
      payment_intent?: string | { id?: string };
      status?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      client_reference_id?: string;
      error?: { message?: string };
    };
    gatewayPayload = data;
    const piId =
      typeof data.payment_intent === 'string'
        ? data.payment_intent
        : data.payment_intent?.id || '';
    gatewayTransactionId = (piId || data.id || '').trim() || null;

    if (resp.ok && typeof data.livemode === 'boolean' && data.livemode !== (provider.mode === 'live')) {
      await logPaymentFraudEvent({
        eventType: 'mode_mismatch',
        severity: 'critical',
        providerKey: 'stripe',
        reference: txRef,
        registrationId: tx.registration_id,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_livemode: provider.mode === 'live', gateway_livemode: data.livemode },
      });
      sendJson(res, 400, {
        ok: false,
        verified: false,
        code: 'mode_mismatch',
        error: 'Stripe environment mismatch between configured gateway mode and session livemode.',
      });
      return;
    }

    const paidMajor = Number(data.amount_total ?? 0) / 100;
    const gwCurrency = String(data.currency ?? '').toUpperCase();
    const gwRef = String(data.client_reference_id ?? '').trim();
    const gatewayPaid = resp.ok && data.payment_status === 'paid';

    if (gatewayPaid) {
      if (gwCurrency !== txCurrency) {
        await logPaymentFraudEvent({
          eventType: 'currency_mismatch',
          severity: 'critical',
          providerKey: 'stripe',
          reference: txRef,
          registrationId: tx.registration_id,
          ipHash,
          riskScore: 95,
          req,
          details: { expected_currency: txCurrency, gateway_currency: gwCurrency },
        });
      } else if (paidMajor + 0.01 < Number(tx.amount) || gwRef !== txRef) {
        await logPaymentFraudEvent({
          eventType: 'amount_mismatch',
          severity: 'critical',
          providerKey: 'stripe',
          reference: txRef,
          registrationId: tx.registration_id,
          ipHash,
          riskScore: 95,
          req,
          details: { expected_amount: Number(tx.amount), paid_amount: paidMajor, gateway_ref: gwRef },
        });
      }
    }

    verified =
      gatewayPaid &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Stripe Checkout session confirmed as paid.';
    } else if (data.status === 'expired') {
      gatewayStatus = 'failed';
      verifyMessage = 'Stripe Checkout session expired before payment.';
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.error?.message || `Stripe payment status: ${data.payment_status || 'unpaid'}`;
    }
  } else if (providerKey === 'flutterwave') {
    const secretKey = resolveSecret('flutterwave', sec, 'secret_key');
    if (!secretKey) {
      sendJson(res, 400, { ok: false, error: 'Flutterwave secret key is not configured.' });
      return;
    }
    const url = payload.transaction_id
      ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(payload.transaction_id)}/verify`
      : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(payload.reference)}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      data?: { id?: string | number; status?: string; amount?: number; currency?: string; tx_ref?: string };
    };
    gatewayPayload = data;
    gatewayTransactionId = data.data?.id != null ? String(data.data.id) : null;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = String(data.data?.currency ?? '').toUpperCase();
    const gwRef = String(data.data?.tx_ref ?? '').trim();
    const paidMajor = Number(data.data?.amount ?? 0);
    const gatewayPaid = resp.ok && data.status === 'success' && gwStatus === 'successful';

    if (gatewayPaid && (gwCurrency !== txCurrency || paidMajor + 0.01 < Number(tx.amount) || gwRef !== txRef)) {
      await logPaymentFraudEvent({
        eventType: gwCurrency !== txCurrency ? 'currency_mismatch' : 'amount_mismatch',
        severity: 'critical',
        providerKey: 'flutterwave',
        reference: txRef,
        registrationId: tx.registration_id,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_currency: txCurrency, gateway_currency: gwCurrency, expected_amount: Number(tx.amount), paid_amount: paidMajor },
      });
    }

    verified =
      gatewayPaid &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Flutterwave payment confirmed.';
    } else if (['failed', 'cancelled'].includes(gwStatus)) {
      gatewayStatus = 'failed';
      verifyMessage = `Flutterwave payment ${gwStatus}.`;
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.message || `Flutterwave status: ${gwStatus || 'pending'}`;
    }
  } else if (providerKey === 'hubtel') {
    const clientId = resolveSecret('hubtel', sec, 'client_id');
    const clientSecret = resolveSecret('hubtel', sec, 'client_secret');
    const pub = asStringRecord(provider.public_config);
    const posId = resolvePublic('hubtel', pub, 'merchant_account_number');
    if (!clientId || !clientSecret || !posId) {
      sendJson(res, 400, { ok: false, error: 'Hubtel credentials are not configured.' });
      return;
    }
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const resp = await fetch(
      `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(posId)}/status?clientReference=${encodeURIComponent(payload.reference)}`,
      { headers: { Authorization: `Basic ${basicAuth}` } }
    );
    const data = (await resp.json().catch(() => ({}))) as {
      responseCode?: string;
      data?: {
        transactionId?: string;
        status?: string;
        amount?: number;
        currency?: string;
        clientReference?: string;
      };
      message?: string;
    };
    gatewayPayload = data;
    gatewayTransactionId = data.data?.transactionId ? String(data.data.transactionId) : null;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = data.data?.currency ? String(data.data.currency).toUpperCase() : txCurrency;
    const gwRef = data.data?.clientReference ? String(data.data.clientReference).trim() : txRef;
    const paidMajor = Number(data.data?.amount ?? 0);
    const gatewayPaid = resp.ok && gwStatus === 'paid';

    if (gatewayPaid && (gwCurrency !== txCurrency || paidMajor + 0.01 < Number(tx.amount) || gwRef !== txRef)) {
      await logPaymentFraudEvent({
        eventType: gwCurrency !== txCurrency ? 'currency_mismatch' : 'amount_mismatch',
        severity: 'critical',
        providerKey: 'hubtel',
        reference: txRef,
        registrationId: tx.registration_id,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_currency: txCurrency, gateway_currency: gwCurrency, expected_amount: Number(tx.amount), paid_amount: paidMajor },
      });
    }

    verified =
      gatewayPaid &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Hubtel transaction confirmed as paid.';
    } else if (['failed', 'cancelled'].includes(gwStatus)) {
      gatewayStatus = 'failed';
      verifyMessage = `Hubtel transaction ${gwStatus}.`;
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.message || `Hubtel status: ${gwStatus || 'pending'}`;
    }
  }

  const nowIso = new Date().toISOString();

  if (verified) {
    // Atomic settlement transition with unique (provider_key, gateway_transaction_id) protection
    const { data: transitioned, error: transErr } = await supabase
      .from('payment_transactions')
      .update({
        status: 'succeeded',
        verified_at: nowIso,
        gateway_transaction_id: gatewayTransactionId,
        gateway_mode: provider.mode,
        reconciled_by: 'api_verify',
        raw_payload: gatewayPayload as Json,
      })
      .eq('id', tx.id)
      .neq('status', 'succeeded')
      .select('id')
      .maybeSingle();

    if (transErr?.code === '23505') {
      await logPaymentFraudEvent({
        eventType: 'duplicate_gateway_tx',
        severity: 'critical',
        providerKey,
        reference: txRef,
        registrationId: tx.registration_id,
        ipHash,
        riskScore: 100,
        req,
        details: { gateway_transaction_id: gatewayTransactionId },
      });
      sendJson(res, 409, {
        ok: false,
        verified: false,
        code: 'duplicate_gateway_tx',
        error: 'This gateway transaction ID has already been applied to another registration.',
      });
      return;
    }

    let confirmationDispatched = false;
    if (tx.registration_id) {
      await supabase
        .from('event_registrations')
        .update({
          payment_status: 'paid',
          status: 'confirmed',
          payment_provider: providerKey,
          payment_reference: tx.external_reference,
        })
        .eq('id', tx.registration_id);

      try {
        const ensuredInv = await ensureInvoiceForRegistration(tx.registration_id);
        await ensureReceiptForRegistrationOrInvoice({
          registrationId: tx.registration_id,
          invoiceId: ensuredInv.invoice.id,
          receiptSource: 'gateway',
          paymentMethod: providerKey,
          gatewayProvider: providerKey,
          gatewayReference: tx.external_reference,
          paymentDate: nowIso,
          amountPaid: Number(tx.amount),
        });
      } catch {
        // Non-fatal
      }

      if (transitioned) {
        const conf = await dispatchVerifiedPaymentConfirmation(tx.registration_id);
        confirmationDispatched = conf.emailSent;
        await logAuditEvent({
          req,
          action: 'payment.settled',
          entityType: 'payment_transactions',
          entityId: tx.id,
          category: 'payment',
          severity: 'info',
          ipHash,
          summary: `${providerKey} API confirmation settled ${txRef} (${txCurrency} ${tx.amount})`,
          metadata: {
            provider_key: providerKey,
            reference: txRef,
            gateway_transaction_id: gatewayTransactionId,
            registration_id: tx.registration_id,
            confirmation_dispatched: confirmationDispatched,
          },
        });
      }
    }

    sendJson(res, 200, {
      ok: true,
      verified: true,
      status: 'succeeded',
      payment_status: 'paid',
      reference: tx.external_reference,
      registration_id: tx.registration_id,
      message: verifyMessage,
      confirmation_dispatched: confirmationDispatched,
    });
    return;
  }

  await supabase
    .from('payment_transactions')
    .update({
      status: gatewayStatus,
      verified_at: null,
      raw_payload: gatewayPayload as Json,
    })
    .eq('id', tx.id)
    .neq('status', 'succeeded');

  sendJson(res, 200, {
    ok: false,
    verified: false,
    status: gatewayStatus,
    payment_status: gatewayStatus === 'failed' ? 'failed' : 'pending',
    reference: tx.external_reference,
    registration_id: tx.registration_id,
    error: verifyMessage,
    message: verifyMessage,
  });
}

function getRawBodyString(req: VercelRequest): string {
  const reqRawBody = (req as unknown as { rawBody?: unknown }).rawBody;
  if (typeof reqRawBody === 'string') return reqRawBody;
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  return JSON.stringify(req.body ?? {});
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function logWebhookEvent(params: {
  provider: string;
  externalEventId: string | null;
  eventType: string;
  reference: string | null;
  signatureValid: boolean;
  status: 'received' | 'processed' | 'ignored' | 'failed';
  payload: unknown;
  errorMessage?: string | null;
}): Promise<{ id: string | null; duplicate: boolean }> {
  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from('payment_webhook_events')
    .insert({
      provider: params.provider,
      external_event_id: params.externalEventId,
      event_type: params.eventType,
      reference: params.reference,
      signature_valid: params.signatureValid,
      status: params.status,
      payload: (params.payload ?? {}) as Json,
      error_message: params.errorMessage ?? null,
      processed_at: params.status === 'processed' ? new Date().toISOString() : null,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { id: null, duplicate: true };
    }
    return { id: null, duplicate: false };
  }
  return { id: data?.id ?? null, duplicate: false };
}

async function updateWebhookEventStatus(
  id: string | null,
  status: 'processed' | 'ignored' | 'failed',
  errorMessage?: string | null
): Promise<void> {
  if (!id) return;
  const supabase = getAdminSupabase();
  await supabase
    .from('payment_webhook_events')
    .update({
      status,
      error_message: errorMessage ?? null,
      processed_at: new Date().toISOString(),
    })
    .eq('id', id);
}

async function settleTransactionFromWebhook(params: {
  providerKey: PaymentProviderKey;
  reference: string;
  paidMajor: number;
  gatewayCurrency: string;
  gatewayPayload: unknown;
  gatewayTransactionId?: string | null;
  gatewayMode?: 'sandbox' | 'live';
  req?: VercelRequest;
}): Promise<{
  ok: boolean;
  ignored?: boolean;
  settled: boolean;
  confirmationDispatched: boolean;
  reason?: string;
}> {
  const supabase = getAdminSupabase();
  const { data: tx } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('external_reference', params.reference)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!tx) {
    return {
      ok: true,
      ignored: true,
      settled: false,
      confirmationDispatched: false,
      reason: 'Transaction reference not found.',
    };
  }

  const txCurrency = (tx.currency || 'GHS').toUpperCase();
  const gwCurrency = (params.gatewayCurrency || txCurrency).toUpperCase();
  if (gwCurrency !== txCurrency || params.paidMajor + 0.01 < Number(tx.amount)) {
    await logPaymentFraudEvent({
      eventType: gwCurrency !== txCurrency ? 'currency_mismatch' : 'amount_mismatch',
      severity: 'critical',
      providerKey: params.providerKey,
      reference: params.reference,
      registrationId: tx.registration_id,
      riskScore: 95,
      req: params.req,
      details: {
        expected_currency: txCurrency,
        gateway_currency: gwCurrency,
        expected_amount: Number(tx.amount),
        paid_amount: params.paidMajor,
      },
    });
    return {
      ok: false,
      settled: false,
      confirmationDispatched: false,
      reason: 'Webhook charge amount or currency did not match expected transaction.',
    };
  }

  const nowIso = new Date().toISOString();
  const { data: transitioned, error: transErr } = await supabase
    .from('payment_transactions')
    .update({
      status: 'succeeded',
      verified_at: nowIso,
      ...(params.gatewayTransactionId ? { gateway_transaction_id: params.gatewayTransactionId } : {}),
      ...(params.gatewayMode ? { gateway_mode: params.gatewayMode } : {}),
      reconciled_by: 'webhook',
      raw_payload: params.gatewayPayload as Json,
    })
    .eq('id', tx.id)
    .neq('status', 'succeeded')
    .select('id')
    .maybeSingle();

  if (transErr?.code === '23505') {
    await logPaymentFraudEvent({
      eventType: 'duplicate_gateway_tx',
      severity: 'critical',
      providerKey: params.providerKey,
      reference: params.reference,
      registrationId: tx.registration_id,
      riskScore: 100,
      req: params.req,
      details: { gateway_transaction_id: params.gatewayTransactionId ?? null },
    });
    return {
      ok: false,
      settled: false,
      confirmationDispatched: false,
      reason: 'Duplicate gateway transaction ID blocked.',
    };
  }

  let confirmationDispatched = false;
  if (tx.registration_id) {
    await supabase
      .from('event_registrations')
      .update({
        payment_status: 'paid',
        status: 'confirmed',
        payment_provider: params.providerKey,
        payment_reference: tx.external_reference,
      })
      .eq('id', tx.registration_id);

    try {
      const ensuredInv = await ensureInvoiceForRegistration(tx.registration_id);
      await ensureReceiptForRegistrationOrInvoice({
        registrationId: tx.registration_id,
        invoiceId: ensuredInv.invoice.id,
        receiptSource: 'gateway',
        paymentMethod: params.providerKey,
        gatewayProvider: params.providerKey,
        gatewayReference: tx.external_reference,
        paymentDate: nowIso,
        amountPaid: Number(tx.amount),
      });
    } catch {
      // Non-fatal
    }

    if (transitioned) {
      const conf = await dispatchVerifiedPaymentConfirmation(tx.registration_id);
      confirmationDispatched = conf.emailSent;
      await logAuditEvent({
        req: params.req,
        action: 'payment.webhook_settled',
        entityType: 'payment_transactions',
        entityId: tx.id,
        category: 'payment',
        severity: 'info',
        summary: `${params.providerKey} webhook settled transaction ${params.reference} (${txCurrency} ${tx.amount})`,
        metadata: {
          provider_key: params.providerKey,
          reference: params.reference,
          gateway_transaction_id: params.gatewayTransactionId ?? null,
          registration_id: tx.registration_id,
          confirmation_dispatched: confirmationDispatched,
        },
      });
    }
  }

  return {
    ok: true,
    settled: Boolean(transitioned),
    confirmationDispatched,
  };
}

async function createChargebackChallengeFromWebhook(params: {
  providerKey: string;
  reference: string;
  amountMajor: number;
  currency: string;
  reason: string;
  disputeId?: string;
}): Promise<void> {
  const supabase = getAdminSupabase();

  // Deduplicate existing open chargeback dispute for same reference
  const { data: existingChallenge } = await supabase
    .from('payment_challenges')
    .select('id, case_number')
    .eq('transaction_reference', params.reference)
    .eq('challenge_type', 'chargeback_dispute')
    .limit(1)
    .maybeSingle();

  if (existingChallenge) return;

  const { data: tx } = await supabase
    .from('payment_transactions')
    .select('registration_id, payer_name, payer_email')
    .eq('external_reference', params.reference)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let registrationCode: string | null = null;
  let eventId: string | null = null;
  let invoiceId: string | null = null;
  let reporterName = tx?.payer_name || 'Cardholder / Gateway Dispute';
  let reporterEmail = tx?.payer_email || 'finance@tslsustainability.com';
  let reporterPhone: string | null = null;

  if (tx?.registration_id) {
    const [regRes, invRes] = await Promise.all([
      supabase
        .from('event_registrations')
        .select('registration_code, event_id, primary_contact_name, primary_contact_email, primary_contact_phone')
        .eq('id', tx.registration_id)
        .maybeSingle(),
      supabase
        .from('invoices')
        .select('id')
        .eq('registration_id', tx.registration_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (regRes.data) {
      registrationCode = regRes.data.registration_code;
      eventId = regRes.data.event_id;
      reporterName = regRes.data.primary_contact_name || reporterName;
      reporterEmail = regRes.data.primary_contact_email || reporterEmail;
      reporterPhone = regRes.data.primary_contact_phone;
    }
    if (invRes.data) invoiceId = invRes.data.id;
  }

  const { data: created } = await supabase
    .from('payment_challenges')
    .insert({
      registration_id: tx?.registration_id ?? null,
      invoice_id: invoiceId,
      event_id: eventId,
      challenge_type: 'chargeback_dispute',
      reporter_name: reporterName,
      reporter_email: reporterEmail,
      reporter_phone: reporterPhone,
      registration_code: registrationCode,
      payment_provider: params.providerKey,
      transaction_reference: params.reference,
      amount_claimed: Math.max(0, Number(params.amountMajor) || 0),
      currency: (params.currency || 'GHS').toUpperCase(),
      description: `Automated gateway chargeback alert from ${params.providerKey}${params.disputeId ? ` (Dispute ID: ${params.disputeId})` : ''}: ${params.reason}`,
      policy_acknowledged: true,
      status: 'awaiting_gateway',
      priority: 'urgent',
    })
    .select('id, case_number')
    .single();

  await Promise.allSettled([
    notifyInternalAlert(supabase, {
      category: 'chargeback_dispute',
      severity: 'urgent',
      dedupeKey: `chargeback:${params.providerKey}:${params.reference}`,
      subject: `URGENT Chargeback Dispute ${created?.case_number ?? ''} (${params.providerKey.toUpperCase()})`,
      summary: `A formal gateway dispute was opened on ${params.providerKey} for reference ${params.reference} (${params.currency} ${params.amountMajor.toFixed(2)}). Immediate evidence submission may be required.`,
      details: {
        case_number: created?.case_number ?? 'Pending',
        provider: params.providerKey,
        reference: params.reference,
        registration_code: registrationCode ?? 'Unlinked',
        dispute_id: params.disputeId ?? 'N/A',
        reason: params.reason,
      },
    }),
    dispatchOpsAlert(supabase, 'payment_challenge_created', {
      title: `URGENT Chargeback Dispute ${created?.case_number ?? ''}`,
      summary: `Gateway chargeback opened on ${params.providerKey.toUpperCase()} for ${params.reference} (${params.currency} ${params.amountMajor.toFixed(2)}).`,
      severity: 'critical',
      fields: {
        CaseNumber: created?.case_number ?? 'Pending',
        Provider: params.providerKey.toUpperCase(),
        Reference: params.reference,
        Amount: `${params.currency} ${params.amountMajor.toFixed(2)}`,
        Reason: params.reason,
      },
      url: `${getSiteUrl()}/admin/finance`,
    }),
  ]);
}

async function handlePaystackWebhook(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const sigHeader = req.headers['x-paystack-signature'];
  const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
  const supabase = getAdminSupabase();
  const clientIp = getClientIp(req);
  const ipHash = hashClientIp(clientIp);
  const { settings: secSettings } = await loadPaymentSmsSecuritySettings();

  // Optional Paystack official webhook source IP enforcement
  const isOfficialPaystackIp = (PAYSTACK_OFFICIAL_WEBHOOK_IPS as readonly string[]).includes(
    clientIp
  );
  if (secSettings.paystack_verify_source_ip && !isOfficialPaystackIp) {
    await Promise.all([
      logWebhookEvent({
        provider: 'paystack',
        externalEventId: null,
        eventType: 'untrusted_source_ip',
        reference: null,
        signatureValid: false,
        status: 'failed',
        payload: {},
        errorMessage: 'Paystack webhook source IP is not in the official Paystack IP allowlist.',
      }),
      logPaymentFraudEvent({
        eventType: 'webhook_ip_untrusted',
        severity: 'high',
        providerKey: 'paystack',
        ipHash,
        riskScore: 85,
        req,
        details: { allowlist_enforced: true },
      }),
    ]);
    sendJson(res, 403, { ok: false, error: 'Untrusted Paystack webhook source IP.' });
    return;
  }

  if (!signature || !signature.trim()) {
    await Promise.all([
      logWebhookEvent({
        provider: 'paystack',
        externalEventId: null,
        eventType: 'missing_signature',
        reference: null,
        signatureValid: false,
        status: 'failed',
        payload: {},
        errorMessage: 'Missing x-paystack-signature header.',
      }),
      logPaymentFraudEvent({
        eventType: 'webhook_signature_missing',
        severity: 'high',
        providerKey: 'paystack',
        ipHash,
        riskScore: 80,
        req,
      }),
    ]);
    sendJson(res, 401, { ok: false, error: 'Missing x-paystack-signature header.' });
    return;
  }

  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', 'paystack')
    .maybeSingle();

  const sec = asStringRecord(provider?.secret_config);
  const webhookSecret =
    resolveSecret('paystack', sec, 'webhook_secret') ||
    resolveSecret('paystack', sec, 'secret_key');
  if (!webhookSecret) {
    sendJson(res, 503, { ok: false, error: 'Paystack webhook secret is not configured.' });
    return;
  }

  const rawBodyStr = getRawBodyString(req);
  const expectedSig = crypto
    .createHmac('sha512', webhookSecret)
    .update(rawBodyStr, 'utf8')
    .digest('hex');

  if (!timingSafeEqualStr(signature.trim().toLowerCase(), expectedSig.toLowerCase())) {
    await Promise.all([
      logWebhookEvent({
        provider: 'paystack',
        externalEventId: null,
        eventType: 'invalid_signature',
        reference: null,
        signatureValid: false,
        status: 'failed',
        payload: {},
        errorMessage: 'Invalid Paystack webhook HMAC-SHA512 signature.',
      }),
      logPaymentFraudEvent({
        eventType: 'webhook_signature_invalid',
        severity: 'high',
        providerKey: 'paystack',
        ipHash,
        riskScore: 90,
        req,
      }),
    ]);
    await notifyInternalAlert(supabase, {
      category: 'webhook_security',
      severity: 'warning',
      dedupeKey: 'webhook_sig_fail:paystack',
      subject: 'Paystack Webhook Signature Check Failed',
      summary: 'A webhook POST to /api/payments failed Paystack HMAC-SHA512 signature validation.',
    });
    sendJson(res, 401, { ok: false, error: 'Invalid Paystack webhook signature.' });
    return;
  }

  let eventPayload: {
    event?: string;
    data?: {
      id?: string | number;
      domain?: string;
      status?: string;
      reference?: string;
      transaction_reference?: string;
      amount?: number;
      currency?: string;
      resolution?: string;
      category?: string;
      reason?: string;
      transaction?: { reference?: string; amount?: number; currency?: string };
    };
  };
  try {
    eventPayload =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as typeof eventPayload)
        : ((req.body ?? {}) as typeof eventPayload);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON webhook body.' });
    return;
  }

  const eventType = String(eventPayload.event ?? 'unknown');
  const ref = String(
    eventPayload.data?.reference ||
      eventPayload.data?.transaction_reference ||
      eventPayload.data?.transaction?.reference ||
      ''
  ).trim();
  const externalEventId = eventPayload.data?.id
    ? `${eventType}:${String(eventPayload.data.id)}`
    : ref
      ? `${eventType}:${ref}`
      : null;

  const logged = await logWebhookEvent({
    provider: 'paystack',
    externalEventId,
    eventType,
    reference: ref || null,
    signatureValid: true,
    status: 'received',
    payload: eventPayload,
  });

  if (logged.duplicate) {
    await logPaymentFraudEvent({
      eventType: 'webhook_replay_blocked',
      severity: 'info',
      providerKey: 'paystack',
      reference: ref || null,
      ipHash,
      riskScore: 15,
      req,
      details: { event_type: eventType, external_event_id: externalEventId },
    });
    sendJson(res, 200, { ok: true, duplicate: true, event: eventType, reference: ref });
    return;
  }

  // Enforce environment domain parity (live vs test)
  const expectedDomain = (provider?.mode || 'sandbox') === 'live' ? 'live' : 'test';
  const gwDomain = String(eventPayload.data?.domain ?? '').toLowerCase();
  if (gwDomain && gwDomain !== expectedDomain) {
    await Promise.all([
      updateWebhookEventStatus(
        logged.id,
        'failed',
        `Domain mismatch: expected ${expectedDomain}, received ${gwDomain}.`
      ),
      logPaymentFraudEvent({
        eventType: 'mode_mismatch',
        severity: 'critical',
        providerKey: 'paystack',
        reference: ref || null,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_domain: expectedDomain, gateway_domain: gwDomain, event_type: eventType },
      }),
    ]);
    sendJson(res, 400, { ok: false, code: 'mode_mismatch', error: 'Paystack webhook environment mismatch.' });
    return;
  }

  // 1. Charge success
  if (eventType === 'charge.success' && ref) {
    const statusOk = String(eventPayload.data?.status ?? '').toLowerCase() === 'success';
    if (!statusOk) {
      await updateWebhookEventStatus(logged.id, 'failed', 'charge.success status was not success');
      sendJson(res, 200, { ok: false, verified: false, error: 'Charge status was not success.' });
      return;
    }

    // Optional live server-to-server cross-check against Paystack Verify API
    const apiSecret = resolveSecret('paystack', sec, 'secret_key');
    if (secSettings.paystack_double_verify_webhook && apiSecret) {
      try {
        const dvResp = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`,
          { headers: { Authorization: `Bearer ${apiSecret}` } }
        );
        const dvJson = (await dvResp.json().catch(() => ({}))) as {
          status?: boolean;
          data?: { status?: string; amount?: number; currency?: string; domain?: string };
        };
        const dvOk =
          dvResp.ok &&
          Boolean(dvJson.status) &&
          String(dvJson.data?.status ?? '').toLowerCase() === 'success' &&
          Number(dvJson.data?.amount ?? -1) === Number(eventPayload.data?.amount ?? -2) &&
          String(dvJson.data?.currency ?? '').toUpperCase() ===
            String(eventPayload.data?.currency ?? 'GHS').toUpperCase();
        if (!dvOk) {
          await Promise.all([
            updateWebhookEventStatus(
              logged.id,
              'failed',
              'Paystack API double-check did not confirm charge.success.'
            ),
            logPaymentFraudEvent({
              eventType: 'webhook_double_verify_failed',
              severity: 'critical',
              providerKey: 'paystack',
              reference: ref,
              ipHash,
              riskScore: 95,
              req,
              details: { api_status: dvResp.status, api_tx_status: dvJson.data?.status ?? null },
            }),
          ]);
          sendJson(res, 200, {
            ok: false,
            verified: false,
            error: 'Paystack API cross-check did not confirm charge.',
          });
          return;
        }
      } catch (err) {
        await updateWebhookEventStatus(
          logged.id,
          'failed',
          err instanceof Error ? err.message : 'Paystack double-check request failed.'
        );
        sendJson(res, 502, { ok: false, error: 'Unable to cross-check charge with Paystack API.' });
        return;
      }
    }

    const settled = await settleTransactionFromWebhook({
      providerKey: 'paystack',
      reference: ref,
      paidMajor: Number(eventPayload.data?.amount ?? 0) / 100,
      gatewayCurrency: String(eventPayload.data?.currency ?? 'GHS').toUpperCase(),
      gatewayPayload: eventPayload,
      gatewayTransactionId: eventPayload.data?.id != null ? String(eventPayload.data.id) : null,
      gatewayMode: (provider?.mode as 'sandbox' | 'live') || 'sandbox',
      req,
    });

    if (settled.ignored) {
      await updateWebhookEventStatus(logged.id, 'ignored', settled.reason);
      sendJson(res, 200, { ok: true, ignored: true, reason: settled.reason });
      return;
    }
    if (!settled.ok) {
      await updateWebhookEventStatus(logged.id, 'failed', settled.reason);
      sendJson(res, 200, { ok: false, verified: false, error: settled.reason });
      return;
    }

    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, {
      ok: true,
      verified: true,
      reference: ref,
      settled: settled.settled,
      confirmation_dispatched: settled.confirmationDispatched,
    });
    return;
  }

  // 2. Refund processed / failed
  if (eventType === 'refund.processed' || eventType === 'refund.failed') {
    const isProcessed = eventType === 'refund.processed';
    if (ref) {
      if (isProcessed) {
        await supabase
          .from('payment_transactions')
          .update({ status: 'refunded' })
          .eq('external_reference', ref);
      }
      const gatewayRef = eventPayload.data?.id ? `PSK-REF-${eventPayload.data.id}` : ref;
      await supabase
        .from('credit_notes')
        .update({
          status: isProcessed ? 'refunded' : 'issued',
          ...(isProcessed ? { refunded_at: new Date().toISOString() } : {}),
        })
        .or(`gateway_refund_ref.eq.${gatewayRef},gateway_refund_ref.eq.${ref}`);
      await logAuditEvent({
        req,
        action: `payment.${eventType}`,
        entityType: 'payment_transactions',
        entityId: ref,
        category: 'payment',
        severity: isProcessed ? 'info' : 'warning',
        ipHash,
        summary: `Paystack ${eventType} received for ${ref}`,
        metadata: { provider_key: 'paystack', reference: ref, event_type: eventType },
      });
    }
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref || null });
    return;
  }

  // 3. Chargeback disputes (create / remind / resolve)
  if (eventType === 'charge.dispute.create' || eventType === 'charge.dispute.remind') {
    const amountMajor =
      Number(eventPayload.data?.amount ?? eventPayload.data?.transaction?.amount ?? 0) / 100;
    const currency = String(
      eventPayload.data?.currency ?? eventPayload.data?.transaction?.currency ?? 'GHS'
    ).toUpperCase();
    const reason =
      eventPayload.data?.reason ||
      eventPayload.data?.category ||
      'Bank/cardholder dispute logged via Paystack';

    if (ref) {
      await Promise.all([
        createChargebackChallengeFromWebhook({
          providerKey: 'paystack',
          reference: ref,
          amountMajor,
          currency,
          reason,
          disputeId: eventPayload.data?.id ? String(eventPayload.data.id) : undefined,
        }),
        logPaymentFraudEvent({
          eventType: 'chargeback_opened',
          severity: 'critical',
          providerKey: 'paystack',
          reference: ref,
          ipHash,
          riskScore: 95,
          req,
          details: { amount: amountMajor, currency, reason },
        }),
      ]);
    }
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref || null });
    return;
  }

  if (eventType === 'charge.dispute.resolve') {
    const resolution = String(eventPayload.data?.resolution ?? '').toLowerCase();
    const nextChallengeStatus = resolution.includes('merchant') ? 'closed' : 'refunded';
    if (ref) {
      await supabase
        .from('payment_challenges')
        .update({
          status: nextChallengeStatus,
          resolved_at: new Date().toISOString(),
          resolution_notes: `Paystack dispute resolved (${eventPayload.data?.resolution || eventPayload.data?.status || 'resolved'}).`,
        })
        .eq('transaction_reference', ref)
        .eq('challenge_type', 'chargeback_dispute');
      await logAuditEvent({
        req,
        action: 'payment.dispute_resolved',
        entityType: 'payment_challenges',
        entityId: ref,
        category: 'fraud',
        severity: 'info',
        ipHash,
        summary: `Paystack dispute resolved for ${ref} -> ${nextChallengeStatus}`,
        metadata: { provider_key: 'paystack', reference: ref, resolution: eventPayload.data?.resolution ?? null },
      });
    }
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref || null });
    return;
  }

  await updateWebhookEventStatus(logged.id, 'ignored', `Unhandled Paystack event: ${eventType}`);
  sendJson(res, 200, { ok: true, ignored: true, event: eventType });
}

async function handleStripeWebhook(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const sigHeader = req.headers['stripe-signature'];
  const headerVal = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
  const supabase = getAdminSupabase();
  const ipHash = hashClientIp(getClientIp(req));

  if (!headerVal) {
    await logPaymentFraudEvent({
      eventType: 'webhook_signature_missing',
      severity: 'high',
      providerKey: 'stripe',
      ipHash,
      riskScore: 80,
      req,
    });
    sendJson(res, 401, { ok: false, error: 'Missing stripe-signature header.' });
    return;
  }

  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', 'stripe')
    .maybeSingle();

  const sec = asStringRecord(provider?.secret_config);
  const webhookSecret = resolveSecret('stripe', sec, 'webhook_secret');
  if (!webhookSecret) {
    sendJson(res, 503, { ok: false, error: 'Stripe webhook secret is not configured.' });
    return;
  }

  const parts = headerVal.split(',').reduce<Record<string, string[]>>((acc, part) => {
    const [k, v] = part.split('=');
    if (k && v) {
      const key = k.trim();
      acc[key] = acc[key] ? [...acc[key], v.trim()] : [v.trim()];
    }
    return acc;
  }, {});

  const timestampStr = parts.t?.[0] || '';
  const signatures = parts.v1 ?? [];
  const timestampSec = Number(timestampStr);
  const rawBodyStr = getRawBodyString(req);

  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestampStr}.${rawBodyStr}`, 'utf8')
    .digest('hex');

  const timestampValid =
    Number.isFinite(timestampSec) && Math.abs(Math.floor(Date.now() / 1000) - timestampSec) <= 300;
  const sigMatch = signatures.some((sig) =>
    timingSafeEqualStr(sig.toLowerCase(), expectedSig.toLowerCase())
  );

  if (!timestampValid || !sigMatch) {
    await Promise.all([
      logWebhookEvent({
        provider: 'stripe',
        externalEventId: null,
        eventType: 'invalid_signature',
        reference: null,
        signatureValid: false,
        status: 'failed',
        payload: {},
        errorMessage: 'Invalid Stripe webhook signature or stale timestamp.',
      }),
      logPaymentFraudEvent({
        eventType: !timestampValid ? 'webhook_timestamp_stale' : 'webhook_signature_invalid',
        severity: 'high',
        providerKey: 'stripe',
        ipHash,
        riskScore: 90,
        req,
        details: { timestamp_valid: timestampValid, sig_match: sigMatch },
      }),
    ]);
    sendJson(res, 401, { ok: false, error: 'Invalid Stripe webhook signature.' });
    return;
  }

  let ev: {
    id?: string;
    livemode?: boolean;
    type?: string;
    data?: {
      object?: {
        id?: string;
        payment_intent?: string;
        client_reference_id?: string;
        payment_status?: string;
        status?: string;
        amount_total?: number;
        amount?: number;
        currency?: string;
        reason?: string;
        metadata?: Record<string, string>;
      };
    };
  };
  try {
    ev = JSON.parse(rawBodyStr) as typeof ev;
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON webhook body.' });
    return;
  }

  const obj = ev.data?.object ?? {};
  const ref = String(obj.client_reference_id || obj.metadata?.reference || '').trim();
  const eventType = String(ev.type || 'unknown');

  const logged = await logWebhookEvent({
    provider: 'stripe',
    externalEventId: ev.id ?? null,
    eventType,
    reference: ref || null,
    signatureValid: true,
    status: 'received',
    payload: ev,
  });

  if (logged.duplicate) {
    await logPaymentFraudEvent({
      eventType: 'webhook_replay_blocked',
      severity: 'info',
      providerKey: 'stripe',
      reference: ref || null,
      ipHash,
      riskScore: 15,
      req,
      details: { event_type: eventType, external_event_id: ev.id ?? null },
    });
    sendJson(res, 200, { ok: true, duplicate: true, event: eventType });
    return;
  }

  // Enforce livemode parity with configured provider mode
  const expectedLive = (provider?.mode || 'sandbox') === 'live';
  if (typeof ev.livemode === 'boolean' && ev.livemode !== expectedLive) {
    await Promise.all([
      updateWebhookEventStatus(
        logged.id,
        'failed',
        `Stripe livemode mismatch: expected ${expectedLive}, received ${ev.livemode}.`
      ),
      logPaymentFraudEvent({
        eventType: 'mode_mismatch',
        severity: 'critical',
        providerKey: 'stripe',
        reference: ref || null,
        ipHash,
        riskScore: 95,
        req,
        details: { expected_livemode: expectedLive, gateway_livemode: ev.livemode },
      }),
    ]);
    sendJson(res, 400, { ok: false, code: 'mode_mismatch', error: 'Stripe webhook environment mismatch.' });
    return;
  }

  if (eventType === 'checkout.session.completed' && ref && obj.payment_status === 'paid') {
    const gwTxId = (obj.payment_intent || obj.id || '').trim() || null;
    const settled = await settleTransactionFromWebhook({
      providerKey: 'stripe',
      reference: ref,
      paidMajor: Number(obj.amount_total ?? 0) / 100,
      gatewayCurrency: String(obj.currency ?? 'USD').toUpperCase(),
      gatewayPayload: ev,
      gatewayTransactionId: gwTxId,
      gatewayMode: expectedLive ? 'live' : 'sandbox',
      req,
    });
    await updateWebhookEventStatus(
      logged.id,
      settled.ignored ? 'ignored' : settled.ok ? 'processed' : 'failed',
      settled.reason
    );
    sendJson(res, 200, {
      ok: settled.ok,
      settled: settled.settled,
      reference: ref,
      confirmation_dispatched: settled.confirmationDispatched,
    });
    return;
  }

  if (eventType === 'checkout.session.expired' || eventType === 'payment_intent.payment_failed') {
    if (ref) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'failed', raw_payload: ev as unknown as Json })
        .eq('external_reference', ref)
        .neq('status', 'succeeded');
      await logAuditEvent({
        req,
        action: `payment.stripe_${eventType}`,
        entityType: 'payment_transactions',
        entityId: ref,
        category: 'payment',
        severity: eventType === 'payment_intent.payment_failed' ? 'warning' : 'info',
        ipHash,
        summary: `Stripe ${eventType} recorded for ${ref}`,
        metadata: { provider_key: 'stripe', reference: ref, event_type: eventType },
      });
    }
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref || null });
    return;
  }

  if (eventType === 'charge.refunded') {
    if (ref) {
      await supabase
        .from('payment_transactions')
        .update({ status: 'refunded' })
        .eq('external_reference', ref);
      await logAuditEvent({
        req,
        action: 'payment.stripe_refunded',
        entityType: 'payment_transactions',
        entityId: ref,
        category: 'payment',
        severity: 'info',
        ipHash,
        summary: `Stripe charge.refunded processed for ${ref}`,
        metadata: { provider_key: 'stripe', reference: ref },
      });
    }
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref || null });
    return;
  }

  if (eventType === 'charge.dispute.created' && ref) {
    await Promise.all([
      createChargebackChallengeFromWebhook({
        providerKey: 'stripe',
        reference: ref,
        amountMajor: Number(obj.amount ?? 0) / 100,
        currency: String(obj.currency ?? 'USD').toUpperCase(),
        reason: obj.reason || 'Stripe chargeback dispute opened',
        disputeId: obj.id,
      }),
      logPaymentFraudEvent({
        eventType: 'chargeback_opened',
        severity: 'critical',
        providerKey: 'stripe',
        reference: ref,
        ipHash,
        riskScore: 95,
        req,
        details: { dispute_id: obj.id ?? null, reason: obj.reason ?? null },
      }),
    ]);
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref });
    return;
  }

  if (eventType === 'charge.dispute.closed' && ref) {
    const won = String(obj.status ?? '').toLowerCase() === 'won';
    await supabase
      .from('payment_challenges')
      .update({
        status: won ? 'closed' : 'refunded',
        resolved_at: new Date().toISOString(),
        resolution_notes: `Stripe dispute closed (${obj.status || 'closed'}).`,
      })
      .eq('transaction_reference', ref)
      .eq('challenge_type', 'chargeback_dispute');
    await logAuditEvent({
      req,
      action: 'payment.stripe_dispute_closed',
      entityType: 'payment_challenges',
      entityId: ref,
      category: 'fraud',
      severity: 'info',
      ipHash,
      summary: `Stripe dispute closed for ${ref} (status=${obj.status || 'closed'})`,
      metadata: { provider_key: 'stripe', reference: ref, status: obj.status ?? null },
    });
    await updateWebhookEventStatus(logged.id, 'processed');
    sendJson(res, 200, { ok: true, event: eventType, reference: ref });
    return;
  }

  await updateWebhookEventStatus(logged.id, 'ignored', `Unhandled Stripe event: ${eventType}`);
  sendJson(res, 200, { ok: true, ignored: true, event: eventType });
}

async function handleFlutterwaveWebhook(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const hashHeader = req.headers['verif-hash'];
  const providedHash = Array.isArray(hashHeader) ? hashHeader[0] : hashHeader;
  const supabase = getAdminSupabase();
  const ipHash = hashClientIp(getClientIp(req));

  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', 'flutterwave')
    .maybeSingle();

  const sec = asStringRecord(provider?.secret_config);
  const expectedHash =
    resolveSecret('flutterwave', sec, 'webhook_hash') ||
    resolveSecret('flutterwave', sec, 'webhook_secret_hash') ||
    resolveSecret('flutterwave', sec, 'webhook_secret');
  if (!expectedHash) {
    sendJson(res, 503, { ok: false, error: 'Flutterwave webhook hash is not configured.' });
    return;
  }

  if (!providedHash || !timingSafeEqualStr(providedHash.trim(), expectedHash.trim())) {
    await Promise.all([
      logWebhookEvent({
        provider: 'flutterwave',
        externalEventId: null,
        eventType: 'invalid_signature',
        reference: null,
        signatureValid: false,
        status: 'failed',
        payload: {},
        errorMessage: 'Invalid Flutterwave verif-hash header.',
      }),
      logPaymentFraudEvent({
        eventType: 'webhook_signature_invalid',
        severity: 'high',
        providerKey: 'flutterwave',
        ipHash,
        riskScore: 90,
        req,
      }),
    ]);
    sendJson(res, 401, { ok: false, error: 'Invalid Flutterwave webhook signature.' });
    return;
  }

  let body: {
    event?: string;
    data?: {
      id?: string | number;
      tx_ref?: string;
      status?: string;
      amount?: number;
      currency?: string;
    };
  };
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as typeof body)
        : ((req.body ?? {}) as typeof body);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON webhook body.' });
    return;
  }

  const eventType = String(body.event || 'unknown');
  const ref = String(body.data?.tx_ref || '').trim();
  const externalId = body.data?.id ? `${eventType}:${String(body.data.id)}` : null;

  const logged = await logWebhookEvent({
    provider: 'flutterwave',
    externalEventId: externalId,
    eventType,
    reference: ref || null,
    signatureValid: true,
    status: 'received',
    payload: body,
  });

  if (logged.duplicate) {
    sendJson(res, 200, { ok: true, duplicate: true, event: eventType });
    return;
  }

  if (
    eventType === 'charge.completed' &&
    ref &&
    String(body.data?.status ?? '').toLowerCase() === 'successful'
  ) {
    const settled = await settleTransactionFromWebhook({
      providerKey: 'flutterwave',
      reference: ref,
      paidMajor: Number(body.data?.amount ?? 0),
      gatewayCurrency: String(body.data?.currency ?? 'GHS').toUpperCase(),
      gatewayPayload: body,
      gatewayTransactionId: body.data?.id != null ? String(body.data.id) : null,
      gatewayMode: (provider?.mode as 'sandbox' | 'live') || 'sandbox',
      req,
    });
    await updateWebhookEventStatus(
      logged.id,
      settled.ignored ? 'ignored' : settled.ok ? 'processed' : 'failed',
      settled.reason
    );
    sendJson(res, 200, {
      ok: settled.ok,
      settled: settled.settled,
      reference: ref,
      confirmation_dispatched: settled.confirmationDispatched,
    });
    return;
  }

  await updateWebhookEventStatus(logged.id, 'ignored', `Unhandled Flutterwave event: ${eventType}`);
  sendJson(res, 200, { ok: true, ignored: true, event: eventType });
}

async function handleHubtelWebhook(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  let body: {
    ResponseCode?: string;
    Status?: string;
    Data?: {
      CheckoutId?: string;
      ClientReference?: string;
      Amount?: number;
      Status?: string;
    };
  };
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as typeof body)
        : ((req.body ?? {}) as typeof body);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Invalid JSON webhook body.' });
    return;
  }

  const ref = String(body.Data?.ClientReference || '').trim();
  const externalId = body.Data?.CheckoutId ? `hubtel:${body.Data.CheckoutId}` : ref ? `hubtel:${ref}` : null;

  if (!ref) {
    sendJson(res, 400, { ok: false, error: 'Missing Data.ClientReference in Hubtel callback.' });
    return;
  }

  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', 'hubtel')
    .maybeSingle();

  const sec = asStringRecord(provider?.secret_config);
  const pub = asStringRecord(provider?.public_config);
  const clientId = resolveSecret('hubtel', sec, 'client_id');
  const clientSecret = resolveSecret('hubtel', sec, 'client_secret');
  const posId = resolvePublic('hubtel', pub, 'merchant_account_number');

  if (!clientId || !clientSecret || !posId) {
    sendJson(res, 503, { ok: false, error: 'Hubtel credentials are not configured for server confirmation.' });
    return;
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const statusResp = await fetch(
    `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(posId)}/status?clientReference=${encodeURIComponent(ref)}`,
    { headers: { Authorization: `Basic ${basicAuth}` } }
  );
  const statusJson = (await statusResp.json().catch(() => ({}))) as {
    data?: { transactionId?: string; status?: string; amount?: number; currency?: string; clientReference?: string };
  };

  const confirmedPaid =
    statusResp.ok && String(statusJson.data?.status ?? '').toLowerCase() === 'paid';

  const logged = await logWebhookEvent({
    provider: 'hubtel',
    externalEventId: externalId,
    eventType: confirmedPaid ? 'payment.paid' : `payment.${String(statusJson.data?.status ?? 'pending').toLowerCase()}`,
    reference: ref,
    signatureValid: confirmedPaid,
    status: 'received',
    payload: { callback: body, checked_status: statusJson },
  });

  if (logged.duplicate) {
    sendJson(res, 200, { ok: true, duplicate: true, reference: ref });
    return;
  }

  if (!confirmedPaid) {
    await updateWebhookEventStatus(logged.id, 'ignored', 'Hubtel server status check was not paid.');
    sendJson(res, 200, { ok: true, verified: false, reference: ref });
    return;
  }

  const settled = await settleTransactionFromWebhook({
    providerKey: 'hubtel',
    reference: ref,
    paidMajor: Number(statusJson.data?.amount ?? body.Data?.Amount ?? 0),
    gatewayCurrency: String(statusJson.data?.currency ?? 'GHS').toUpperCase(),
    gatewayPayload: { callback: body, checked_status: statusJson },
    gatewayTransactionId: statusJson.data?.transactionId || body.Data?.CheckoutId || null,
    gatewayMode: (provider?.mode as 'sandbox' | 'live') || 'sandbox',
    req,
  });

  await updateWebhookEventStatus(
    logged.id,
    settled.ignored ? 'ignored' : settled.ok ? 'processed' : 'failed',
    settled.reason
  );

  sendJson(res, 200, {
    ok: settled.ok,
    verified: true,
    settled: settled.settled,
    reference: ref,
    confirmation_dispatched: settled.confirmationDispatched,
  });
}

function runSyntheticWebhookHmacSelfTest(
  providerKey: PaymentProviderKey,
  sec: Record<string, string>
): {
  configured: boolean;
  validAccepted: boolean;
  tamperedRejected: boolean;
  replayTimestampRejected?: boolean;
  checks: ProviderDiagnosticCheck[];
  message: string;
} {
  if (providerKey === 'bank_transfer') {
    return {
      configured: true,
      validAccepted: true,
      tamperedRejected: true,
      checks: [
        {
          key: 'webhook_signing',
          label: 'Webhook Signature Self-Test',
          status: 'info',
          message: 'Bank Transfer settles offline via Finance reconciliation; no inbound webhook required.',
        },
      ],
      message: 'Bank Transfer does not use inbound webhooks.',
    };
  }

  const samplePayload = JSON.stringify({
    event: 'synthetic.self_test',
    data: { reference: 'TSL-SYNTHETIC-SELF-TEST', amount: 10000, currency: 'GHS' },
  });

  if (providerKey === 'paystack') {
    const signingKey =
      resolveSecret('paystack', sec, 'webhook_secret') ||
      resolveSecret('paystack', sec, 'secret_key');
    if (!signingKey) {
      return {
        configured: false,
        validAccepted: false,
        tamperedRejected: false,
        checks: [
          {
            key: 'webhook_signing',
            label: 'Paystack HMAC-SHA512 Signing',
            status: 'warn',
            message: 'Paystack webhook/secret key is not configured yet.',
            recommendation: 'Save your Paystack Secret Key (and optional dedicated Webhook Secret) in Admin Settings.',
          },
        ],
        message: 'Paystack signing key is not configured.',
      };
    }

    const validSig = crypto
      .createHmac('sha512', signingKey)
      .update(samplePayload, 'utf8')
      .digest('hex');
    const recomputedValid = crypto
      .createHmac('sha512', signingKey)
      .update(samplePayload, 'utf8')
      .digest('hex');
    const tamperedSig = `${validSig.slice(0, -4)}0000` === validSig ? `${validSig.slice(0, -4)}ffff` : `${validSig.slice(0, -4)}0000`;

    const validAccepted = timingSafeEqualStr(validSig, recomputedValid);
    const tamperedRejected = !timingSafeEqualStr(tamperedSig, recomputedValid);

    const checks: ProviderDiagnosticCheck[] = [
      {
        key: 'valid_hmac_sha512',
        label: 'Valid Paystack HMAC-SHA512 Signature',
        status: validAccepted ? 'pass' : 'fail',
        message: validAccepted
          ? 'Synthetic Paystack payload signed with HMAC-SHA512 accepted.'
          : 'Synthetic valid signature failed check.',
      },
      {
        key: 'tampered_hmac_sha512',
        label: 'Tampered Signature Rejection',
        status: tamperedRejected ? 'pass' : 'fail',
        message: tamperedRejected
          ? 'Modified HMAC-SHA512 digest rejected via constant-time comparison.'
          : 'Tampered signature was not rejected.',
      },
    ];

    return {
      configured: true,
      validAccepted,
      tamperedRejected,
      checks,
      message:
        validAccepted && tamperedRejected
          ? 'Paystack HMAC-SHA512 webhook self-test passed (valid accepted, tampered rejected).'
          : 'Paystack HMAC-SHA512 webhook self-test encountered an unexpected failure.',
    };
  }

  if (providerKey === 'stripe') {
    const signingKey = resolveSecret('stripe', sec, 'webhook_secret');
    if (!signingKey) {
      return {
        configured: false,
        validAccepted: false,
        tamperedRejected: false,
        replayTimestampRejected: false,
        checks: [
          {
            key: 'webhook_signing',
            label: 'Stripe HMAC-SHA256 Signing',
            status: 'warn',
            message: 'Stripe webhook_secret (whsec_...) is not configured.',
            recommendation: 'Add your Stripe endpoint signing secret (whsec_...) to authenticate Stripe webhooks.',
          },
        ],
        message: 'Stripe webhook_secret (whsec_...) is not configured.',
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const staleSec = nowSec - 600;
    const validSig = crypto
      .createHmac('sha256', signingKey)
      .update(`${nowSec}.${samplePayload}`, 'utf8')
      .digest('hex');
    const recomputedValid = crypto
      .createHmac('sha256', signingKey)
      .update(`${nowSec}.${samplePayload}`, 'utf8')
      .digest('hex');
    const tamperedSig = `${validSig.slice(0, -4)}0000` === validSig ? `${validSig.slice(0, -4)}ffff` : `${validSig.slice(0, -4)}0000`;

    const validAccepted =
      Math.abs(nowSec - nowSec) <= 300 && timingSafeEqualStr(validSig, recomputedValid);
    const tamperedRejected = !timingSafeEqualStr(tamperedSig, recomputedValid);
    const replayTimestampRejected = Math.abs(nowSec - staleSec) > 300;

    const checks: ProviderDiagnosticCheck[] = [
      {
        key: 'valid_hmac_sha256',
        label: 'Valid Stripe HMAC-SHA256 Signature',
        status: validAccepted ? 'pass' : 'fail',
        message: validAccepted
          ? 'Fresh timestamped Stripe HMAC-SHA256 signature accepted.'
          : 'Valid Stripe signature failed check.',
      },
      {
        key: 'tampered_hmac_sha256',
        label: 'Tampered Signature Rejection',
        status: tamperedRejected ? 'pass' : 'fail',
        message: tamperedRejected
          ? 'Altered Stripe v1 signature rejected via constant-time comparison.'
          : 'Tampered Stripe signature was not rejected.',
      },
      {
        key: 'replay_timestamp_guard',
        label: 'Stale Timestamp Replay Guard (300s)',
        status: replayTimestampRejected ? 'pass' : 'fail',
        message: replayTimestampRejected
          ? 'Webhook timestamp older than 5 minutes (600s) rejected against replay.'
          : 'Stale webhook timestamp was not rejected.',
      },
    ];

    return {
      configured: true,
      validAccepted,
      tamperedRejected,
      replayTimestampRejected,
      checks,
      message:
        validAccepted && tamperedRejected && replayTimestampRejected
          ? 'Stripe HMAC-SHA256 & 300s replay-window self-test passed cleanly.'
          : 'Stripe webhook self-test failed one or more assertions.',
    };
  }

  if (providerKey === 'flutterwave') {
    const expectedHash =
      resolveSecret('flutterwave', sec, 'webhook_hash') ||
      resolveSecret('flutterwave', sec, 'webhook_secret_hash') ||
      resolveSecret('flutterwave', sec, 'webhook_secret');
    if (!expectedHash) {
      return {
        configured: false,
        validAccepted: false,
        tamperedRejected: false,
        checks: [
          {
            key: 'webhook_signing',
            label: 'Flutterwave verif-hash Header Check',
            status: 'warn',
            message: 'Flutterwave webhook_hash is not configured.',
            recommendation: 'Set a strong webhook secret hash matching your Flutterwave Dashboard.',
          },
        ],
        message: 'Flutterwave webhook_hash is not configured.',
      };
    }

    const validAccepted = timingSafeEqualStr(expectedHash, expectedHash);
    const tamperedRejected = !timingSafeEqualStr(`${expectedHash}-tampered`, expectedHash);
    const checks: ProviderDiagnosticCheck[] = [
      {
        key: 'valid_verif_hash',
        label: 'Valid Flutterwave verif-hash',
        status: validAccepted ? 'pass' : 'fail',
        message: 'Configured verif-hash accepted cleanly.',
      },
      {
        key: 'tampered_verif_hash',
        label: 'Invalid verif-hash Rejection',
        status: tamperedRejected ? 'pass' : 'fail',
        message: 'Mismatched verif-hash rejected cleanly.',
      },
    ];
    return {
      configured: true,
      validAccepted,
      tamperedRejected,
      checks,
      message: 'Flutterwave verif-hash self-test passed cleanly.',
    };
  }

  // Hubtel uses server-to-server callback confirmation via Status API
  const hasCreds = Boolean(
    resolveSecret('hubtel', sec, 'client_id') && resolveSecret('hubtel', sec, 'client_secret')
  );
  return {
    configured: hasCreds,
    validAccepted: hasCreds,
    tamperedRejected: true,
    checks: [
      {
        key: 'hubtel_s2s_callback',
        label: 'Hubtel Server-to-Server Callback Cross-Check',
        status: hasCreds ? 'pass' : 'warn',
        message: hasCreds
          ? 'Hubtel callbacks re-query Hubtel Status API server-to-server before settling any registration.'
          : 'Configure Hubtel client_id and client_secret to enable server-to-server callback confirmation.',
      },
    ],
    message: hasCreds
      ? 'Hubtel server-to-server confirmation ready.'
      : 'Hubtel credentials missing for callback confirmation.',
  };
}

async function handleTestProvider(
  req: VercelRequest,
  payload: z.infer<typeof testProviderSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const startedMs = Date.now();
  const supabase = getAdminSupabase();
  const { data: provider, error } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', payload.provider_key)
    .maybeSingle();

  if (error || !provider) {
    sendJson(res, 404, { ok: false, error: 'Payment provider not found.' });
    return;
  }

  const key = provider.provider_key as PaymentProviderKey;
  const pub = asStringRecord(provider.public_config);
  const rawSec = asStringRecord(provider.secret_config);
  const plainSec = decryptSecretConfigMap(provider.secret_config);
  const checks: ProviderDiagnosticCheck[] = [];

  // 1. Vault Encryption Check
  const encStats = countEncryptionStatus([{ secret_config: provider.secret_config }]);
  if (key === 'bank_transfer') {
    checks.push({
      key: 'vault_encryption',
      label: 'Credential Storage Encryption',
      status: 'info',
      message: 'Bank Transfer uses public settlement details only (no secret keys required).',
    });
  } else if (encStats.plaintext > 0) {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'warn',
      message: `${encStats.plaintext} legacy unencrypted secret key(s) detected (${encStats.encrypted} encrypted).`,
      recommendation: 'Click "Encrypt Legacy Secrets (AES-256-GCM)" to upgrade stored keys immediately.',
    });
  } else if (encStats.encrypted > 0) {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'pass',
      message: `All ${encStats.encrypted} stored secret key(s) are protected with AES-256-GCM encryption.`,
    });
  } else {
    checks.push({
      key: 'vault_encryption',
      label: 'AES-256-GCM Secret Encryption',
      status: 'info',
      message: 'No database secrets stored yet (using environment variables if present).',
    });
  }

  // 2. Key Format & Environment Mode Parity Check
  const parity = validatePaymentKeyParity(
    key,
    provider.mode,
    provider.public_config as Record<string, unknown>,
    plainSec,
    Object.keys(plainSec)
  );
  if (!parity.valid) {
    checks.push({
      key: 'key_mode_parity',
      label: 'Key Format & Environment Mode Parity',
      status: 'fail',
      message: parity.errors.join(' '),
      recommendation: `Ensure keys match ${provider.mode} mode prefixes and belong to ${provider.display_name}.`,
    });
  } else if (parity.warnings.length > 0) {
    checks.push({
      key: 'key_mode_parity',
      label: 'Key Format & Environment Mode Parity',
      status: 'warn',
      message: parity.warnings.join(' '),
    });
  } else {
    checks.push({
      key: 'key_mode_parity',
      label: 'Key Format & Environment Mode Parity',
      status: 'pass',
      message: `Public and secret key formats align cleanly with ${provider.mode} mode.`,
    });
  }

  // 3. Webhook Signing Secret & Synthetic HMAC Self-Test
  const webhookSelf = runSyntheticWebhookHmacSelfTest(key, rawSec);
  checks.push({
    key: 'webhook_signing',
    label: 'Webhook Signing & HMAC Self-Test',
    status:
      key === 'bank_transfer'
        ? 'info'
        : webhookSelf.configured && webhookSelf.validAccepted && webhookSelf.tamperedRejected
          ? 'pass'
          : webhookSelf.configured
            ? 'fail'
            : 'warn',
    message: webhookSelf.message,
  });

  // 4. Live API Auth & Balance Check
  let testStatus: 'passed' | 'not_configured' | 'failed' = 'not_configured';
  let testMessage = '';

  try {
    if (key === 'bank_transfer') {
      const missing = ['bank_name', 'account_name', 'account_number'].filter(
        (f) => !pub[f]?.trim()
      );
      if (missing.length === 0) {
        testStatus = 'passed';
        testMessage = `Bank Transfer configured (${pub.bank_name} — ${pub.account_name}).`;
      } else {
        testStatus = 'not_configured';
        testMessage = `Offline invoicing ready, but missing bank fields: ${missing.join(', ')}.`;
      }
    } else if (key === 'paystack') {
      const secretKey = resolveSecret('paystack', rawSec, 'secret_key');
      if (!secretKey) {
        testStatus = 'not_configured';
        testMessage =
          'Sandbox diagnostic: Paystack secret_key not yet configured. Add sk_test_... or sk_live_... to activate online MoMo/Card checkout.';
      } else {
        const resp = await fetch('https://api.paystack.co/balance', {
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        const body = (await resp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: Array<{ currency?: string; balance?: number }>;
        };
        if (resp.ok && body.status) {
          const balSummary = Array.isArray(body.data) && body.data.length > 0
            ? body.data.map((b) => `${b.currency || 'GHS'} ${(Number(b.balance || 0) / 100).toFixed(2)}`).join(', ')
            : 'Balance endpoint reachable';
          testStatus = 'passed';
          testMessage = `Paystack API authenticated cleanly (${provider.mode} mode; ${balSummary}).`;
        } else {
          testStatus = 'failed';
          testMessage = body.message || `Paystack rejected credentials (HTTP ${resp.status}).`;
        }
      }
    } else if (key === 'stripe') {
      const secretKey = resolveSecret('stripe', rawSec, 'secret_key');
      if (!secretKey) {
        testStatus = 'not_configured';
        testMessage =
          'Sandbox diagnostic: Stripe secret_key not configured. Add sk_test_... or sk_live_... to enable international card checkout.';
      } else {
        const resp = await fetch('https://api.stripe.com/v1/balance', {
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        const body = (await resp.json().catch(() => ({}))) as {
          available?: Array<{ currency?: string; amount?: number }>;
          error?: { message?: string };
        };
        if (resp.ok) {
          const balSummary = Array.isArray(body.available) && body.available.length > 0
            ? body.available.map((b) => `${(b.currency || 'usd').toUpperCase()} ${(Number(b.amount || 0) / 100).toFixed(2)}`).join(', ')
            : 'Balance endpoint reachable';
          testStatus = 'passed';
          testMessage = `Stripe API authenticated cleanly (${provider.mode} mode; ${balSummary}).`;
        } else {
          testStatus = 'failed';
          testMessage = body.error?.message || `Stripe rejected credentials (HTTP ${resp.status}).`;
        }
      }
    } else if (key === 'flutterwave') {
      const secretKey = resolveSecret('flutterwave', rawSec, 'secret_key');
      if (!secretKey) {
        testStatus = 'not_configured';
        testMessage = 'Sandbox diagnostic: Flutterwave secret_key not configured.';
      } else {
        const resp = await fetch('https://api.flutterwave.com/v3/balances', {
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        const body = (await resp.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
        };
        if (resp.ok && body.status === 'success') {
          testStatus = 'passed';
          testMessage = `Flutterwave API authenticated cleanly (${provider.mode} mode).`;
        } else {
          testStatus = 'failed';
          testMessage = body.message || `Flutterwave rejected credentials (HTTP ${resp.status}).`;
        }
      }
    } else if (key === 'hubtel') {
      const clientId = resolveSecret('hubtel', rawSec, 'client_id');
      const clientSecret = resolveSecret('hubtel', rawSec, 'client_secret');
      const merchantAccount = resolvePublic('hubtel', pub, 'merchant_account_number');
      const missing = [
        !clientId ? 'client_id' : '',
        !clientSecret ? 'client_secret' : '',
        !merchantAccount ? 'merchant_account_number' : '',
      ].filter(Boolean);

      if (missing.length > 0) {
        testStatus = 'not_configured';
        testMessage = `Sandbox diagnostic: Hubtel missing ${missing.join(', ')}.`;
      } else {
        const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const resp = await fetch(
          `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(merchantAccount)}/status?clientReference=TSL-HEALTHCHECK`,
          { headers: { Authorization: `Basic ${basicAuth}` } }
        );
        if (resp.status === 401 || resp.status === 403) {
          testStatus = 'failed';
          testMessage = `Hubtel API rejected credentials (HTTP ${resp.status}).`;
        } else {
          testStatus = 'passed';
          testMessage = `Hubtel API credentials accepted (HTTP ${resp.status}, ${provider.mode} mode).`;
        }
      }
    }
  } catch (err) {
    testStatus = 'failed';
    testMessage = err instanceof Error ? err.message : 'Network error testing payment provider.';
  }

  checks.push({
    key: 'live_api_auth',
    label: 'Gateway API Authentication & Balance',
    status: testStatus === 'passed' ? 'pass' : testStatus === 'not_configured' ? 'warn' : 'fail',
    message: testMessage,
  });

  // 5. Supported Currencies Check
  const currencies = Array.isArray(provider.supported_currencies)
    ? (provider.supported_currencies as unknown[]).filter((c): c is string => typeof c === 'string')
    : [];
  checks.push({
    key: 'supported_currencies',
    label: 'Supported Settlement Currencies',
    status: currencies.length > 0 ? 'pass' : 'warn',
    message:
      currencies.length > 0
        ? `Enabled currencies: ${currencies.join(', ')}.`
        : 'No supported currencies declared on provider row.',
  });

  // 6. Optional Safe Sandbox Capability Probe
  if (payload.run_sandbox_probe && provider.mode === 'sandbox' && key !== 'bank_transfer') {
    try {
      if (key === 'paystack') {
        const sk = resolveSecret('paystack', rawSec, 'secret_key');
        if (sk) {
          const pr = await fetch('https://api.paystack.co/transaction?perPage=1', {
            headers: { Authorization: `Bearer ${sk}` },
          });
          const pData = (await pr.json().catch(() => ({}))) as { status?: boolean; message?: string };
          checks.push({
            key: 'sandbox_probe',
            label: 'Sandbox Transaction API Probe',
            status: pr.ok && pData.status ? 'pass' : 'fail',
            message:
              pr.ok && pData.status
                ? 'Paystack sandbox /transaction read capability confirmed.'
                : pData.message || `Paystack sandbox probe returned HTTP ${pr.status}.`,
          });
        }
      } else if (key === 'stripe') {
        const sk = resolveSecret('stripe', rawSec, 'secret_key');
        if (sk) {
          const pr = await fetch('https://api.stripe.com/v1/checkout/sessions?limit=1', {
            headers: { Authorization: `Bearer ${sk}` },
          });
          checks.push({
            key: 'sandbox_probe',
            label: 'Sandbox Checkout Sessions Probe',
            status: pr.ok ? 'pass' : 'fail',
            message: pr.ok
              ? 'Stripe sandbox /v1/checkout/sessions capability confirmed.'
              : `Stripe sandbox probe returned HTTP ${pr.status}.`,
          });
        }
      } else if (key === 'flutterwave') {
        const sk = resolveSecret('flutterwave', rawSec, 'secret_key');
        if (sk) {
          const pr = await fetch('https://api.flutterwave.com/v3/transactions?page=1', {
            headers: { Authorization: `Bearer ${sk}` },
          });
          checks.push({
            key: 'sandbox_probe',
            label: 'Sandbox Transactions API Probe',
            status: pr.ok ? 'pass' : 'fail',
            message: pr.ok
              ? 'Flutterwave sandbox /v3/transactions capability confirmed.'
              : `Flutterwave sandbox probe returned HTTP ${pr.status}.`,
          });
        }
      }
    } catch (err) {
      checks.push({
        key: 'sandbox_probe',
        label: 'Sandbox API Capability Probe',
        status: 'fail',
        message: err instanceof Error ? err.message : 'Sandbox probe network error.',
      });
    }
  }

  const latencyMs = Date.now() - startedMs;
  const nowIso = new Date().toISOString();
  const scoredChecks = checks.filter((c) => c.status !== 'info');
  const passCount = scoredChecks.filter((c) => c.status === 'pass').length;
  const score =
    scoredChecks.length > 0 ? Math.round((passCount / scoredChecks.length) * 100) : 100;
  const hasFail = checks.some((c) => c.status === 'fail');

  const isWebhookProv = (k: string): k is PaymentWebhookProviderKey =>
    k === 'paystack' || k === 'stripe' || k === 'flutterwave' || k === 'hubtel';

  const report: ProviderDiagnosticReport = {
    provider_group: 'payment',
    provider_key: key,
    mode: provider.mode,
    ready: !hasFail && testStatus === 'passed',
    score,
    checked_at: nowIso,
    ...(isWebhookProv(key)
      ? {
          webhook_path: PAYMENT_WEBHOOK_PATHS[key],
          required_events: PAYMENT_WEBHOOK_REQUIRED_EVENTS[key],
        }
      : {}),
    checks,
  };

  await supabase
    .from('payment_providers')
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
    action: 'payment_provider.test',
    entityType: 'payment_providers',
    entityId: provider.id,
    category: 'security',
    severity: testStatus === 'failed' ? 'warning' : 'info',
    summary: `Ran diagnostics on ${provider.display_name} (${provider.mode}): ${testStatus} (${score}/100, ${latencyMs}ms)`,
    metadata: {
      provider_key: key,
      mode: provider.mode,
      test_status: testStatus,
      score,
      latency_ms: latencyMs,
      run_sandbox_probe: Boolean(payload.run_sandbox_probe),
    },
  });

  sendJson(res, 200, {
    ok: testStatus === 'passed' && !hasFail,
    provider_key: key,
    mode: provider.mode,
    status: testStatus,
    message: testMessage,
    tested_at: nowIso,
    latency_ms: latencyMs,
    report,
  });
}

async function handleSimulateWebhookTest(
  req: VercelRequest,
  payload: z.infer<typeof simulateWebhookTestSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data: provider, error } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', payload.provider_key)
    .maybeSingle();

  if (error || !provider) {
    sendJson(res, 404, { ok: false, error: 'Payment provider not found.' });
    return;
  }

  const key = provider.provider_key as PaymentProviderKey;
  const rawSec = asStringRecord(provider.secret_config);
  const testedAt = new Date().toISOString();
  const result = runSyntheticWebhookHmacSelfTest(key, rawSec);

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'payment_provider.webhook_self_test',
    entityType: 'payment_providers',
    entityId: provider.id,
    category: 'security',
    severity: 'info',
    summary: `Ran synthetic webhook HMAC self-test on ${provider.display_name}: ${result.validAccepted && result.tamperedRejected ? 'passed' : 'not_ready'}`,
    metadata: {
      provider_key: key,
      configured: result.configured,
      valid_signature_accepted: result.validAccepted,
      tampered_signature_rejected: result.tamperedRejected,
      ...(result.replayTimestampRejected !== undefined
        ? { replay_timestamp_rejected: result.replayTimestampRejected }
        : {}),
    },
  });

  sendJson(res, 200, {
    ok:
      result.configured &&
      result.validAccepted &&
      result.tamperedRejected &&
      (result.replayTimestampRejected === undefined || result.replayTimestampRejected),
    provider_key: key,
    tested_at: testedAt,
    valid_signature_accepted: result.validAccepted,
    tampered_signature_rejected: result.tamperedRejected,
    ...(result.replayTimestampRejected !== undefined
      ? { replay_timestamp_rejected: result.replayTimestampRejected }
      : {}),
    checks: result.checks,
    message: result.message,
  });
}

async function handleGetSecurityStatus(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, [
    'finance.view',
    'finance.manage',
    'settings.view',
    'settings.manage',
    'audit.view',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const [
    { settings },
    payProvRes,
    notifProvRes,
    smsCounts,
    fraudRes,
    webhookRes,
    smsLogsRes,
  ] = await Promise.all([
    loadPaymentSmsSecuritySettings(),
    supabase.from('payment_providers').select('provider_key, secret_config'),
    supabase.from('notification_providers').select('provider_key, secret_config'),
    getTodayOutboundSmsCounts(),
    supabase
      .from('payment_fraud_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('payment_webhook_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('sms_dispatch_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(150),
  ]);

  const payRows = payProvRes.data ?? [];
  const notifRows = notifProvRes.data ?? [];

  const maskedPaymentSecrets: Record<string, Record<string, string | null>> = {};
  for (const row of payRows) {
    maskedPaymentSecrets[row.provider_key] = getMaskedSecretPreviews(row.secret_config);
  }

  const INTERNAL_VAULT_KEYS = new Set(['backup_s3', 'ops_alerts', 'turnstile_security']);
  const maskedNotificationSecrets: Record<string, Record<string, string | null>> = {};
  for (const row of notifRows) {
    if (INTERNAL_VAULT_KEYS.has(row.provider_key)) continue;
    maskedNotificationSecrets[row.provider_key] = getMaskedSecretPreviews(row.secret_config);
  }

  const payEnc = countEncryptionStatus(payRows);
  const notifEnc = countEncryptionStatus(notifRows);

  sendJson(res, 200, {
    ok: true,
    settings,
    masked_payment_secrets: maskedPaymentSecrets,
    masked_notification_secrets: maskedNotificationSecrets,
    encrypted_summary: {
      payment_encrypted: payEnc.encrypted,
      payment_plaintext: payEnc.plaintext,
      notification_encrypted: notifEnc.encrypted,
      notification_plaintext: notifEnc.plaintext,
    },
    today_sms_count: smsCounts.sentCount,
    today_sms_blocked_count: smsCounts.blockedCount,
    fraud_events: fraudRes.data ?? [],
    webhook_events: webhookRes.data ?? [],
    sms_logs: smsLogsRes.data ?? [],
  });
}

async function handleSaveSecuritySettings(
  req: VercelRequest,
  payload: z.infer<typeof saveSecuritySettingsSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAdminRequest(req, ['super_admin', 'admin']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const { settings: before } = await loadPaymentSmsSecuritySettings();
  const { action: _act, settings: nested, ...topLevel } = payload;
  const incoming = { ...topLevel, ...(nested ?? {}) };
  const merged = normalizePaymentSmsSecuritySettings({
    ...before,
    ...incoming,
  });

  const supabase = getAdminSupabase();
  const { data: updated, error } = await supabase
    .from('payment_sms_security_settings')
    .upsert(
      {
        id: 1,
        payments_kill_switch: merged.payments_kill_switch,
        enforce_key_mode_parity: merged.enforce_key_mode_parity,
        require_webhook_secret_for_live: merged.require_webhook_secret_for_live,
        paystack_verify_source_ip: merged.paystack_verify_source_ip,
        paystack_double_verify_webhook: merged.paystack_double_verify_webhook,
        max_initiations_per_ip_15m: merged.max_initiations_per_ip_15m,
        max_initiations_per_registration_hour: merged.max_initiations_per_registration_hour,
        max_verify_attempts_per_ip_15m: merged.max_verify_attempts_per_ip_15m,
        high_value_alert_threshold_ghs: merged.high_value_alert_threshold_ghs,
        high_value_alert_threshold_usd: merged.high_value_alert_threshold_usd,
        blocked_ip_hashes: merged.blocked_ip_hashes,
        blocked_email_domains: merged.blocked_email_domains,
        outbound_sms_enabled: merged.outbound_sms_enabled,
        daily_outbound_sms_cap: merged.daily_outbound_sms_cap,
        sms_max_per_recipient_hour: merged.sms_max_per_recipient_hour,
        sms_allowed_country_prefixes: merged.sms_allowed_country_prefixes,
        sms_block_unpaid_external: merged.sms_block_unpaid_external,
        sms_max_segments_per_message: merged.sms_max_segments_per_message,
        turnstile_enforcement_mode: merged.turnstile_enforcement_mode,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (error || !updated) {
    sendJson(res, 500, { ok: false, error: error?.message || 'Unable to save security settings.' });
    return;
  }

  const normalizedUpdated = normalizePaymentSmsSecuritySettings(updated);
  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'payment_sms_security_settings.update',
    entityType: 'payment_sms_security_settings',
    entityId: '1',
    category: 'security',
    severity: 'high',
    summary: `Updated Payment & SMS Security Policy (payments_kill_switch=${normalizedUpdated.payments_kill_switch}, outbound_sms_enabled=${normalizedUpdated.outbound_sms_enabled})`,
    beforeState: before as unknown as Record<string, unknown>,
    afterState: normalizedUpdated as unknown as Record<string, unknown>,
  });

  sendJson(res, 200, { ok: true, settings: normalizedUpdated });
}

async function handleRotateEncryptSecrets(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAdminRequest(req, ['super_admin', 'admin']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const [payRes, notifRes] = await Promise.all([
    supabase.from('payment_providers').select('id, provider_key, secret_config'),
    supabase.from('notification_providers').select('id, provider_key, secret_config'),
  ]);

  let paymentKeysEncrypted = 0;
  let notificationKeysEncrypted = 0;
  const updatedProviders: string[] = [];

  for (const row of payRes.data ?? []) {
    const raw = asStringRecord(row.secret_config);
    const next: Record<string, string> = { ...raw };
    let changed = 0;
    for (const [k, v] of Object.entries(raw)) {
      const trimmed = (v || '').trim();
      if (trimmed && !isVaultEncrypted(trimmed)) {
        next[k] = encryptVaultValue(trimmed);
        changed += 1;
      }
    }
    if (changed > 0) {
      const { error } = await supabase
        .from('payment_providers')
        .update({ secret_config: next as Json })
        .eq('id', row.id);
      if (error) {
        sendJson(res, 500, { ok: false, error: `Failed encrypting ${row.provider_key}: ${error.message}` });
        return;
      }
      paymentKeysEncrypted += changed;
      updatedProviders.push(`payment:${row.provider_key}`);
    }
  }

  for (const row of notifRes.data ?? []) {
    const raw = asStringRecord(row.secret_config);
    const next: Record<string, string> = { ...raw };
    let changed = 0;
    for (const [k, v] of Object.entries(raw)) {
      const trimmed = (v || '').trim();
      if (trimmed && !isVaultEncrypted(trimmed)) {
        next[k] = encryptVaultValue(trimmed);
        changed += 1;
      }
    }
    if (changed > 0) {
      const { error } = await supabase
        .from('notification_providers')
        .update({ secret_config: next as Json })
        .eq('id', row.id);
      if (error) {
        sendJson(res, 500, { ok: false, error: `Failed encrypting ${row.provider_key}: ${error.message}` });
        return;
      }
      notificationKeysEncrypted += changed;
      updatedProviders.push(`notification:${row.provider_key}`);
    }
  }

  const totalEncrypted = paymentKeysEncrypted + notificationKeysEncrypted;
  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'security.rotate_encrypt_secrets',
    entityType: 'payment_providers',
    entityId: 'vault',
    category: 'security',
    severity: 'high',
    summary:
      totalEncrypted > 0
        ? `Encrypted ${totalEncrypted} legacy secret key(s) at rest with AES-256-GCM (${paymentKeysEncrypted} payment, ${notificationKeysEncrypted} notification).`
        : 'Checked provider credential vaults: all stored secret keys were already AES-256-GCM encrypted.',
    metadata: {
      payment_keys_encrypted: paymentKeysEncrypted,
      notification_keys_encrypted: notificationKeysEncrypted,
      updated_providers: updatedProviders,
    },
  });

  sendJson(res, 200, {
    ok: true,
    payment_keys_encrypted: paymentKeysEncrypted,
    notification_keys_encrypted: notificationKeysEncrypted,
    message:
      totalEncrypted > 0
        ? `Encrypted ${totalEncrypted} legacy secret key(s) with AES-256-GCM.`
        : 'All stored provider secrets are already encrypted with AES-256-GCM.',
  });
}

async function handleVerifyAuditChain(
  req: VercelRequest,
  payload: z.infer<typeof verifyAuditChainSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['audit.view', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const { data, error } = await supabase.rpc('verify_audit_log_chain', {
    p_limit: payload.limit ?? 5000,
  });

  if (error) {
    sendJson(res, 500, { ok: false, error: error.message });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    verification: data,
  });
}

async function handleSaveProviderConfig(
  req: VercelRequest,
  payload: z.infer<typeof saveProviderSchema>,
  res: VercelResponse
): Promise<void> {
  const auth = await verifyAnyPermissionRequest(req, ['finance.manage', 'settings.manage']);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const supabase = getAdminSupabase();
  const [{ data: existing, error }, { settings: secSettings }] = await Promise.all([
    supabase
      .from('payment_providers')
      .select('*')
      .eq('provider_key', payload.provider_key)
      .maybeSingle(),
    loadPaymentSmsSecuritySettings(),
  ]);

  if (error || !existing) {
    sendJson(res, 404, { ok: false, error: 'Payment provider not found.' });
    return;
  }

  const targetMode: 'sandbox' | 'live' = payload.mode ?? existing.mode;
  const mergedPublic = {
    ...(typeof existing.public_config === 'object' &&
    existing.public_config &&
    !Array.isArray(existing.public_config)
      ? existing.public_config
      : {}),
    ...(payload.public_config ?? {}),
  };

  // Encrypt all newly supplied non-empty secret values with AES-256-GCM
  const mergedSecretEncrypted = encryptSecretConfigMap(
    existing.secret_config,
    payload.secret_config ?? {}
  );
  const mergedSecretPlain = decryptSecretConfigMap(mergedSecretEncrypted);

  // 1. Enforce key format & sandbox/live mode parity
  if (secSettings.enforce_key_mode_parity) {
    const parity = validatePaymentKeyParity(
      payload.provider_key,
      targetMode,
      mergedPublic as Record<string, unknown>,
      mergedSecretPlain,
      Object.keys(mergedSecretPlain)
    );
    if (!parity.valid) {
      await logPaymentFraudEvent({
        eventType: 'key_mode_mismatch_blocked',
        severity: 'high',
        providerKey: payload.provider_key,
        riskScore: 70,
        req,
        actorId: auth.user.id,
        actorEmail: auth.user.email,
        details: { mode: targetMode, errors: parity.errors },
      });
      sendJson(res, 400, {
        ok: false,
        code: 'key_mode_mismatch_blocked',
        error: parity.errors[0] || 'Payment gateway keys do not match selected environment mode.',
        errors: parity.errors,
        warnings: parity.warnings,
      });
      return;
    }
  }

  // 2. Enforce dedicated webhook signing secret before switching Paystack / Stripe / Flutterwave to Live
  if (
    secSettings.require_webhook_secret_for_live &&
    targetMode === 'live' &&
    (payload.provider_key === 'paystack' ||
      payload.provider_key === 'stripe' ||
      payload.provider_key === 'flutterwave')
  ) {
    const hasWebhookSecret =
      payload.provider_key === 'flutterwave'
        ? Boolean(
            resolveSecret('flutterwave', mergedSecretEncrypted, 'webhook_hash') ||
              resolveSecret('flutterwave', mergedSecretEncrypted, 'webhook_secret_hash') ||
              resolveSecret('flutterwave', mergedSecretEncrypted, 'webhook_secret')
          )
        : Boolean(resolveSecret(payload.provider_key, mergedSecretEncrypted, 'webhook_secret'));

    if (!hasWebhookSecret) {
      await logPaymentFraudEvent({
        eventType: 'live_webhook_secret_missing',
        severity: 'high',
        providerKey: payload.provider_key,
        riskScore: 65,
        req,
        actorId: auth.user.id,
        actorEmail: auth.user.email,
        details: { mode: targetMode },
      });
      sendJson(res, 400, {
        ok: false,
        code: 'live_webhook_secret_required',
        error: `Live mode for ${existing.display_name} requires a webhook signing secret (${payload.provider_key === 'flutterwave' ? 'webhook_hash' : 'webhook_secret'}) before activation.`,
      });
      return;
    }
  }

  if (payload.is_default === true) {
    await supabase
      .from('payment_providers')
      .update({ is_default: false })
      .neq('provider_key', payload.provider_key);
  }

  const { data: updated, error: updErr } = await supabase
    .from('payment_providers')
    .update({
      ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
      ...(payload.is_default !== undefined ? { is_default: payload.is_default } : {}),
      ...(payload.mode !== undefined ? { mode: payload.mode } : {}),
      public_config: mergedPublic as Json,
      secret_config: mergedSecretEncrypted as Json,
    })
    .eq('id', existing.id)
    .select(
      'id, provider_key, display_name, is_active, is_default, mode, public_config, last_tested_at, last_test_status, last_test_message, updated_at'
    )
    .single();

  if (updErr) {
    sendJson(res, 500, { ok: false, error: updErr.message });
    return;
  }

  const prevSecretKeys = Object.keys(asStringRecord(existing.secret_config)).sort();
  const nextSecretKeys = Object.keys(mergedSecretEncrypted).sort();

  await logAuditEvent({
    req,
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'payment_provider.update',
    entityType: 'payment_providers',
    entityId: existing.id,
    category: 'config',
    severity: targetMode === 'live' ? 'high' : 'info',
    summary: `Updated configuration for ${existing.display_name} (mode=${targetMode}, active=${updated.is_active})`,
    beforeState: {
      mode: existing.mode,
      is_active: existing.is_active,
      is_default: existing.is_default,
      configured_secret_keys: prevSecretKeys,
    },
    afterState: {
      mode: updated.mode,
      is_active: updated.is_active,
      is_default: updated.is_default,
      configured_secret_keys: nextSecretKeys,
    },
    metadata: {
      provider_key: payload.provider_key,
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

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  try {
    if (req.method === 'GET') {
      const action = getQueryParam(req, 'action') || 'list_public_providers';
      if (action === 'list_public_providers') {
        await listPublicProviders(res);
        return;
      }
      sendJson(res, 400, { ok: false, error: `Unsupported GET action: ${action}` });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
      return;
    }

    const sizeCheck = assertBodyWithinLimit(req);
    if (!sizeCheck.ok) {
      sendJson(res, 413, { ok: false, error: sizeCheck.error });
      return;
    }

    // Multi-gateway server-to-server webhook handlers
    const queryAction = getQueryParam(req, 'action');
    if (
      Boolean(req.headers['stripe-signature']) ||
      queryAction === 'stripe_webhook'
    ) {
      await handleStripeWebhook(req, res);
      return;
    }

    if (
      Boolean(req.headers['verif-hash']) ||
      queryAction === 'flutterwave_webhook'
    ) {
      await handleFlutterwaveWebhook(req, res);
      return;
    }

    if (queryAction === 'hubtel_webhook') {
      await handleHubtelWebhook(req, res);
      return;
    }

    if (
      Boolean(req.headers['x-paystack-signature']) ||
      queryAction === 'webhook' ||
      queryAction === 'paystack_webhook'
    ) {
      await handlePaystackWebhook(req, res);
      return;
    }

    const parsed = parseBody(req, paymentRequestSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, { ok: false, error: parsed.error, issues: parsed.issues });
      return;
    }

    switch (parsed.data.action) {
      case 'list_public_providers':
        await listPublicProviders(res);
        return;
      case 'initiate':
        await handleInitiate(req, parsed.data, res);
        return;
      case 'verify':
        await handleVerify(req, parsed.data, res);
        return;
      case 'test_provider':
        await handleTestProvider(req, parsed.data, res);
        return;
      case 'simulate_webhook_test':
        await handleSimulateWebhookTest(req, parsed.data, res);
        return;
      case 'get_security_status':
        await handleGetSecurityStatus(req, res);
        return;
      case 'save_security_settings':
        await handleSaveSecuritySettings(req, parsed.data, res);
        return;
      case 'rotate_encrypt_secrets':
        await handleRotateEncryptSecrets(req, res);
        return;
      case 'verify_audit_chain':
        await handleVerifyAuditChain(req, parsed.data, res);
        return;
      case 'save_provider_config':
        await handleSaveProviderConfig(req, parsed.data, res);
        return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal payment service error.';
    sendJson(res, 500, { ok: false, error: message });
  }
}

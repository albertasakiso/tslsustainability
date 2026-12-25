/**
 * TSL Sustainability & TSL Academy — Payment Security, SMS Anti-Pumping Guard,
 * Cloudflare Turnstile Staging & Audit Chain Pure Shared Utilities.
 *
 * Browser + Node safe (zero server-only imports).
 */

/* ----------------------------------------------------------------------------
 * 1. Official Gateway Webhook Endpoints, Required Events & Source IP Allowlist
 * ---------------------------------------------------------------------------- */

export const PAYSTACK_OFFICIAL_WEBHOOK_IPS = [
  '52.31.139.75',
  '52.49.173.169',
  '52.214.14.220',
] as const;

export const PAYMENT_WEBHOOK_PATHS = {
  paystack: '/api/payments?action=paystack_webhook',
  stripe: '/api/payments?action=stripe_webhook',
  flutterwave: '/api/payments?action=flutterwave_webhook',
  hubtel: '/api/payments?action=hubtel_webhook',
} as const;

export type PaymentWebhookProviderKey = keyof typeof PAYMENT_WEBHOOK_PATHS;

export const PAYMENT_WEBHOOK_REQUIRED_EVENTS: Record<
  PaymentWebhookProviderKey,
  readonly string[]
> = {
  paystack: [
    'charge.success',
    'refund.processed',
    'refund.failed',
    'charge.dispute.create',
    'charge.dispute.remind',
    'charge.dispute.resolve',
  ],
  stripe: [
    'checkout.session.completed',
    'payment_intent.succeeded',
    'charge.refunded',
    'charge.dispute.created',
  ],
  flutterwave: ['charge.completed', 'transfer.completed'],
  hubtel: ['Success', 'Paid', 'Failed'],
};

/* ----------------------------------------------------------------------------
 * 2. Diagnostic, Security Policy & Audit Chain Type Definitions
 * ---------------------------------------------------------------------------- */

export type ProviderDiagnosticStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface ProviderDiagnosticCheck {
  key: string;
  label: string;
  status: ProviderDiagnosticStatus;
  message: string;
  recommendation?: string;
}

export interface ProviderDiagnosticReport {
  provider_group: 'payment' | 'notification' | 'security';
  provider_key: string;
  mode?: 'sandbox' | 'live';
  ready: boolean;
  score: number;
  checked_at: string;
  webhook_path?: string;
  required_events?: readonly string[];
  checks: ProviderDiagnosticCheck[];
}

export interface AuditChainVerificationResult {
  intact: boolean;
  total_checked: number;
  first_seq: number | null;
  last_seq: number | null;
  broken_seq: number | null;
  broken_id: string | null;
  reason: string | null;
  checked_at: string;
}

export interface ValidationOutcome {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export type TurnstileEnforcementMode = 'deferred_svg_only' | 'auto_when_configured';

export interface PaymentSmsSecuritySettings {
  id: number;
  payments_kill_switch: boolean;
  enforce_key_mode_parity: boolean;
  require_webhook_secret_for_live: boolean;
  paystack_verify_source_ip: boolean;
  paystack_double_verify_webhook: boolean;
  max_initiations_per_ip_15m: number;
  max_initiations_per_registration_hour: number;
  max_verify_attempts_per_ip_15m: number;
  high_value_alert_threshold_ghs: number;
  high_value_alert_threshold_usd: number;
  blocked_ip_hashes: string[];
  blocked_email_domains: string[];
  outbound_sms_enabled: boolean;
  daily_outbound_sms_cap: number;
  sms_max_per_recipient_hour: number;
  sms_allowed_country_prefixes: string[];
  sms_block_unpaid_external: boolean;
  sms_max_segments_per_message: number;
  turnstile_enforcement_mode: TurnstileEnforcementMode;
  updated_at?: string;
}

export const DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS: PaymentSmsSecuritySettings = {
  id: 1,
  payments_kill_switch: false,
  enforce_key_mode_parity: true,
  require_webhook_secret_for_live: true,
  paystack_verify_source_ip: false,
  paystack_double_verify_webhook: true,
  max_initiations_per_ip_15m: 10,
  max_initiations_per_registration_hour: 5,
  max_verify_attempts_per_ip_15m: 30,
  high_value_alert_threshold_ghs: 25000,
  high_value_alert_threshold_usd: 2000,
  blocked_ip_hashes: [],
  blocked_email_domains: [],
  outbound_sms_enabled: true,
  daily_outbound_sms_cap: 200,
  sms_max_per_recipient_hour: 3,
  sms_allowed_country_prefixes: ['233'],
  sms_block_unpaid_external: true,
  sms_max_segments_per_message: 3,
  turnstile_enforcement_mode: 'auto_when_configured',
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clampNonNegMoney(val: unknown, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function cleanStringList(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out = raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
  return Array.from(new Set(out));
}

export function normalizePaymentSmsSecuritySettings(
  raw: unknown
): PaymentSmsSecuritySettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS,
      blocked_ip_hashes: [],
      blocked_email_domains: [],
      sms_allowed_country_prefixes: ['233'],
    };
  }
  const r = raw as Record<string, unknown>;
  const def = DEFAULT_PAYMENT_SMS_SECURITY_SETTINGS;
  const prefixes = cleanStringList(r.sms_allowed_country_prefixes, def.sms_allowed_country_prefixes)
    .map((p) => p.replace(/\D+/g, ''))
    .filter((p) => p.length >= 1 && p.length <= 4);

  return {
    id: 1,
    payments_kill_switch:
      typeof r.payments_kill_switch === 'boolean'
        ? r.payments_kill_switch
        : def.payments_kill_switch,
    enforce_key_mode_parity:
      typeof r.enforce_key_mode_parity === 'boolean'
        ? r.enforce_key_mode_parity
        : def.enforce_key_mode_parity,
    require_webhook_secret_for_live:
      typeof r.require_webhook_secret_for_live === 'boolean'
        ? r.require_webhook_secret_for_live
        : def.require_webhook_secret_for_live,
    paystack_verify_source_ip:
      typeof r.paystack_verify_source_ip === 'boolean'
        ? r.paystack_verify_source_ip
        : def.paystack_verify_source_ip,
    paystack_double_verify_webhook:
      typeof r.paystack_double_verify_webhook === 'boolean'
        ? r.paystack_double_verify_webhook
        : def.paystack_double_verify_webhook,
    max_initiations_per_ip_15m: clampInt(
      r.max_initiations_per_ip_15m,
      1,
      500,
      def.max_initiations_per_ip_15m
    ),
    max_initiations_per_registration_hour: clampInt(
      r.max_initiations_per_registration_hour,
      1,
      100,
      def.max_initiations_per_registration_hour
    ),
    max_verify_attempts_per_ip_15m: clampInt(
      r.max_verify_attempts_per_ip_15m,
      1,
      1000,
      def.max_verify_attempts_per_ip_15m
    ),
    high_value_alert_threshold_ghs: clampNonNegMoney(
      r.high_value_alert_threshold_ghs,
      def.high_value_alert_threshold_ghs
    ),
    high_value_alert_threshold_usd: clampNonNegMoney(
      r.high_value_alert_threshold_usd,
      def.high_value_alert_threshold_usd
    ),
    blocked_ip_hashes: cleanStringList(r.blocked_ip_hashes, []),
    blocked_email_domains: cleanStringList(r.blocked_email_domains, []).map((d) =>
      d.toLowerCase().replace(/^@+/, '')
    ),
    outbound_sms_enabled:
      typeof r.outbound_sms_enabled === 'boolean'
        ? r.outbound_sms_enabled
        : def.outbound_sms_enabled,
    daily_outbound_sms_cap: clampInt(
      r.daily_outbound_sms_cap,
      1,
      100000,
      def.daily_outbound_sms_cap
    ),
    sms_max_per_recipient_hour: clampInt(
      r.sms_max_per_recipient_hour,
      1,
      50,
      def.sms_max_per_recipient_hour
    ),
    sms_allowed_country_prefixes: prefixes.length > 0 ? prefixes : ['233'],
    sms_block_unpaid_external:
      typeof r.sms_block_unpaid_external === 'boolean'
        ? r.sms_block_unpaid_external
        : def.sms_block_unpaid_external,
    sms_max_segments_per_message: clampInt(
      r.sms_max_segments_per_message,
      1,
      10,
      def.sms_max_segments_per_message
    ),
    turnstile_enforcement_mode:
      r.turnstile_enforcement_mode === 'deferred_svg_only'
        ? 'deferred_svg_only'
        : 'auto_when_configured',
    ...(typeof r.updated_at === 'string' ? { updated_at: r.updated_at } : {}),
  };
}

/* ----------------------------------------------------------------------------
 * 3. Payment Gateway Key Mode Parity & Cross-Provider Paste Validator
 * ---------------------------------------------------------------------------- */

function readStr(obj: Record<string, unknown> | null | undefined, key: string): string {
  if (!obj) return '';
  const val = obj[key];
  return typeof val === 'string' ? val.trim() : '';
}

function isStripeShapedKey(val: string): boolean {
  // Stripe modern keys start with pk_live_51 / pk_test_51 / sk_live_51 / sk_test_51 / rk_live_51 / rk_test_51
  return /^(pk|sk|rk)_(live|test)_51[A-Za-z0-9]{16,}$/.test(val);
}

/**
 * Validates payment gateway public/secret keys against sandbox/live mode parity
 * and detects accidental cross-provider key pastes (e.g. Stripe `whsec_` or
 * Stripe `sk_live_51...` pasted into Paystack, or swapped public/secret fields).
 */
export function validatePaymentKeyParity(
  providerKey: string,
  mode: 'sandbox' | 'live',
  publicConfig?: Record<string, unknown> | null,
  secretConfig?: Record<string, unknown> | null,
  existingConfiguredKeys: readonly string[] = []
): ValidationOutcome {
  const errors: string[] = [];
  const warnings: string[] = [];
  const provider = (providerKey || '').trim().toLowerCase();
  const configured = new Set(existingConfiguredKeys.map((k) => k.trim()));

  const hasSecret = (key: string): boolean =>
    readStr(secretConfig, key).length > 0 || configured.has(key);

  if (provider === 'bank_transfer') {
    const bankName = readStr(publicConfig, 'bank_name');
    const accountNum = readStr(publicConfig, 'account_number');
    if (!bankName || !accountNum) {
      warnings.push(
        'Bank name or account number is blank in Bank Transfer configuration.'
      );
    }
    return { valid: true, errors, warnings };
  }

  if (provider === 'paystack') {
    const pubKey = readStr(publicConfig, 'public_key');
    const secKey = readStr(secretConfig, 'secret_key');
    const webhookSecret = readStr(secretConfig, 'webhook_secret');

    if (pubKey) {
      if (pubKey.startsWith('sk_') || pubKey.startsWith('whsec_')) {
        errors.push(
          'A secret or webhook signing key was pasted into the Paystack Public Key field.'
        );
      } else if (pubKey.startsWith('FLWPUBK') || pubKey.startsWith('FLWSECK')) {
        errors.push(
          'A Flutterwave key was pasted into the Paystack Public Key field.'
        );
      } else if (isStripeShapedKey(pubKey)) {
        errors.push(
          'A Stripe publishable key (pk_*_51...) was pasted into the Paystack Public Key field.'
        );
      } else if (mode === 'live' && !pubKey.startsWith('pk_live_')) {
        errors.push(
          'Live mode requires a Paystack public key beginning with pk_live_.'
        );
      } else if (mode === 'sandbox' && !pubKey.startsWith('pk_test_')) {
        errors.push(
          'Sandbox mode requires a Paystack public key beginning with pk_test_.'
        );
      }
    }

    if (secKey) {
      if (secKey.startsWith('pk_')) {
        errors.push(
          'A public key was pasted into the Paystack Secret Key field.'
        );
      } else if (secKey.startsWith('whsec_')) {
        errors.push(
          'A Stripe webhook signing secret (whsec_) was pasted into the Paystack Secret Key field.'
        );
      } else if (secKey.startsWith('FLWSECK') || secKey.startsWith('FLWPUBK')) {
        errors.push(
          'A Flutterwave key was pasted into the Paystack Secret Key field.'
        );
      } else if (isStripeShapedKey(secKey)) {
        errors.push(
          'A Stripe secret key (sk_*_51...) was pasted into the Paystack Secret Key field.'
        );
      } else if (mode === 'live' && !secKey.startsWith('sk_live_')) {
        errors.push(
          'Live mode requires a Paystack secret key beginning with sk_live_.'
        );
      } else if (mode === 'sandbox' && !secKey.startsWith('sk_test_')) {
        errors.push(
          'Sandbox mode requires a Paystack secret key beginning with sk_test_.'
        );
      }
    } else if (!hasSecret('secret_key')) {
      warnings.push('Paystack secret_key is not yet stored on the server.');
    }

    if (webhookSecret && webhookSecret.startsWith('whsec_')) {
      errors.push(
        'Stripe whsec_ signing secrets are not used by Paystack (Paystack signs webhooks with your Paystack secret key).'
      );
    }

    if (mode === 'live' && !hasSecret('webhook_secret') && !hasSecret('secret_key')) {
      warnings.push(
        'Configure Paystack live credentials before enabling live checkout webhooks.'
      );
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  if (provider === 'stripe') {
    const pubKey = readStr(publicConfig, 'publishable_key') || readStr(publicConfig, 'public_key');
    const secKey = readStr(secretConfig, 'secret_key');
    const webhookSecret = readStr(secretConfig, 'webhook_secret');

    if (pubKey) {
      if (pubKey.startsWith('sk_') || pubKey.startsWith('rk_') || pubKey.startsWith('whsec_')) {
        errors.push(
          'A secret or webhook key was pasted into the Stripe Publishable Key field.'
        );
      } else if (pubKey.startsWith('FLWPUBK') || pubKey.startsWith('FLWSECK')) {
        errors.push(
          'A Flutterwave key was pasted into the Stripe Publishable Key field.'
        );
      } else if (mode === 'live' && !pubKey.startsWith('pk_live_')) {
        errors.push('Stripe live mode requires a publishable key starting with pk_live_.');
      } else if (mode === 'sandbox' && !pubKey.startsWith('pk_test_')) {
        errors.push('Stripe sandbox mode requires a publishable key starting with pk_test_.');
      }
    }

    if (secKey) {
      if (secKey.startsWith('whsec_')) {
        errors.push(
          'A Stripe webhook signing secret (whsec_) was pasted into the Secret Key field. Move it to Webhook Secret.'
        );
      } else if (secKey.startsWith('pk_')) {
        errors.push('A publishable key was pasted into the Stripe Secret Key field.');
      } else if (secKey.startsWith('FLWSECK') || secKey.startsWith('FLWPUBK')) {
        errors.push('A Flutterwave key was pasted into the Stripe Secret Key field.');
      } else if (
        mode === 'live' &&
        !secKey.startsWith('sk_live_') &&
        !secKey.startsWith('rk_live_')
      ) {
        errors.push('Stripe live mode requires a secret key starting with sk_live_ or rk_live_.');
      } else if (
        mode === 'sandbox' &&
        !secKey.startsWith('sk_test_') &&
        !secKey.startsWith('rk_test_')
      ) {
        errors.push('Stripe sandbox mode requires a secret key starting with sk_test_ or rk_test_.');
      }
    } else if (!hasSecret('secret_key')) {
      warnings.push('Stripe secret_key is not yet stored on the server.');
    }

    if (webhookSecret && !webhookSecret.startsWith('whsec_')) {
      errors.push('Stripe webhook signing secrets must begin with whsec_.');
    }

    if (mode === 'live' && !hasSecret('webhook_secret')) {
      warnings.push(
        'Stripe live mode should have a dedicated whsec_ webhook signing secret configured.'
      );
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  if (provider === 'flutterwave') {
    const pubKey = readStr(publicConfig, 'public_key');
    const secKey = readStr(secretConfig, 'secret_key');
    const hashKey =
      readStr(secretConfig, 'webhook_secret_hash') || readStr(secretConfig, 'webhook_secret');

    if (pubKey) {
      if (pubKey.startsWith('pk_') || pubKey.startsWith('sk_') || pubKey.startsWith('whsec_')) {
        errors.push(
          'A Paystack or Stripe key was pasted into the Flutterwave Public Key field.'
        );
      } else if (pubKey.startsWith('FLWSECK')) {
        errors.push(
          'A Flutterwave Secret Key (FLWSECK...) was pasted into the Public Key field.'
        );
      } else if (mode === 'sandbox' && !pubKey.startsWith('FLWPUBK_TEST-')) {
        errors.push(
          'Flutterwave sandbox mode requires a public key starting with FLWPUBK_TEST-.'
        );
      } else if (
        mode === 'live' &&
        (!pubKey.startsWith('FLWPUBK-') || pubKey.startsWith('FLWPUBK_TEST-'))
      ) {
        errors.push(
          'Flutterwave live mode requires a live public key starting with FLWPUBK- (not FLWPUBK_TEST-).'
        );
      }
    }

    if (secKey) {
      if (secKey.startsWith('pk_') || secKey.startsWith('sk_') || secKey.startsWith('whsec_')) {
        errors.push(
          'A Paystack or Stripe key was pasted into the Flutterwave Secret Key field.'
        );
      } else if (secKey.startsWith('FLWPUBK')) {
        errors.push(
          'A Flutterwave Public Key (FLWPUBK...) was pasted into the Secret Key field.'
        );
      } else if (mode === 'sandbox' && !secKey.startsWith('FLWSECK_TEST-')) {
        errors.push(
          'Flutterwave sandbox mode requires a secret key starting with FLWSECK_TEST-.'
        );
      } else if (
        mode === 'live' &&
        (!secKey.startsWith('FLWSECK-') || secKey.startsWith('FLWSECK_TEST-'))
      ) {
        errors.push(
          'Flutterwave live mode requires a live secret key starting with FLWSECK- (not FLWSECK_TEST-).'
        );
      }
    } else if (!hasSecret('secret_key')) {
      warnings.push('Flutterwave secret_key is not yet stored on the server.');
    }

    if (
      mode === 'live' &&
      !hashKey &&
      !hasSecret('webhook_secret_hash') &&
      !hasSecret('webhook_secret')
    ) {
      warnings.push(
        'Flutterwave live mode requires a webhook_secret_hash (verif-hash) for webhook authentication.'
      );
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  if (provider === 'hubtel') {
    const clientId = readStr(publicConfig, 'client_id') || readStr(secretConfig, 'client_id');
    const clientSecret = readStr(secretConfig, 'client_secret');
    const merchantAcct =
      readStr(publicConfig, 'merchant_account_number') ||
      readStr(publicConfig, 'pos_sales_id');

    if (clientSecret && (clientSecret.startsWith('sk_') || clientSecret.startsWith('FLWSECK') || clientSecret.startsWith('whsec_'))) {
      errors.push('A key from another payment gateway was pasted into Hubtel Client Secret.');
    }
    if (!clientId && !hasSecret('client_id')) {
      warnings.push('Hubtel client_id is missing.');
    }
    if (!clientSecret && !hasSecret('client_secret')) {
      warnings.push('Hubtel client_secret is missing.');
    }
    if (!merchantAcct) {
      warnings.push('Hubtel merchant_account_number / POS Sales ID is missing.');
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  return { valid: true, errors, warnings };
}

/* ----------------------------------------------------------------------------
 * 4. SMS Provider Configuration Validator & Phone Anti-Pumping Utilities
 * ---------------------------------------------------------------------------- */

const E164_PHONE_RE = /^\+[1-9]\d{6,14}$/;
const TWILIO_SID_RE = /^AC[a-fA-F0-9]{32}$/;
const GHANA_SENDER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9 _-]{1,10}$/;

/**
 * Validates SMS gateway sender IDs, credentials, and country prefix lists
 * before saving or sending test dispatches.
 */
export function validateSmsProviderConfig(
  providerKey: string,
  senderId: string | null | undefined,
  publicConfig?: Record<string, unknown> | null,
  secretConfig?: Record<string, unknown> | null
): ValidationOutcome {
  const errors: string[] = [];
  const warnings: string[] = [];
  const provider = (providerKey || '').trim().toLowerCase();
  const cleanSender = (senderId || '').trim();

  if (provider === 'twilio') {
    const accountSid =
      readStr(publicConfig, 'account_sid') || readStr(secretConfig, 'account_sid');
    const authToken = readStr(secretConfig, 'auth_token');
    const fromNumber =
      cleanSender || readStr(publicConfig, 'from_number');

    if (accountSid && !TWILIO_SID_RE.test(accountSid)) {
      errors.push(
        'Twilio Account SID must be 34 characters starting with AC followed by 32 hex characters.'
      );
    } else if (!accountSid) {
      warnings.push('Twilio Account SID is not configured.');
    }

    if (fromNumber && !E164_PHONE_RE.test(fromNumber)) {
      errors.push(
        'Twilio From number must use international E.164 format (for example +15551234567).'
      );
    } else if (!fromNumber) {
      warnings.push('Twilio E.164 From number is not set.');
    }

    if (authToken && authToken.length < 16) {
      errors.push('Twilio Auth Token appears too short.');
    }
  } else if (provider === 'arkesel' || provider === 'mnotify' || provider === 'hubtel_sms') {
    if (!cleanSender) {
      errors.push('Ghana SMS gateways require a registered alphanumeric Sender ID (max 11 characters).');
    } else if (cleanSender.length > 11) {
      errors.push(
        `Sender ID "${cleanSender}" is ${cleanSender.length} characters; Ghana telcos enforce a maximum of 11 characters.`
      );
    } else if (!GHANA_SENDER_ID_RE.test(cleanSender)) {
      errors.push(
        'Sender ID must contain only letters, digits, spaces, hyphens, or underscores (2–11 characters).'
      );
    }

    if (provider === 'hubtel_sms') {
      const clientId = readStr(publicConfig, 'client_id') || readStr(secretConfig, 'client_id');
      if (clientId && clientId.startsWith('AC') && TWILIO_SID_RE.test(clientId)) {
        errors.push('A Twilio Account SID was pasted into Hubtel SMS Client ID.');
      }
    }
  } else if (cleanSender.length > 15) {
    warnings.push('Sender ID exceeds 15 characters and may be rejected by mobile carriers.');
  }

  // Validate optional allowed_country_prefixes if supplied in publicConfig
  const rawPrefixes = publicConfig?.allowed_country_prefixes;
  if (Array.isArray(rawPrefixes)) {
    for (const p of rawPrefixes) {
      const s = String(p ?? '').trim();
      if (!/^\d{1,4}$/.test(s)) {
        errors.push(
          `Invalid country calling code prefix "${s}". Use 1 to 4 digits without a leading "+" (for example 233).`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Masks a telephone number for privacy-preserving logs and UI tables
 * (e.g. `+233 244 641 447` -> `+233••••447`, `0244641447` -> `024••••447`).
 */
export function maskPhoneNumber(rawPhone: string): string {
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) return '••••';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length <= 4) {
    return `${hasPlus ? '+' : ''}••••`;
  }
  const headLen = digits.length >= 9 ? 3 : 2;
  const tailLen = digits.length >= 7 ? 3 : 2;
  const head = digits.slice(0, headLen);
  const tail = digits.slice(-tailLen);
  return `${hasPlus ? '+' : ''}${head}••••${tail}`;
}

/**
 * Checks whether a normalized phone digit string matches one of the allowed
 * international calling code prefixes (e.g. `['233']`). Handles local Ghana
 * `0XXXXXXXXX` (10-digit) format by mapping it to `233` automatically.
 */
export function extractCountryPrefix(
  normalizedDigits: string,
  allowedPrefixes: readonly string[] = ['233']
): { matched: boolean; prefix: string } {
  let digits = (normalizedDigits || '').replace(/\D+/g, '');
  if (digits.startsWith('00') && digits.length > 6) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 10) {
    // Local Ghana 10-digit mobile format (024xxxxxxx, 050xxxxxxx, etc.) -> 233xxxxxxxxx
    digits = `233${digits.slice(1)}`;
  }

  if (!digits) {
    return { matched: false, prefix: '' };
  }

  const cleanedAllowed = allowedPrefixes
    .map((p) => String(p ?? '').replace(/\D+/g, ''))
    .filter((p) => p.length >= 1 && p.length <= 4)
    .sort((a, b) => b.length - a.length);

  for (const prefix of cleanedAllowed) {
    if (digits.startsWith(prefix)) {
      return { matched: true, prefix };
    }
  }

  return {
    matched: false,
    prefix: digits.slice(0, Math.min(3, digits.length)),
  };
}

/* ----------------------------------------------------------------------------
 * 5. Cloudflare Turnstile Key Format Validators
 * ---------------------------------------------------------------------------- */

const TURNSTILE_SITE_KEY_RE = /^(0x4|[123]x0)[A-Za-z0-9_-]{8,120}$/;
const TURNSTILE_SECRET_KEY_RE = /^(0x4|[123]x0)[A-Za-z0-9_-]{12,160}$/;

export function isValidTurnstileSiteKey(key: string): boolean {
  const trimmed = (key || '').trim();
  return TURNSTILE_SITE_KEY_RE.test(trimmed);
}

export function isValidTurnstileSecretKey(key: string): boolean {
  const trimmed = (key || '').trim();
  return TURNSTILE_SECRET_KEY_RE.test(trimmed);
}

import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Json, PaymentProviderKey } from '../src/lib/database.types';
import { dispatchVerifiedPaymentConfirmation } from './notifications';
import {
  applyCors,
  assertBodyWithinLimit,
  asStringRecord,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  isAllowedCallbackUrl,
  logAuditEvent,
  parseBody,
  sendJson,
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
  saveProviderSchema,
]);

function resolveSecret(
  providerKey: PaymentProviderKey,
  secretConfig: Record<string, string>,
  field: string
): string {
  const fromDb = (secretConfig[field] ?? '').trim();
  if (fromDb) return fromDb;

  const envMap: Record<string, string | undefined> = {
    'paystack:secret_key': process.env.PAYSTACK_SECRET_KEY,
    'paystack:webhook_secret': process.env.PAYSTACK_WEBHOOK_SECRET,
    'hubtel:client_id': process.env.HUBTEL_CLIENT_ID,
    'hubtel:client_secret': process.env.HUBTEL_CLIENT_SECRET,
    'flutterwave:secret_key': process.env.FLUTTERWAVE_SECRET_KEY,
    'flutterwave:webhook_hash': process.env.FLUTTERWAVE_WEBHOOK_HASH,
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

async function handleInitiate(
  payload: z.infer<typeof initiateSchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();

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

  const amount = Number(reg.total_amount ?? 0);
  const currency = (reg.currency || 'GHS').toUpperCase();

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

    sendJson(res, 200, {
      ok: true,
      payment_required: false,
      already_settled: true,
      payment_status: 'waived',
      payment_provider: 'free_registration',
      registration_code: reg.registration_code,
      payment_instructions: paymentInstructions,
      message: 'No fee is due for this registration. Your seat is confirmed.',
    });
    return;
  }

  // Enforce same-origin callback_url to prevent open-redirect spoofing
  if (payload.callback_url && !isAllowedCallbackUrl(payload.callback_url, siteUrl)) {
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
      status: 'initiated',
      payer_email: reg.primary_contact_email,
      payer_name: reg.primary_contact_name,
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

  await supabase
    .from('event_registrations')
    .update({
      payment_provider: providerKey,
      payment_reference: reference,
    })
    .eq('id', reg.id);

  // 1. Offline Bank Transfer / Corporate Invoice
  if (providerKey === 'bank_transfer') {
    await supabase
      .from('payment_transactions')
      .update({ status: 'pending' })
      .eq('id', tx.id);

    sendJson(res, 200, {
      ok: true,
      provider_key: 'bank_transfer',
      mode: provider.mode,
      reference,
      invoice_number: reg.invoice_number,
      amount,
      currency,
      bank_details: provider.public_config,
      payment_instructions: paymentInstructions,
      message:
        'Corporate invoice generated. Quote your invoice number when completing bank transfer or cheque settlement.',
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
  payload: z.infer<typeof verifySchema>,
  res: VercelResponse
): Promise<void> {
  const supabase = getAdminSupabase();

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
      message: 'Payment already verified.',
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
  let verifyMessage = 'Payment verification pending.';

  if (providerKey === 'bank_transfer') {
    sendJson(res, 200, {
      ok: false,
      verified: false,
      status: 'pending',
      payment_status: 'pending',
      reference: tx.external_reference,
      registration_id: tx.registration_id,
      error:
        'Bank transfers are verified manually by TSL Finance once funds clear against your invoice reference.',
      message:
        'Bank transfers are verified manually by TSL Finance once funds clear against your invoice reference.',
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
      data?: { status?: string; amount?: number; currency?: string; reference?: string };
    };
    gatewayPayload = data;
    const paidMajor = Number(data.data?.amount ?? 0) / 100;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = String(data.data?.currency ?? '').toUpperCase();
    const gwRef = String(data.data?.reference ?? '').trim();

    verified =
      resp.ok &&
      Boolean(data.status) &&
      gwStatus === 'success' &&
      gwRef.toUpperCase() === txRef.toUpperCase() &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Paystack payment verified.';
    } else if (['failed', 'abandoned', 'reversed'].includes(gwStatus)) {
      gatewayStatus = 'failed';
      verifyMessage = `Paystack payment ${gwStatus}.`;
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.message || `Paystack status: ${gwStatus || 'unverified'}`;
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
        error: 'Stripe secret key or Checkout Session ID missing for verification.',
      });
      return;
    }
    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } }
    );
    const data = (await resp.json().catch(() => ({}))) as {
      status?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      client_reference_id?: string;
      error?: { message?: string };
    };
    gatewayPayload = data;
    const paidMajor = Number(data.amount_total ?? 0) / 100;
    const gwCurrency = String(data.currency ?? '').toUpperCase();
    const gwRef = String(data.client_reference_id ?? '').trim();

    verified =
      resp.ok &&
      data.payment_status === 'paid' &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      paidMajor + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Stripe Checkout session verified as paid.';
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
      data?: { status?: string; amount?: number; currency?: string; tx_ref?: string };
    };
    gatewayPayload = data;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = String(data.data?.currency ?? '').toUpperCase();
    const gwRef = String(data.data?.tx_ref ?? '').trim();

    verified =
      resp.ok &&
      data.status === 'success' &&
      gwStatus === 'successful' &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      Number(data.data?.amount ?? 0) + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Flutterwave payment verified.';
    } else if (['failed', 'cancelled'].includes(gwStatus)) {
      gatewayStatus = 'failed';
      verifyMessage = `Flutterwave payment ${gwStatus}.`;
    } else {
      gatewayStatus = 'pending';
      verifyMessage = data.message || `Flutterwave status: ${gwStatus || 'unverified'}`;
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
      data?: { status?: string; amount?: number; currency?: string; clientReference?: string };
      message?: string;
    };
    gatewayPayload = data;
    const gwStatus = String(data.data?.status ?? '').toLowerCase();
    const gwCurrency = data.data?.currency ? String(data.data.currency).toUpperCase() : txCurrency;
    const gwRef = data.data?.clientReference ? String(data.data.clientReference).trim() : txRef;

    verified =
      resp.ok &&
      gwStatus === 'paid' &&
      gwRef === txRef &&
      gwCurrency === txCurrency &&
      Number(data.data?.amount ?? 0) + 0.01 >= Number(tx.amount);

    if (verified) {
      gatewayStatus = 'succeeded';
      verifyMessage = 'Hubtel transaction verified as paid.';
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
    // Atomic settlement transition: only the winning request dispatches verified confirmation email
    const { data: transitioned } = await supabase
      .from('payment_transactions')
      .update({
        status: 'succeeded',
        verified_at: nowIso,
        raw_payload: gatewayPayload as Json,
      })
      .eq('id', tx.id)
      .neq('status', 'succeeded')
      .select('id')
      .maybeSingle();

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

      if (transitioned) {
        const conf = await dispatchVerifiedPaymentConfirmation(tx.registration_id);
        confirmationDispatched = conf.emailSent;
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

async function handlePaystackWebhook(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const sigHeader = req.headers['x-paystack-signature'];
  const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
  if (!signature || !signature.trim()) {
    sendJson(res, 401, { ok: false, error: 'Missing x-paystack-signature header.' });
    return;
  }

  const supabase = getAdminSupabase();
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

  const reqRawBody = (req as unknown as { rawBody?: unknown }).rawBody;
  const rawBodyStr =
    typeof reqRawBody === 'string'
      ? reqRawBody
      : typeof req.body === 'string'
        ? req.body
        : Buffer.isBuffer(req.body)
          ? req.body.toString('utf8')
          : JSON.stringify(req.body ?? {});

  const expectedSig = crypto
    .createHmac('sha512', webhookSecret)
    .update(rawBodyStr, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    sendJson(res, 401, { ok: false, error: 'Invalid Paystack webhook signature.' });
    return;
  }

  let eventPayload: {
    event?: string;
    data?: {
      status?: string;
      reference?: string;
      amount?: number;
      currency?: string;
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

  if (eventPayload.event !== 'charge.success' || !eventPayload.data?.reference) {
    sendJson(res, 200, { ok: true, ignored: true, event: eventPayload.event ?? 'unknown' });
    return;
  }

  const ref = String(eventPayload.data.reference).trim();
  const { data: tx } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('external_reference', ref)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!tx) {
    sendJson(res, 200, { ok: true, ignored: true, reason: 'Transaction reference not found.' });
    return;
  }

  const paidMajor = Number(eventPayload.data.amount ?? 0) / 100;
  const gwCurrency = String(eventPayload.data.currency ?? '').toUpperCase();
  const txCurrency = (tx.currency || 'GHS').toUpperCase();
  const validCharge =
    String(eventPayload.data.status ?? '').toLowerCase() === 'success' &&
    gwCurrency === txCurrency &&
    paidMajor + 0.01 >= Number(tx.amount);

  if (!validCharge) {
    sendJson(res, 200, {
      ok: false,
      verified: false,
      error: 'Webhook charge amount, currency, or status did not match expected transaction.',
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const { data: transitioned } = await supabase
    .from('payment_transactions')
    .update({
      status: 'succeeded',
      verified_at: nowIso,
      raw_payload: eventPayload as unknown as Json,
    })
    .eq('id', tx.id)
    .neq('status', 'succeeded')
    .select('id')
    .maybeSingle();

  let confirmationDispatched = false;
  if (tx.registration_id) {
    await supabase
      .from('event_registrations')
      .update({
        payment_status: 'paid',
        status: 'confirmed',
        payment_provider: 'paystack',
        payment_reference: tx.external_reference,
      })
      .eq('id', tx.registration_id);

    if (transitioned) {
      const conf = await dispatchVerifiedPaymentConfirmation(tx.registration_id);
      confirmationDispatched = conf.emailSent;
      await logAuditEvent({
        action: 'payment.webhook_settled',
        entityType: 'payment_transactions',
        entityId: tx.id,
        summary: `Paystack webhook settled transaction ${ref} (${txCurrency} ${tx.amount})`,
        metadata: {
          provider_key: 'paystack',
          reference: ref,
          registration_id: tx.registration_id,
          confirmation_dispatched: confirmationDispatched,
        },
      });
    }
  }

  sendJson(res, 200, {
    ok: true,
    verified: true,
    reference: ref,
    settled: Boolean(transitioned),
    confirmation_dispatched: confirmationDispatched,
  });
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
  const sec = asStringRecord(provider.secret_config);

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
      const secretKey = resolveSecret('paystack', sec, 'secret_key');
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
        };
        if (resp.ok && body.status) {
          testStatus = 'passed';
          testMessage = `Paystack API authenticated cleanly (${provider.mode} mode).`;
        } else {
          testStatus = 'failed';
          testMessage = body.message || `Paystack rejected credentials (HTTP ${resp.status}).`;
        }
      }
    } else if (key === 'stripe') {
      const secretKey = resolveSecret('stripe', sec, 'secret_key');
      if (!secretKey) {
        testStatus = 'not_configured';
        testMessage =
          'Sandbox diagnostic: Stripe secret_key not configured. Add sk_test_... or sk_live_... to enable international card checkout.';
      } else {
        const resp = await fetch('https://api.stripe.com/v1/balance', {
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        const body = (await resp.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        if (resp.ok) {
          testStatus = 'passed';
          testMessage = `Stripe API authenticated cleanly (${provider.mode} mode).`;
        } else {
          testStatus = 'failed';
          testMessage = body.error?.message || `Stripe rejected credentials (HTTP ${resp.status}).`;
        }
      }
    } else if (key === 'flutterwave') {
      const secretKey = resolveSecret('flutterwave', sec, 'secret_key');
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
      const clientId = resolveSecret('hubtel', sec, 'client_id');
      const clientSecret = resolveSecret('hubtel', sec, 'client_secret');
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

  const nowIso = new Date().toISOString();
  await supabase
    .from('payment_providers')
    .update({
      last_tested_at: nowIso,
      last_test_status: testStatus,
      last_test_message: testMessage,
    })
    .eq('id', provider.id);

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'payment_provider.test',
    entityType: 'payment_providers',
    entityId: provider.id,
    summary: `Tested ${provider.display_name}: ${testStatus}`,
    metadata: { provider_key: key, test_status: testStatus, test_message: testMessage },
  });

  sendJson(res, 200, {
    ok: testStatus === 'passed',
    provider_key: key,
    status: testStatus,
    message: testMessage,
    tested_at: nowIso,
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
  const { data: existing, error } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', payload.provider_key)
    .maybeSingle();

  if (error || !existing) {
    sendJson(res, 404, { ok: false, error: 'Payment provider not found.' });
    return;
  }

  if (payload.is_default === true) {
    await supabase
      .from('payment_providers')
      .update({ is_default: false })
      .neq('provider_key', payload.provider_key);
  }

  const mergedPublic = {
    ...(typeof existing.public_config === 'object' && existing.public_config && !Array.isArray(existing.public_config)
      ? existing.public_config
      : {}),
    ...(payload.public_config ?? {}),
  };

  const mergedSecret: Record<string, string> = {
    ...asStringRecord(existing.secret_config),
  };
  if (payload.secret_config) {
    for (const [k, v] of Object.entries(payload.secret_config)) {
      if (v.trim() !== '') {
        mergedSecret[k] = v.trim();
      }
    }
  }

  const { data: updated, error: updErr } = await supabase
    .from('payment_providers')
    .update({
      ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
      ...(payload.is_default !== undefined ? { is_default: payload.is_default } : {}),
      ...(payload.mode !== undefined ? { mode: payload.mode } : {}),
      public_config: mergedPublic as Json,
      secret_config: mergedSecret as Json,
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

  await logAuditEvent({
    actorId: auth.user.id,
    actorEmail: auth.user.email,
    action: 'payment_provider.update',
    entityType: 'payment_providers',
    entityId: existing.id,
    summary: `Updated configuration for ${existing.display_name}`,
    metadata: {
      provider_key: payload.provider_key,
      updated_secret_keys: Object.keys(payload.secret_config ?? {}).filter(
        (k) => (payload.secret_config?.[k] ?? '').trim() !== ''
      ),
    },
  });

  sendJson(res, 200, { ok: true, provider: updated });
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

    // Paystack HMAC-SHA512 server-to-server webhook handler
    if (
      Boolean(req.headers['x-paystack-signature']) ||
      getQueryParam(req, 'action') === 'webhook'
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
        await handleInitiate(parsed.data, res);
        return;
      case 'verify':
        await handleVerify(parsed.data, res);
        return;
      case 'test_provider':
        await handleTestProvider(req, parsed.data, res);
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

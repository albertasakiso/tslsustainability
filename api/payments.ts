import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Json, PaymentProviderKey } from '../src/lib/database.types';
import { isAllowedTslMediaUrl } from './_lib/alumniAuth';
import { ensureInvoiceForRegistration } from './_lib/invoiceHelpers';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import { applyPromoCodeToRegistration } from './my-pass';
import { dispatchVerifiedPaymentConfirmation, notifyInternalAlert } from './notifications';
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
      verifyMessage = 'Paystack payment confirmed.';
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
      verifyMessage = 'Flutterwave payment confirmed.';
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

      // Keep public.invoices synchronized immediately on verified online payment
      try {
        await ensureInvoiceForRegistration(tx.registration_id);
      } catch {
        // Non-fatal: invoice can still be generated on demand
      }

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
    return {
      ok: false,
      settled: false,
      confirmationDispatched: false,
      reason: 'Webhook charge amount or currency did not match expected transaction.',
    };
  }

  const nowIso = new Date().toISOString();
  const { data: transitioned } = await supabase
    .from('payment_transactions')
    .update({
      status: 'succeeded',
      verified_at: nowIso,
      raw_payload: params.gatewayPayload as Json,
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
        payment_provider: params.providerKey,
        payment_reference: tx.external_reference,
      })
      .eq('id', tx.registration_id);

    try {
      await ensureInvoiceForRegistration(tx.registration_id);
    } catch {
      // Non-fatal
    }

    if (transitioned) {
      const conf = await dispatchVerifiedPaymentConfirmation(tx.registration_id);
      confirmationDispatched = conf.emailSent;
      await logAuditEvent({
        action: 'payment.webhook_settled',
        entityType: 'payment_transactions',
        entityId: tx.id,
        summary: `${params.providerKey} webhook settled transaction ${params.reference} (${txCurrency} ${tx.amount})`,
        metadata: {
          provider_key: params.providerKey,
          reference: params.reference,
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

  if (!signature || !signature.trim()) {
    await logWebhookEvent({
      provider: 'paystack',
      externalEventId: null,
      eventType: 'missing_signature',
      reference: null,
      signatureValid: false,
      status: 'failed',
      payload: {},
      errorMessage: 'Missing x-paystack-signature header.',
    });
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
    await logWebhookEvent({
      provider: 'paystack',
      externalEventId: null,
      eventType: 'invalid_signature',
      reference: null,
      signatureValid: false,
      status: 'failed',
      payload: {},
      errorMessage: 'Invalid Paystack webhook HMAC-SHA512 signature.',
    });
    await Promise.allSettled([
      notifyInternalAlert(supabase, {
        category: 'webhook_security',
        severity: 'warning',
        dedupeKey: 'webhook_sig_fail:paystack',
        subject: 'Paystack Webhook Signature Verification Failed',
        summary: 'A webhook POST to /api/payments failed Paystack HMAC-SHA512 signature verification.',
      }),
      dispatchOpsAlert(supabase, 'webhook_signature_failed', {
        title: 'Paystack Webhook Signature Failure',
        summary: 'Incoming POST /api/payments failed Paystack HMAC-SHA512 signature check.',
        severity: 'warning',
        fields: { Provider: 'Paystack', Endpoint: '/api/payments' },
      }),
    ]);
    sendJson(res, 401, { ok: false, error: 'Invalid Paystack webhook signature.' });
    return;
  }

  let eventPayload: {
    event?: string;
    data?: {
      id?: string | number;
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
    sendJson(res, 200, { ok: true, duplicate: true, event: eventType, reference: ref });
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
    const settled = await settleTransactionFromWebhook({
      providerKey: 'paystack',
      reference: ref,
      paidMajor: Number(eventPayload.data?.amount ?? 0) / 100,
      gatewayCurrency: String(eventPayload.data?.currency ?? 'GHS').toUpperCase(),
      gatewayPayload: eventPayload,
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
      await createChargebackChallengeFromWebhook({
        providerKey: 'paystack',
        reference: ref,
        amountMajor,
        currency,
        reason,
        disputeId: eventPayload.data?.id ? String(eventPayload.data.id) : undefined,
      });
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

  if (!headerVal) {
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

  // Parse `t=<unix>,v1=<hex>`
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
    await logWebhookEvent({
      provider: 'stripe',
      externalEventId: null,
      eventType: 'invalid_signature',
      reference: null,
      signatureValid: false,
      status: 'failed',
      payload: {},
      errorMessage: 'Invalid Stripe webhook signature or stale timestamp.',
    });
    await dispatchOpsAlert(supabase, 'webhook_signature_failed', {
      title: 'Stripe Webhook Signature Failure',
      summary: 'Incoming POST /api/payments failed Stripe HMAC-SHA256 signature or replay timestamp check.',
      severity: 'warning',
      fields: { Provider: 'Stripe', Endpoint: '/api/payments' },
    });
    sendJson(res, 401, { ok: false, error: 'Invalid Stripe webhook signature.' });
    return;
  }

  let ev: {
    id?: string;
    type?: string;
    data?: {
      object?: {
        id?: string;
        client_reference_id?: string;
        payment_status?: string;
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
    sendJson(res, 200, { ok: true, duplicate: true, event: eventType });
    return;
  }

  if (eventType === 'checkout.session.completed' && ref && obj.payment_status === 'paid') {
    const settled = await settleTransactionFromWebhook({
      providerKey: 'stripe',
      reference: ref,
      paidMajor: Number(obj.amount_total ?? 0) / 100,
      gatewayCurrency: String(obj.currency ?? 'USD').toUpperCase(),
      gatewayPayload: ev,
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

  if (eventType === 'charge.dispute.created' && ref) {
    await createChargebackChallengeFromWebhook({
      providerKey: 'stripe',
      reference: ref,
      amountMajor: Number(obj.amount ?? 0) / 100,
      currency: String(obj.currency ?? 'USD').toUpperCase(),
      reason: obj.reason || 'Stripe chargeback dispute opened',
      disputeId: obj.id,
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

  const { data: provider } = await supabase
    .from('payment_providers')
    .select('*')
    .eq('provider_key', 'flutterwave')
    .maybeSingle();

  const sec = asStringRecord(provider?.secret_config);
  const expectedHash = resolveSecret('flutterwave', sec, 'webhook_hash');
  if (!expectedHash) {
    sendJson(res, 503, { ok: false, error: 'Flutterwave webhook hash is not configured.' });
    return;
  }

  if (!providedHash || !timingSafeEqualStr(providedHash.trim(), expectedHash.trim())) {
    await logWebhookEvent({
      provider: 'flutterwave',
      externalEventId: null,
      eventType: 'invalid_signature',
      reference: null,
      signatureValid: false,
      status: 'failed',
      payload: {},
      errorMessage: 'Invalid Flutterwave verif-hash header.',
    });
    await dispatchOpsAlert(supabase, 'webhook_signature_failed', {
      title: 'Flutterwave Webhook Signature Failure',
      summary: 'Incoming POST /api/payments failed Flutterwave verif-hash header check.',
      severity: 'warning',
      fields: { Provider: 'Flutterwave', Endpoint: '/api/payments' },
    });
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
    sendJson(res, 503, { ok: false, error: 'Hubtel credentials are not configured for server verification.' });
    return;
  }

  // Server-to-server verification against Hubtel Status API (never blindly trust callback POST body)
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const statusResp = await fetch(
    `https://api-txnstatus.hubtel.com/transactions/${encodeURIComponent(posId)}/status?clientReference=${encodeURIComponent(ref)}`,
    { headers: { Authorization: `Basic ${basicAuth}` } }
  );
  const statusJson = (await statusResp.json().catch(() => ({}))) as {
    data?: { status?: string; amount?: number; currency?: string; clientReference?: string };
  };

  const verifiedPaid =
    statusResp.ok && String(statusJson.data?.status ?? '').toLowerCase() === 'paid';

  const logged = await logWebhookEvent({
    provider: 'hubtel',
    externalEventId: externalId,
    eventType: verifiedPaid ? 'payment.paid' : `payment.${String(statusJson.data?.status ?? 'pending').toLowerCase()}`,
    reference: ref,
    signatureValid: verifiedPaid,
    status: 'received',
    payload: { callback: body, verified_status: statusJson },
  });

  if (logged.duplicate) {
    sendJson(res, 200, { ok: true, duplicate: true, reference: ref });
    return;
  }

  if (!verifiedPaid) {
    await updateWebhookEventStatus(logged.id, 'ignored', 'Hubtel server status check was not paid.');
    sendJson(res, 200, { ok: true, verified: false, reference: ref });
    return;
  }

  const settled = await settleTransactionFromWebhook({
    providerKey: 'hubtel',
    reference: ref,
    paidMajor: Number(statusJson.data?.amount ?? body.Data?.Amount ?? 0),
    gatewayCurrency: String(statusJson.data?.currency ?? 'GHS').toUpperCase(),
    gatewayPayload: { callback: body, verified_status: statusJson },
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

    // Multi-gateway verified server-to-server webhook handlers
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

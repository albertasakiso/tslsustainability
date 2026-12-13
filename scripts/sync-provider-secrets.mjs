/**
 * Syncs Paystack Sandbox and Brevo SMTP Relay credentials from `.env.local`
 * into live Supabase `public.payment_providers` and `public.notification_providers`.
 *
 * SERVER-ONLY script — never logs secret values.
 * Usage: node scripts/sync-provider-secrets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing ${filePath}. Cannot sync provider secrets.`);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvFile(path.join(ROOT_DIR, '.env.local'));

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!supabaseUrl || !secretKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local.');
  }

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // 1. Sync Paystack Sandbox Provider
  const paystackPublic = (
    process.env.PAYSTACK_PUBLIC_KEY ||
    process.env.VITE_PAYSTACK_PUBLIC_KEY ||
    ''
  ).trim();
  const paystackSecret = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  const paystackMode = paystackSecret.startsWith('sk_live_') ? 'live' : 'sandbox';

  if (paystackPublic || paystackSecret) {
    const { data: existingPaystack, error: fetchErr } = await supabase
      .from('payment_providers')
      .select('id, public_config, secret_config')
      .eq('provider_key', 'paystack')
      .maybeSingle();

    if (fetchErr || !existingPaystack) {
      throw new Error(`Paystack provider row not found: ${fetchErr?.message || 'missing row'}`);
    }

    // Clear other default flags before marking paystack default
    await supabase
      .from('payment_providers')
      .update({ is_default: false })
      .neq('provider_key', 'paystack');

    const nextPublic = {
      ...(existingPaystack.public_config || {}),
      ...(paystackPublic ? { public_key: paystackPublic } : {}),
    };
    const nextSecret = {
      ...(existingPaystack.secret_config || {}),
      ...(paystackSecret ? { secret_key: paystackSecret } : {}),
    };

    const { error: updErr } = await supabase
      .from('payment_providers')
      .update({
        is_active: true,
        is_default: true,
        mode: paystackMode,
        public_config: nextPublic,
        secret_config: nextSecret,
      })
      .eq('id', existingPaystack.id);

    if (updErr) throw new Error(`Failed updating Paystack provider: ${updErr.message}`);
    console.log(
      `[sync] paystack updated (mode=${paystackMode}, active=true, default=true, public_key=${Boolean(paystackPublic)}, secret_key=${Boolean(paystackSecret)})`
    );
  } else {
    console.log('[sync] paystack skipped (no PAYSTACK_* keys in .env.local)');
  }

  // 2. Sync Brevo SMTP Relay into `brevo` (default email) and `custom_smtp`
  const smtpHost = (process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com').trim();
  const smtpPort = Number(process.env.BREVO_SMTP_PORT || 587);
  const smtpUser = (process.env.BREVO_SMTP_USER || '').trim();
  const smtpPass = (process.env.BREVO_SMTP_PASS || '').trim();
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderName = (
    process.env.BREVO_SENDER_NAME ||
    process.env.EMAIL_FROM_NAME ||
    'TSL Sustainability & TSL Academy'
  ).trim();
  const senderEmail = (
    process.env.BREVO_SENDER_EMAIL ||
    process.env.EMAIL_FROM_ADDRESS ||
    'info@tslsustainability.com'
  ).trim();

  if (smtpUser && smtpPass) {
    // Ensure brevo is the single default email provider
    await supabase
      .from('notification_providers')
      .update({ is_default: false })
      .eq('channel', 'email')
      .neq('provider_key', 'brevo');

    // Update `brevo` provider with Brevo SMTP relay config (plus optional API key)
    const { data: existingBrevo, error: brevoFetchErr } = await supabase
      .from('notification_providers')
      .select('id, public_config, secret_config')
      .eq('provider_key', 'brevo')
      .maybeSingle();

    if (brevoFetchErr || !existingBrevo) {
      throw new Error(`Brevo provider row not found: ${brevoFetchErr?.message || 'missing row'}`);
    }

    const brevoPublic = {
      ...(existingBrevo.public_config || {}),
      transport: brevoApiKey ? 'api_or_smtp' : 'smtp_relay',
      smtp_host: smtpHost,
      smtp_port: smtpPort,
      smtp_secure: smtpPort === 465,
      require_tls: true,
      reply_to: senderEmail,
    };

    const brevoSecret = {
      ...(existingBrevo.secret_config || {}),
      ...(brevoApiKey ? { api_key: brevoApiKey } : {}),
      smtp_user: smtpUser,
      smtp_pass: smtpPass,
    };

    const { error: brevoUpdErr } = await supabase
      .from('notification_providers')
      .update({
        is_active: true,
        is_default: true,
        sender_name: senderName,
        sender_address_or_id: senderEmail,
        public_config: brevoPublic,
        secret_config: brevoSecret,
      })
      .eq('id', existingBrevo.id);

    if (brevoUpdErr) throw new Error(`Failed updating Brevo provider: ${brevoUpdErr.message}`);
    console.log(
      `[sync] brevo updated (active=true, default=true, smtp_host=${smtpHost}:${smtpPort}, smtp_user=${smtpUser}, sender=${senderEmail})`
    );

    // Also configure `custom_smtp` with the same Brevo SMTP relay credentials so either option works seamlessly
    const { data: existingSmtp, error: smtpFetchErr } = await supabase
      .from('notification_providers')
      .select('id, public_config, secret_config')
      .eq('provider_key', 'custom_smtp')
      .maybeSingle();

    if (!smtpFetchErr && existingSmtp) {
      const smtpPublic = {
        ...(existingSmtp.public_config || {}),
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        require_tls: true,
      };
      const smtpSecret = {
        ...(existingSmtp.secret_config || {}),
        username: smtpUser,
        password: smtpPass,
      };

      const { error: smtpUpdErr } = await supabase
        .from('notification_providers')
        .update({
          is_active: true,
          is_default: false,
          sender_name: senderName,
          sender_address_or_id: senderEmail,
          public_config: smtpPublic,
          secret_config: smtpSecret,
        })
        .eq('id', existingSmtp.id);

      if (smtpUpdErr) {
        throw new Error(`Failed updating custom_smtp provider: ${smtpUpdErr.message}`);
      }
      console.log(
        `[sync] custom_smtp updated (active=true, default=false, host=${smtpHost}:${smtpPort})`
      );
    }
  } else {
    console.log('[sync] brevo/custom_smtp skipped (no BREVO_SMTP_* credentials in .env.local)');
  }

  console.log('[sync] Provider secret sync complete (zero secrets printed).');
}

main().catch((err) => {
  console.error('[sync] Failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

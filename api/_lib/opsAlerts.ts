import net from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database.types';
import { readVaultSecrets } from './secretVault';
import { checkRateLimit, getAdminSupabase, getSiteUrl } from './supabase';

export type OpsAlertEventKey =
  | 'payment_challenge_created'
  | 'po_submitted'
  | 'webhook_signature_failed'
  | 'health_degraded'
  | 'offsite_backup_completed';

export interface AlertWebhookConfig {
  enabled: boolean;
  slack_enabled: boolean;
  teams_enabled: boolean;
  whatsapp_enabled: boolean;
  events: Record<OpsAlertEventKey, boolean>;
}

export interface OpsAlertPayload {
  title: string;
  summary: string;
  severity?: 'info' | 'warning' | 'critical';
  fields?: Record<string, string | number | boolean | null | undefined>;
  url?: string;
  force?: boolean;
  channelFilter?: 'all' | 'slack' | 'teams' | 'whatsapp';
}

export interface ChannelDispatchStatus {
  attempted: boolean;
  ok: boolean;
  status?: number;
  message: string;
}

export interface OpsAlertDispatchResult {
  dispatched: boolean;
  skippedReason?: string;
  channels: {
    slack: ChannelDispatchStatus;
    teams: ChannelDispatchStatus;
    whatsapp: ChannelDispatchStatus;
  };
}

export const DEFAULT_ALERT_WEBHOOK_CONFIG: AlertWebhookConfig = {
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

const EVENT_LABELS: Record<OpsAlertEventKey, string> = {
  payment_challenge_created: 'Payment Challenge Logged',
  po_submitted: 'Corporate PO Submitted',
  webhook_signature_failed: 'Webhook Signature Failure',
  health_degraded: 'Platform Health Degraded',
  offsite_backup_completed: 'Off-Site Backup Completed',
};

export function parseAlertWebhookConfig(raw: unknown): AlertWebhookConfig {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const rawEvents =
    obj.events && typeof obj.events === 'object' && !Array.isArray(obj.events)
      ? (obj.events as Record<string, unknown>)
      : {};

  return {
    enabled: Boolean(obj.enabled),
    slack_enabled: Boolean(obj.slack_enabled),
    teams_enabled: Boolean(obj.teams_enabled),
    whatsapp_enabled: Boolean(obj.whatsapp_enabled),
    events: {
      payment_challenge_created:
        typeof rawEvents.payment_challenge_created === 'boolean'
          ? rawEvents.payment_challenge_created
          : true,
      po_submitted:
        typeof rawEvents.po_submitted === 'boolean' ? rawEvents.po_submitted : true,
      webhook_signature_failed:
        typeof rawEvents.webhook_signature_failed === 'boolean'
          ? rawEvents.webhook_signature_failed
          : true,
      health_degraded:
        typeof rawEvents.health_degraded === 'boolean' ? rawEvents.health_degraded : true,
      offsite_backup_completed:
        typeof rawEvents.offsite_backup_completed === 'boolean'
          ? rawEvents.offsite_backup_completed
          : true,
    },
  };
}

function isSafeExternalHttpsUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const ipVer = net.isIP(host);
    if (ipVer === 4) {
      const [a, b] = host.split('.').map(Number);
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
    } else if (ipVer === 6) {
      if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function sendSlackBlockKit(
  webhookUrl: string,
  eventKey: OpsAlertEventKey,
  payload: OpsAlertPayload
): Promise<ChannelDispatchStatus> {
  if (!isSafeExternalHttpsUrl(webhookUrl)) {
    return { attempted: false, ok: false, message: 'Invalid or unsafe Slack webhook URL.' };
  }
  const severity = (payload.severity ?? 'info').toUpperCase();
  const fieldPairs = Object.entries(payload.fields ?? {})
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .slice(0, 10);

  const blocks: Record<string, unknown>[] = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `[${severity}] ${payload.title}`.slice(0, 150),
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${EVENT_LABELS[eventKey]}*\n${payload.summary}`,
      },
    },
  ];

  if (fieldPairs.length > 0) {
    blocks.push({
      type: 'section',
      fields: fieldPairs.map(([k, v]) => ({
        type: 'mrkdwn',
        text: `*${k}:*\n${String(v)}`,
      })),
    });
  }

  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `TSL Sustainability Ops · ${new Date().toISOString()}${payload.url ? ` · <${payload.url}|Open Admin Console>` : ''}`,
      },
    ],
  });

  try {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `[TSL ${severity}] ${payload.title}: ${payload.summary}`,
        blocks,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return {
      attempted: true,
      ok: resp.ok,
      status: resp.status,
      message: resp.ok ? 'Slack alert delivered.' : `Slack returned HTTP ${resp.status}.`,
    };
  } catch (err) {
    return {
      attempted: true,
      ok: false,
      message: err instanceof Error ? err.message : 'Slack webhook request failed.',
    };
  }
}

async function sendTeamsAdaptiveCard(
  webhookUrl: string,
  eventKey: OpsAlertEventKey,
  payload: OpsAlertPayload
): Promise<ChannelDispatchStatus> {
  if (!isSafeExternalHttpsUrl(webhookUrl)) {
    return { attempted: false, ok: false, message: 'Invalid or unsafe Microsoft Teams webhook URL.' };
  }
  const severity = (payload.severity ?? 'info').toUpperCase();
  const facts = Object.entries(payload.fields ?? {})
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .slice(0, 10)
    .map(([k, v]) => ({ title: k, value: String(v) }));

  const cardPayload = {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              text: `[TSL ${severity}] ${payload.title}`,
              wrap: true,
            },
            {
              type: 'TextBlock',
              isSubtle: true,
              spacing: 'None',
              text: `${EVENT_LABELS[eventKey]} · ${new Date().toISOString()}`,
              wrap: true,
            },
            {
              type: 'TextBlock',
              text: payload.summary,
              wrap: true,
            },
            ...(facts.length > 0 ? [{ type: 'FactSet', facts }] : []),
          ],
          ...(payload.url
            ? {
                actions: [
                  {
                    type: 'Action.OpenUrl',
                    title: 'Open TSL Admin Console',
                    url: payload.url,
                  },
                ],
              }
            : {}),
        },
      },
    ],
  };

  try {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardPayload),
      signal: AbortSignal.timeout(5000),
    });
    return {
      attempted: true,
      ok: resp.ok,
      status: resp.status,
      message: resp.ok ? 'Microsoft Teams card delivered.' : `Teams returned HTTP ${resp.status}.`,
    };
  } catch (err) {
    return {
      attempted: true,
      ok: false,
      message: err instanceof Error ? err.message : 'Microsoft Teams webhook request failed.',
    };
  }
}

async function sendWhatsAppCloudMessage(
  phoneNumberId: string,
  accessToken: string,
  recipientPhone: string,
  eventKey: OpsAlertEventKey,
  payload: OpsAlertPayload
): Promise<ChannelDispatchStatus> {
  const cleanId = phoneNumberId.replace(/[^0-9]/g, '');
  const cleanTo = recipientPhone.replace(/[^\d]/g, '');
  if (!cleanId || !accessToken.trim() || cleanTo.length < 9) {
    return {
      attempted: false,
      ok: false,
      message: 'WhatsApp Business Cloud API phone_number_id, access_token, and recipient_phone are required.',
    };
  }

  const severity = (payload.severity ?? 'info').toUpperCase();
  const detailLines = Object.entries(payload.fields ?? {})
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .slice(0, 6)
    .map(([k, v]) => `- ${k}: ${String(v)}`);

  const bodyText = [
    `[TSL ${severity}] ${payload.title}`,
    `Event: ${EVENT_LABELS[eventKey]}`,
    payload.summary,
    ...detailLines,
    payload.url ? `Admin: ${payload.url}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1024);

  try {
    const resp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(cleanId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanTo,
          type: 'text',
          text: {
            preview_url: false,
            body: bodyText,
          },
        }),
        signal: AbortSignal.timeout(5000),
      }
    );
    const json = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    return {
      attempted: true,
      ok: resp.ok,
      status: resp.status,
      message: resp.ok
        ? 'WhatsApp Business alert delivered.'
        : json.error?.message || `WhatsApp Graph API returned HTTP ${resp.status}.`,
    };
  } catch (err) {
    return {
      attempted: true,
      ok: false,
      message: err instanceof Error ? err.message : 'WhatsApp Business Cloud request failed.',
    };
  }
}

/**
 * Non-blocking real-time Ops Alert dispatcher supporting Slack Incoming Webhooks (Block Kit),
 * Microsoft Teams Incoming Webhooks (Adaptive Card), and WhatsApp Business Cloud API.
 * Reads channel toggles from `site_settings.alert_webhook_config` and encrypted credentials
 * from `secretVault('ops_alerts')` with env-var fallbacks. Never throws.
 */
export async function dispatchOpsAlert(
  supabase: SupabaseClient<Database> | null,
  eventKey: OpsAlertEventKey,
  payload: OpsAlertPayload
): Promise<OpsAlertDispatchResult> {
  const skippedChannel = (msg: string): ChannelDispatchStatus => ({
    attempted: false,
    ok: false,
    message: msg,
  });
  const emptyResult = (skippedReason: string): OpsAlertDispatchResult => ({
    dispatched: false,
    skippedReason,
    channels: {
      slack: skippedChannel(skippedReason),
      teams: skippedChannel(skippedReason),
      whatsapp: skippedChannel(skippedReason),
    },
  });

  try {
    if (!payload.force) {
      const rl = checkRateLimit(`ops_alert:${eventKey}`, 5, 10 * 60_000);
      if (!rl.allowed) {
        return emptyResult('Alert rate-limited within 10-minute window.');
      }
    }

    const client = supabase ?? getAdminSupabase();
    const [{ data: settings }, vault] = await Promise.all([
      client
        .from('site_settings')
        .select('alert_webhook_config')
        .eq('singleton_key', 'default')
        .maybeSingle(),
      readVaultSecrets('ops_alerts', client),
    ]);

    const config = parseAlertWebhookConfig(settings?.alert_webhook_config);
    if (!payload.force) {
      if (!config.enabled) {
        return emptyResult('Real-time Ops Alerting is disabled.');
      }
      if (!config.events[eventKey]) {
        return emptyResult(`Alert event "${eventKey}" is toggled off.`);
      }
    }

    const filter = payload.channelFilter ?? 'all';
    const siteUrl = getSiteUrl();
    const enrichedPayload: OpsAlertPayload = {
      ...payload,
      url: payload.url || `${siteUrl}/admin/monitoring`,
    };

    const slackUrl = (vault.slack_webhook_url || process.env.SLACK_WEBHOOK_URL || '').trim();
    const teamsUrl = (vault.teams_webhook_url || process.env.TEAMS_WEBHOOK_URL || '').trim();
    const waPhoneId = (
      vault.whatsapp_phone_number_id ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      ''
    ).trim();
    const waToken = (
      vault.whatsapp_access_token ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      ''
    ).trim();
    const waRecipient = (
      vault.whatsapp_recipient_phone ||
      process.env.WHATSAPP_RECIPIENT_PHONE ||
      ''
    ).trim();

    const shouldSlack =
      (filter === 'all' || filter === 'slack') &&
      (payload.force ? Boolean(slackUrl) : config.slack_enabled && Boolean(slackUrl));
    const shouldTeams =
      (filter === 'all' || filter === 'teams') &&
      (payload.force ? Boolean(teamsUrl) : config.teams_enabled && Boolean(teamsUrl));
    const shouldWhatsApp =
      (filter === 'all' || filter === 'whatsapp') &&
      (payload.force
        ? Boolean(waPhoneId && waToken && waRecipient)
        : config.whatsapp_enabled && Boolean(waPhoneId && waToken && waRecipient));

    const [slack, teams, whatsapp] = await Promise.all([
      shouldSlack
        ? sendSlackBlockKit(slackUrl, eventKey, enrichedPayload)
        : Promise.resolve(
            skippedChannel(slackUrl ? 'Slack channel disabled.' : 'Slack webhook URL not configured.')
          ),
      shouldTeams
        ? sendTeamsAdaptiveCard(teamsUrl, eventKey, enrichedPayload)
        : Promise.resolve(
            skippedChannel(teamsUrl ? 'Teams channel disabled.' : 'Teams webhook URL not configured.')
          ),
      shouldWhatsApp
        ? sendWhatsAppCloudMessage(waPhoneId, waToken, waRecipient, eventKey, enrichedPayload)
        : Promise.resolve(
            skippedChannel(
              waPhoneId && waToken && waRecipient
                ? 'WhatsApp channel disabled.'
                : 'WhatsApp Business credentials not configured.'
            )
          ),
    ]);

    const dispatched = slack.ok || teams.ok || whatsapp.ok;
    return {
      dispatched,
      channels: { slack, teams, whatsapp },
    };
  } catch (err) {
    return emptyResult(
      err instanceof Error ? err.message : 'Ops alert dispatch encountered an error.'
    );
  }
}

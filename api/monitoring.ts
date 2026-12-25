import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import type { Json } from '../src/lib/database.types';
import {
  dispatchOpsAlert,
  parseAlertWebhookConfig,
  type AlertWebhookConfig,
} from './_lib/opsAlerts';
import { maskSecretPreview, readVaultSecrets, writeVaultSecrets } from './_lib/secretVault';
import {
  applyCors,
  getAdminSupabase,
  getQueryParam,
  getSiteUrl,
  logAuditEvent,
  parseBody,
  sendJson,
  verifyAdminRequest,
  verifyAnyPermissionRequest,
} from './_lib/supabase';

const alertEventsSchema = z.object({
  payment_challenge_created: z.boolean().optional(),
  po_submitted: z.boolean().optional(),
  webhook_signature_failed: z.boolean().optional(),
  health_degraded: z.boolean().optional(),
  offsite_backup_completed: z.boolean().optional(),
});

const alertConfigFieldsSchema = z.object({
  enabled: z.boolean().optional(),
  slack_enabled: z.boolean().optional(),
  teams_enabled: z.boolean().optional(),
  whatsapp_enabled: z.boolean().optional(),
  events: alertEventsSchema.optional(),
});

const saveAlertConfigSchema = z.object({
  action: z.literal('save_alert_config'),
  config: alertConfigFieldsSchema.optional(),
  secrets: z
    .object({
      slack_webhook_url: z.string().max(600).optional().nullable(),
      teams_webhook_url: z.string().max(600).optional().nullable(),
      whatsapp_phone_number_id: z.string().max(80).optional().nullable(),
      whatsapp_access_token: z.string().max(600).optional().nullable(),
      whatsapp_recipient_phone: z.string().max(40).optional().nullable(),
    })
    .optional(),
  // Also accept flat fields for ergonomic admin UI calls
  enabled: z.boolean().optional(),
  slack_enabled: z.boolean().optional(),
  teams_enabled: z.boolean().optional(),
  whatsapp_enabled: z.boolean().optional(),
  events: alertEventsSchema.optional(),
  slack_webhook_url: z.string().max(600).optional().nullable(),
  teams_webhook_url: z.string().max(600).optional().nullable(),
  whatsapp_phone_number_id: z.string().max(80).optional().nullable(),
  whatsapp_access_token: z.string().max(600).optional().nullable(),
  whatsapp_recipient_phone: z.string().max(40).optional().nullable(),
});

const testOpsAlertSchema = z.object({
  action: z.literal('test_ops_alert'),
  channel: z.enum(['all', 'slack', 'teams', 'whatsapp']).optional().default('all'),
});

const purgeOrphansSchema = z.object({
  action: z.literal('purge_orphans'),
  paths: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(512)
        .refine(
          (p) => !p.includes('..') && !p.startsWith('/') && !p.startsWith('\\'),
          'Invalid storage object path.'
        )
    )
    .min(1, 'Provide at least one orphaned object path.')
    .max(100, 'Purge at most 100 files per request.'),
});

const PROTECTED_STORAGE_PATHS = new Set<string>([
  'brand/tsl-logo.webp',
  'brand/tsl-og-default.webp',
  'brand/tsl-logo-dark.webp',
]);

type RangeKey = '7d' | '30d' | '90d';
type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

const VITAL_NAMES: readonly VitalName[] = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const;
const TRAFFIC_SOURCES = [
  'organic_search',
  'ai_search',
  'direct',
  'social',
  'referral',
  'campaign',
] as const;

const STATIC_SITEMAP_ROUTES_COUNT = 13;
const SUPABASE_DB_QUOTA_REF_BYTES = 500 * 1024 * 1024; // 500 MB free-tier reference
const SUPABASE_STORAGE_QUOTA_REF_BYTES = 1024 * 1024 * 1024; // 1 GB reference

function parseRange(raw: string): { range: RangeKey; days: number; sinceIso: string } {
  const clean = raw.toLowerCase().trim();
  const range: RangeKey = clean === '7d' ? '7d' : clean === '90d' ? '90d' : '30d';
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();
  return { range, days, sinceIso };
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}

function classifyVitalP75(
  name: VitalName,
  p75: number | null
): 'good' | 'needs-improvement' | 'poor' | 'no_data' {
  if (p75 === null) return 'no_data';
  switch (name) {
    case 'LCP':
      return p75 <= 2500 ? 'good' : p75 <= 4000 ? 'needs-improvement' : 'poor';
    case 'INP':
      return p75 <= 200 ? 'good' : p75 <= 500 ? 'needs-improvement' : 'poor';
    case 'CLS':
      return p75 <= 0.1 ? 'good' : p75 <= 0.25 ? 'needs-improvement' : 'poor';
    case 'FCP':
      return p75 <= 1800 ? 'good' : p75 <= 3000 ? 'needs-improvement' : 'poor';
    case 'TTFB':
      return p75 <= 800 ? 'good' : p75 <= 1800 ? 'needs-improvement' : 'poor';
  }
}

function isStorageWebp(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes('.webp') || lower.includes('/storage/v1/object/public/tsl-media/');
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, POST, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const auth = await verifyAnyPermissionRequest(req, [
    'settings.view',
    'settings.manage',
    'marketing.view',
    'marketing.manage',
  ]);
  if (!auth.ok) {
    sendJson(res, auth.status, { ok: false, error: auth.error });
    return;
  }

  const rangeRaw =
    getQueryParam(req, 'range') ||
    (req.body && typeof req.body === 'object' && 'range' in req.body
      ? String((req.body as { range?: unknown }).range ?? '')
      : '');
  const { range, days, sinceIso } = parseRange(rangeRaw);

  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const siteUrl = getSiteUrl();

  // Action: GET /api/monitoring?action=storage_orphans
  const queryAction = getQueryParam(req, 'action');
  const bodyAction =
    req.method === 'POST' && req.body && typeof req.body === 'object' && 'action' in req.body
      ? String((req.body as { action?: unknown }).action ?? '')
      : '';

  if (queryAction === 'get_alert_config' || bodyAction === 'get_alert_config') {
    const settingsAuth = await verifyAnyPermissionRequest(req, ['settings.view', 'settings.manage']);
    if (!settingsAuth.ok) {
      sendJson(res, settingsAuth.status, { ok: false, error: settingsAuth.error });
      return;
    }
    const [{ data: siteRow }, vault] = await Promise.all([
      supabase
        .from('site_settings')
        .select('alert_webhook_config')
        .eq('singleton_key', 'default')
        .maybeSingle(),
      readVaultSecrets('ops_alerts', supabase),
    ]);
    const config = parseAlertWebhookConfig(siteRow?.alert_webhook_config);
    const slackUrl = (vault.slack_webhook_url || process.env.SLACK_WEBHOOK_URL || '').trim();
    const teamsUrl = (vault.teams_webhook_url || process.env.TEAMS_WEBHOOK_URL || '').trim();
    const waPhoneId = (
      vault.whatsapp_phone_number_id ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      ''
    ).trim();
    const waToken = (vault.whatsapp_access_token || process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const waRecipient = (
      vault.whatsapp_recipient_phone ||
      process.env.WHATSAPP_RECIPIENT_PHONE ||
      ''
    ).trim();

    sendJson(res, 200, {
      ok: true,
      config,
      secrets_configured: {
        slack_webhook_url: Boolean(slackUrl),
        teams_webhook_url: Boolean(teamsUrl),
        whatsapp_phone_number_id: Boolean(waPhoneId),
        whatsapp_access_token: Boolean(waToken),
        whatsapp_recipient_phone: Boolean(waRecipient),
      },
      masked: {
        slack_webhook_url: maskSecretPreview(slackUrl),
        teams_webhook_url: maskSecretPreview(teamsUrl),
        whatsapp_phone_number_id: waPhoneId || null,
        whatsapp_access_token: waToken ? '••••••••' : null,
        whatsapp_recipient_phone: maskSecretPreview(waRecipient),
      },
    });
    return;
  }

  if (req.method === 'POST' && bodyAction === 'save_alert_config') {
    const manageAuth = await verifyAnyPermissionRequest(req, ['settings.manage']);
    if (!manageAuth.ok) {
      sendJson(res, manageAuth.status, { ok: false, error: manageAuth.error });
      return;
    }
    const parsed = parseBody(req, saveAlertConfigSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }
    const p = parsed.data;
    const { data: siteRow } = await supabase
      .from('site_settings')
      .select('alert_webhook_config')
      .eq('singleton_key', 'default')
      .maybeSingle();

    const current = parseAlertWebhookConfig(siteRow?.alert_webhook_config);
    const cfgIn = p.config ?? {};
    const eventsIn = cfgIn.events ?? p.events ?? {};

    const nextConfig: AlertWebhookConfig = {
      enabled: cfgIn.enabled ?? p.enabled ?? current.enabled,
      slack_enabled: cfgIn.slack_enabled ?? p.slack_enabled ?? current.slack_enabled,
      teams_enabled: cfgIn.teams_enabled ?? p.teams_enabled ?? current.teams_enabled,
      whatsapp_enabled: cfgIn.whatsapp_enabled ?? p.whatsapp_enabled ?? current.whatsapp_enabled,
      events: {
        payment_challenge_created:
          eventsIn.payment_challenge_created ?? current.events.payment_challenge_created,
        po_submitted: eventsIn.po_submitted ?? current.events.po_submitted,
        webhook_signature_failed:
          eventsIn.webhook_signature_failed ?? current.events.webhook_signature_failed,
        health_degraded: eventsIn.health_degraded ?? current.events.health_degraded,
        offsite_backup_completed:
          eventsIn.offsite_backup_completed ?? current.events.offsite_backup_completed,
      },
    };

    const { error: updErr } = await supabase
      .from('site_settings')
      .update({ alert_webhook_config: nextConfig as unknown as Json })
      .eq('singleton_key', 'default');

    if (updErr) {
      sendJson(res, 500, { ok: false, error: updErr.message });
      return;
    }

    const secretUpdates: Record<string, string | null | undefined> = {
      slack_webhook_url: p.secrets?.slack_webhook_url ?? p.slack_webhook_url,
      teams_webhook_url: p.secrets?.teams_webhook_url ?? p.teams_webhook_url,
      whatsapp_phone_number_id: p.secrets?.whatsapp_phone_number_id ?? p.whatsapp_phone_number_id,
      whatsapp_access_token: p.secrets?.whatsapp_access_token ?? p.whatsapp_access_token,
      whatsapp_recipient_phone: p.secrets?.whatsapp_recipient_phone ?? p.whatsapp_recipient_phone,
    };

    const hasSecretChange = Object.values(secretUpdates).some((v) => v !== undefined);
    const savedVault = hasSecretChange
      ? await writeVaultSecrets('ops_alerts', secretUpdates, supabase)
      : await readVaultSecrets('ops_alerts', supabase);

    await logAuditEvent({
      actorId: manageAuth.user.id,
      actorEmail: manageAuth.user.email,
      action: 'ops_alerts.config_updated',
      entityType: 'site_settings',
      entityId: 'default',
      summary: `Updated Real-Time Ops Alerting (enabled=${nextConfig.enabled}, slack=${nextConfig.slack_enabled}, teams=${nextConfig.teams_enabled}, whatsapp=${nextConfig.whatsapp_enabled})`,
      metadata: {
        enabled: nextConfig.enabled,
        slack_enabled: nextConfig.slack_enabled,
        teams_enabled: nextConfig.teams_enabled,
        whatsapp_enabled: nextConfig.whatsapp_enabled,
      },
    });

    const slackUrl = (savedVault.slack_webhook_url || process.env.SLACK_WEBHOOK_URL || '').trim();
    const teamsUrl = (savedVault.teams_webhook_url || process.env.TEAMS_WEBHOOK_URL || '').trim();
    const waPhoneId = (
      savedVault.whatsapp_phone_number_id ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      ''
    ).trim();
    const waToken = (
      savedVault.whatsapp_access_token ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      ''
    ).trim();
    const waRecipient = (
      savedVault.whatsapp_recipient_phone ||
      process.env.WHATSAPP_RECIPIENT_PHONE ||
      ''
    ).trim();

    sendJson(res, 200, {
      ok: true,
      config: nextConfig,
      secrets_configured: {
        slack_webhook_url: Boolean(slackUrl),
        teams_webhook_url: Boolean(teamsUrl),
        whatsapp_phone_number_id: Boolean(waPhoneId),
        whatsapp_access_token: Boolean(waToken),
        whatsapp_recipient_phone: Boolean(waRecipient),
      },
      masked: {
        slack_webhook_url: maskSecretPreview(slackUrl),
        teams_webhook_url: maskSecretPreview(teamsUrl),
        whatsapp_phone_number_id: waPhoneId || null,
        whatsapp_access_token: waToken ? '••••••••' : null,
        whatsapp_recipient_phone: maskSecretPreview(waRecipient),
      },
    });
    return;
  }

  if (req.method === 'POST' && bodyAction === 'test_ops_alert') {
    const manageAuth = await verifyAnyPermissionRequest(req, ['settings.manage']);
    if (!manageAuth.ok) {
      sendJson(res, manageAuth.status, { ok: false, error: manageAuth.error });
      return;
    }
    const parsed = parseBody(req, testOpsAlertSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, {
        ok: false,
        error: parsed.error,
        issues: parsed.issues,
      });
      return;
    }
    const result = await dispatchOpsAlert(supabase, 'health_degraded', {
      title: 'TSL Sustainability Ops Alert Test',
      summary: 'Live test dispatch triggered from System Configuration to confirm Slack, Microsoft Teams, and WhatsApp Business alert delivery.',
      severity: 'info',
      fields: {
        TriggeredBy: manageAuth.user.email,
        TargetChannel: parsed.data.channel,
        Timestamp: new Date().toISOString(),
      },
      url: `${siteUrl}/admin/system`,
      force: true,
      channelFilter: parsed.data.channel,
    });

    await logAuditEvent({
      actorId: manageAuth.user.id,
      actorEmail: manageAuth.user.email,
      action: 'ops_alerts.test_sent',
      entityType: 'site_settings',
      entityId: 'default',
      summary: `Triggered test ops alert (${parsed.data.channel}): dispatched=${result.dispatched}`,
      metadata: { channel: parsed.data.channel, channels: result.channels },
    });

    sendJson(res, 200, {
      ok: result.dispatched,
      dispatched: result.dispatched,
      channels: result.channels,
      skipped_reason: result.skippedReason ?? null,
      ...(result.dispatched
        ? {}
        : {
            error:
              result.skippedReason ||
              'No configured alert channel succeeded. Check webhook URLs or WhatsApp Business credentials.',
          }),
    });
    return;
  }

  if (queryAction === 'storage_orphans' || bodyAction === 'storage_orphans') {
    const settingsAuth = await verifyAnyPermissionRequest(req, ['settings.view', 'settings.manage']);
    if (!settingsAuth.ok) {
      sendJson(res, settingsAuth.status, { ok: false, error: settingsAuth.error });
      return;
    }
    const { data: orphanRows, error: orphanErr } = await supabase.rpc(
      'admin_find_orphaned_storage_objects'
    );
    if (orphanErr) {
      sendJson(res, 500, { ok: false, error: orphanErr.message });
      return;
    }
    const orphans = (orphanRows ?? []).map((row) => ({
      name: row.name,
      bucket_id: row.bucket_id,
      size_bytes: Number(row.size_bytes) || 0,
      mime_type: row.mime_type,
      created_at: row.created_at,
      public_url: row.public_url,
    }));
    const totalReclaimableBytes = orphans.reduce((acc, r) => acc + r.size_bytes, 0);
    sendJson(res, 200, {
      ok: true,
      bucket_id: 'tsl-media',
      count: orphans.length,
      total_reclaimable_bytes: totalReclaimableBytes,
      total_reclaimable_mb: Number((totalReclaimableBytes / (1024 * 1024)).toFixed(2)),
      orphans,
    });
    return;
  }

  // Action: POST /api/monitoring { action: 'purge_orphans', paths: string[] } (super_admin ONLY)
  if (req.method === 'POST' && bodyAction === 'purge_orphans') {
    const superAuth = await verifyAdminRequest(req, ['super_admin']);
    if (!superAuth.ok) {
      sendJson(res, superAuth.status, { ok: false, error: superAuth.error });
      return;
    }

    const parsed = parseBody(req, purgeOrphansSchema);
    if (!parsed.ok) {
      sendJson(res, parsed.status ?? 400, { ok: false, error: parsed.error, issues: parsed.issues });
      return;
    }

    // Re-verify live orphan set immediately prior to deletion so referenced assets can never be purged
    const { data: liveOrphans, error: verifyErr } = await supabase.rpc(
      'admin_find_orphaned_storage_objects'
    );
    if (verifyErr) {
      sendJson(res, 500, { ok: false, error: verifyErr.message });
      return;
    }

    const liveOrphanMap = new Map<string, number>();
    for (const row of liveOrphans ?? []) {
      liveOrphanMap.set(row.name, Number(row.size_bytes) || 0);
    }

    const uniqueRequested = Array.from(new Set(parsed.data.paths));
    const safeToDelete: string[] = [];
    const skipped: { path: string; reason: string }[] = [];

    for (const p of uniqueRequested) {
      if (PROTECTED_STORAGE_PATHS.has(p.toLowerCase())) {
        skipped.push({ path: p, reason: 'Protected core brand asset.' });
      } else if (!liveOrphanMap.has(p)) {
        skipped.push({ path: p, reason: 'Asset is currently referenced or does not exist.' });
      } else {
        safeToDelete.push(p);
      }
    }

    let reclaimedBytes = 0;
    if (safeToDelete.length > 0) {
      const { error: rmErr } = await supabase.storage.from('tsl-media').remove(safeToDelete);
      if (rmErr) {
        sendJson(res, 500, { ok: false, error: rmErr.message });
        return;
      }
      for (const p of safeToDelete) {
        reclaimedBytes += liveOrphanMap.get(p) ?? 0;
      }

      await logAuditEvent({
        actorId: superAuth.user.id,
        actorEmail: superAuth.user.email,
        action: 'storage.orphans_purged',
        entityType: 'storage.objects',
        entityId: 'tsl-media',
        summary: `Purged ${safeToDelete.length} orphaned storage object(s) from tsl-media (${(reclaimedBytes / (1024 * 1024)).toFixed(2)} MB reclaimed)`,
        metadata: {
          bucket_id: 'tsl-media',
          deleted_paths: safeToDelete,
          skipped_count: skipped.length,
          reclaimed_bytes: reclaimedBytes,
        },
      });
    }

    sendJson(res, 200, {
      ok: true,
      deleted_count: safeToDelete.length,
      deleted_paths: safeToDelete,
      skipped_paths: skipped,
      reclaimed_bytes: reclaimedBytes,
      reclaimed_mb: Number((reclaimedBytes / (1024 * 1024)).toFixed(2)),
    });
    return;
  }

  try {
    const [
      dbRpcRes,
      siteSettingsRes,
      cmsRes,
      servicesRes,
      academyRes,
      eventsRes,
      newsRes,
      galleryRes,
      careersRes,
      partnersRes,
      vitalsRes,
      analyticsRes,
      regsRes,
      attendeesRes,
      inquiriesRes,
    ] = await Promise.all([
      untyped.rpc('admin_get_db_storage_metrics'),
      supabase
        .from('site_settings')
        .select('org_name, logo_url, seo_defaults')
        .eq('singleton_key', 'default')
        .maybeSingle(),
      supabase.from('cms_sections').select('id, page_slug, section_key, title, subtitle, is_published'),
      supabase
        .from('services')
        .select('id, slug, title, summary, cover_image_url, is_published')
        .eq('is_published', true),
      supabase
        .from('academy_programs')
        .select('id, slug, title, summary, cover_image_url, is_published')
        .eq('is_published', true),
      supabase
        .from('events')
        .select('id, slug, title, summary, cover_image_url, status')
        .neq('status', 'draft'),
      supabase
        .from('news_articles')
        .select('id, slug, title, excerpt, cover_image_url, is_published')
        .eq('is_published', true),
      supabase
        .from('gallery_albums')
        .select('id, slug, title, description, cover_image_url, is_published')
        .eq('is_published', true),
      supabase
        .from('career_openings')
        .select('id, slug, title, summary, is_published')
        .eq('is_published', true),
      untyped.from('partners_sponsors').select('id, name, logo_url, is_published').eq('is_published', true),
      untyped
        .from('web_vitals_metrics')
        .select('path, metric_name, metric_value, rating, device_type, created_at')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(5000),
      untyped
        .from('analytics_events')
        .select('session_id, event_type, path, cta_id, cta_label, traffic_source, referrer_host, device_type, created_at')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(10000),
      supabase
        .from('event_registrations')
        .select('id, payment_status, status, total_amount, created_at')
        .gte('created_at', sinceIso)
        .limit(5000),
      supabase
        .from('registration_attendees')
        .select('id, checked_in, created_at')
        .gte('created_at', sinceIso)
        .limit(10000),
      supabase
        .from('inquiries')
        .select('id, created_at')
        .gte('created_at', sinceIso)
        .limit(5000),
    ]);

    // ------------------------------------------------------------------
    // 1. Supabase DB & Storage Observability
    // ------------------------------------------------------------------
    const rawDb = (dbRpcRes.data && typeof dbRpcRes.data === 'object' ? dbRpcRes.data : {}) as Record<
      string,
      unknown
    >;
    const dbSizeBytes = Number(rawDb.database_size_bytes) || 0;
    const rawStorage = (rawDb.storage && typeof rawDb.storage === 'object'
      ? rawDb.storage
      : {}) as Record<string, unknown>;
    const storageBytes = Number(rawStorage.total_bytes) || 0;
    const totalPubTables = Number(rawDb.total_public_tables) || 0;
    const rlsEnabledTables = Number(rawDb.rls_enabled_tables) || 0;

    const dbStorage = {
      available: !dbRpcRes.error,
      error: dbRpcRes.error?.message ?? null,
      database_size_bytes: dbSizeBytes,
      database_size_pretty: String(rawDb.database_size_pretty ?? '0 bytes'),
      db_quota_reference_bytes: SUPABASE_DB_QUOTA_REF_BYTES,
      db_quota_percent: pct(dbSizeBytes, SUPABASE_DB_QUOTA_REF_BYTES),
      active_connections: Number(rawDb.active_connections) || 0,
      max_connections: Number(rawDb.max_connections) || 0,
      postgres_version: String(rawDb.postgres_version ?? ''),
      total_public_tables: totalPubTables,
      rls_enabled_tables: rlsEnabledTables,
      rls_coverage_pct: pct(rlsEnabledTables, totalPubTables),
      tables: Array.isArray(rawDb.tables) ? rawDb.tables : [],
      storage: {
        bucket_id: String(rawStorage.bucket_id ?? 'tsl-media'),
        object_count: Number(rawStorage.object_count) || 0,
        total_bytes: storageBytes,
        quota_reference_bytes: SUPABASE_STORAGE_QUOTA_REF_BYTES,
        quota_percent: pct(storageBytes, SUPABASE_STORAGE_QUOTA_REF_BYTES),
        mime_breakdown: Array.isArray(rawStorage.mime_breakdown) ? rawStorage.mime_breakdown : [],
        largest_files: Array.isArray(rawStorage.largest_files) ? rawStorage.largest_files : [],
      },
    };

    // ------------------------------------------------------------------
    // 2. SEO & AI Discovery Health Audit
    // ------------------------------------------------------------------
    const services = servicesRes.data ?? [];
    const academy = academyRes.data ?? [];
    const events = eventsRes.data ?? [];
    const news = newsRes.data ?? [];
    const gallery = galleryRes.data ?? [];
    const careers = careersRes.data ?? [];
    const cmsSections = cmsRes.data ?? [];
    const partners = (partnersRes.data ?? []) as { id: string; name: string; logo_url: string | null }[];

    const seoGaps: {
      severity: 'warning' | 'info';
      entity_type: string;
      title: string;
      issue: string;
      admin_route: string;
    }[] = [];

    const imageEntities: { type: string; title: string; summary: string | null; img: string | null; route: string }[] = [
      ...services.map((s) => ({ type: 'service', title: s.title, summary: s.summary, img: s.cover_image_url, route: '/admin/services' })),
      ...academy.map((a) => ({ type: 'academy_program', title: a.title, summary: a.summary, img: a.cover_image_url, route: '/admin/academy' })),
      ...events.map((e) => ({ type: 'event', title: e.title, summary: e.summary, img: e.cover_image_url, route: '/admin/events' })),
      ...news.map((n) => ({ type: 'news_article', title: n.title, summary: n.excerpt, img: n.cover_image_url, route: '/admin/content' })),
      ...gallery.map((g) => ({ type: 'gallery_album', title: g.title, summary: g.description, img: g.cover_image_url, route: '/admin/content' })),
    ];

    let withMetaTitle = 0;
    let withMetaDesc = 0;
    let withWebpOg = 0;

    for (const item of imageEntities) {
      if (item.title && item.title.trim().length >= 5) withMetaTitle += 1;
      if (item.summary && item.summary.trim().length >= 25) {
        withMetaDesc += 1;
      } else {
        seoGaps.push({
          severity: 'warning',
          entity_type: item.type,
          title: item.title,
          issue: 'Missing or very short meta summary/excerpt (< 25 chars).',
          admin_route: item.route,
        });
      }
      if (isStorageWebp(item.img)) {
        withWebpOg += 1;
      } else {
        seoGaps.push({
          severity: 'warning',
          entity_type: item.type,
          title: item.title,
          issue: item.img ? 'Cover/OG image is not an optimized Supabase Storage WebP asset.' : 'Missing cover/OpenGraph image.',
          admin_route: item.route,
        });
      }
    }

    for (const c of careers) {
      if (c.title && c.title.trim().length >= 5) withMetaTitle += 1;
      if (c.summary && c.summary.trim().length >= 25) {
        withMetaDesc += 1;
      } else {
        seoGaps.push({
          severity: 'info',
          entity_type: 'career_opening',
          title: c.title,
          issue: 'Career opening summary is short or missing for search snippets.',
          admin_route: '/admin/careers',
        });
      }
    }

    const totalTextEntities = imageEntities.length + careers.length;
    const seoDefaults = (siteSettingsRes.data?.seo_defaults &&
    typeof siteSettingsRes.data.seo_defaults === 'object' &&
    !Array.isArray(siteSettingsRes.data.seo_defaults)
      ? siteSettingsRes.data.seo_defaults
      : {}) as Record<string, unknown>;

    const defaultOgImage = String(seoDefaults.og_image ?? '');
    const defaultMetaTitle = String(seoDefaults.default_title ?? siteSettingsRes.data?.org_name ?? '');
    const defaultMetaDesc = String(seoDefaults.default_description ?? '');
    const aiBotsBlocked = Boolean(seoDefaults.block_ai_crawlers);

    const sitemapUrlCount =
      STATIC_SITEMAP_ROUTES_COUNT +
      services.length +
      academy.length +
      events.length +
      news.length +
      gallery.length +
      careers.length;

    const seo = {
      meta_title_coverage_pct: pct(withMetaTitle, totalTextEntities),
      meta_description_coverage_pct: pct(withMetaDesc, totalTextEntities),
      webp_og_coverage_pct: pct(withWebpOg, imageEntities.length),
      default_og_image_ok: isStorageWebp(defaultOgImage),
      default_meta_configured: Boolean(defaultMetaTitle.trim() && defaultMetaDesc.trim()),
      sitemap_url_count: sitemapUrlCount,
      published_counts: {
        cms_sections: cmsSections.filter((c) => c.is_published).length,
        services: services.length,
        academy_programs: academy.length,
        events: events.length,
        news_articles: news.length,
        gallery_albums: gallery.length,
        career_openings: careers.length,
        partners_sponsors: partners.length,
      },
      ai_discovery: {
        robots_url: `${siteUrl}/robots.txt`,
        robots_ai_bots_policy: aiBotsBlocked ? 'blocked' : 'allowed',
        sitemap_url: `${siteUrl}/sitemap.xml`,
        llms_summary_url: `${siteUrl}/llms.txt`,
        llms_full_url: `${siteUrl}/llms-full.txt`,
        mcp_endpoint: `${siteUrl}/api/mcp`,
        mcp_manifest_url: `${siteUrl}/.well-known/mcp.json`,
        mcp_tool_count: 9,
        ucp_manifest_url: `${siteUrl}/.well-known/ucp.json`,
      },
      gaps: seoGaps.slice(0, 25),
      total_gaps: seoGaps.length,
    };

    // ------------------------------------------------------------------
    // 3. Performance & Core Web Vitals Aggregation
    // ------------------------------------------------------------------
    const vitalRows = (vitalsRes.data ?? []) as {
      path: string;
      metric_name: VitalName;
      metric_value: number | string;
      rating: 'good' | 'needs-improvement' | 'poor';
      device_type: string;
    }[];

    const byMetric = new Map<VitalName, { values: number[]; good: number; ni: number; poor: number }>();
    for (const m of VITAL_NAMES) {
      byMetric.set(m, { values: [], good: 0, ni: 0, poor: 0 });
    }

    const deviceCounts: Record<string, number> = { desktop: 0, tablet: 0, mobile: 0 };
    const routeVitalMap = new Map<
      string,
      { samples: number; metrics: Record<VitalName, number[]> }
    >();

    for (const row of vitalRows) {
      const m = byMetric.get(row.metric_name);
      const val = Number(row.metric_value);
      if (!m || !Number.isFinite(val)) continue;
      m.values.push(val);
      if (row.rating === 'good') m.good += 1;
      else if (row.rating === 'needs-improvement') m.ni += 1;
      else m.poor += 1;

      const dev = row.device_type || 'desktop';
      deviceCounts[dev] = (deviceCounts[dev] || 0) + 1;

      let rEntry = routeVitalMap.get(row.path);
      if (!rEntry) {
        rEntry = {
          samples: 0,
          metrics: { LCP: [], INP: [], CLS: [], FCP: [], TTFB: [] },
        };
        routeVitalMap.set(row.path, rEntry);
      }
      rEntry.samples += 1;
      rEntry.metrics[row.metric_name].push(val);
    }

    const metricsSummary = Object.fromEntries(
      VITAL_NAMES.map((name) => {
        const bucket = byMetric.get(name)!;
        const sorted = [...bucket.values].sort((a, b) => a - b);
        const total = sorted.length;
        const p50 = percentile(sorted, 50);
        const p75 = percentile(sorted, 75);
        return [
          name,
          {
            metric_name: name,
            sample_count: total,
            p50,
            p75,
            status: classifyVitalP75(name, p75),
            good_pct: pct(bucket.good, total),
            needs_improvement_pct: pct(bucket.ni, total),
            poor_pct: pct(bucket.poor, total),
          },
        ];
      })
    );

    const perRoute = [...routeVitalMap.entries()]
      .sort((a, b) => b[1].samples - a[1].samples)
      .slice(0, 15)
      .map(([routePath, data]) => ({
        path: routePath,
        samples: data.samples,
        lcp_p75: percentile([...data.metrics.LCP].sort((a, b) => a - b), 75),
        inp_p75: percentile([...data.metrics.INP].sort((a, b) => a - b), 75),
        cls_p75: percentile([...data.metrics.CLS].sort((a, b) => a - b), 75),
        fcp_p75: percentile([...data.metrics.FCP].sort((a, b) => a - b), 75),
        ttfb_p75: percentile([...data.metrics.TTFB].sort((a, b) => a - b), 75),
      }));

    const performance = {
      total_samples: vitalRows.length,
      metrics: metricsSummary,
      device_split: deviceCounts,
      per_route: perRoute,
    };

    // ------------------------------------------------------------------
    // 4. SEO Discovery Funnel + CTA & Registration Funnel
    // ------------------------------------------------------------------
    const eventRows = (analyticsRes.data ?? []) as {
      session_id: string;
      event_type: string;
      path: string;
      cta_id: string | null;
      cta_label: string | null;
      traffic_source: string;
      referrer_host: string | null;
      device_type: string;
    }[];

    const regs = regsRes.data ?? [];
    const attendees = attendeesRes.data ?? [];
    const inquiries = inquiriesRes.data ?? [];

    const sourceCounts: Record<string, number> = Object.fromEntries(
      TRAFFIC_SOURCES.map((s) => [s, 0])
    );
    const organicAiSessions = new Set<string>();
    const organicAiCtaSessions = new Set<string>();
    const organicAiFormSessions = new Set<string>();
    const organicAiRegSessions = new Set<string>();

    const landingMap = new Map<
      string,
      { path: string; page_views: number; organic_ai_views: number; cta_clicks: number }
    >();
    const ctaMap = new Map<
      string,
      { cta_id: string; cta_label: string; clicks: number; paths: Set<string> }
    >();

    let pageViews = 0;
    let ctaClicks = 0;
    let formOpens = 0;
    let formSubmits = 0;
    let regStarted = 0;
    let regCompletedEvents = 0;

    for (const ev of eventRows) {
      const src = ev.traffic_source || 'direct';
      const isOrganicOrAi = src === 'organic_search' || src === 'ai_search';

      if (ev.event_type === 'page_view') {
        pageViews += 1;
        sourceCounts[src] = (sourceCounts[src] || 0) + 1;
        if (isOrganicOrAi) organicAiSessions.add(ev.session_id);

        const lp = landingMap.get(ev.path) ?? {
          path: ev.path,
          page_views: 0,
          organic_ai_views: 0,
          cta_clicks: 0,
        };
        lp.page_views += 1;
        if (isOrganicOrAi) lp.organic_ai_views += 1;
        landingMap.set(ev.path, lp);
      } else if (ev.event_type === 'cta_click') {
        ctaClicks += 1;
        if (isOrganicOrAi) organicAiCtaSessions.add(ev.session_id);
        const lp = landingMap.get(ev.path);
        if (lp) lp.cta_clicks += 1;

        const key = `${ev.cta_id || 'unnamed'}::${ev.cta_label || ev.cta_id || 'CTA'}`;
        const c = ctaMap.get(key) ?? {
          cta_id: ev.cta_id || 'unnamed',
          cta_label: ev.cta_label || ev.cta_id || 'CTA Button',
          clicks: 0,
          paths: new Set<string>(),
        };
        c.clicks += 1;
        c.paths.add(ev.path);
        ctaMap.set(key, c);
      } else if (ev.event_type === 'form_open') {
        formOpens += 1;
      } else if (ev.event_type === 'form_submit') {
        formSubmits += 1;
        if (isOrganicOrAi) organicAiFormSessions.add(ev.session_id);
      } else if (ev.event_type === 'registration_started') {
        regStarted += 1;
      } else if (ev.event_type === 'registration_completed') {
        regCompletedEvents += 1;
        if (isOrganicOrAi) organicAiRegSessions.add(ev.session_id);
      }
    }

    const totalSourceViews = Object.values(sourceCounts).reduce((a, b) => a + b, 0);
    const trafficSources = TRAFFIC_SOURCES.map((source) => ({
      source,
      views: sourceCounts[source] || 0,
      share_pct: pct(sourceCounts[source] || 0, totalSourceViews),
    }));

    const dbRegistrations = regs.length;
    const dbPaidRegistrations = regs.filter(
      (r) => r.payment_status === 'paid' || r.payment_status === 'waived'
    ).length;
    const dbCheckedIn = attendees.filter((a) => a.checked_in).length;
    const effectiveFormSubmits = Math.max(formSubmits, inquiries.length);
    const effectiveRegistrations = Math.max(regCompletedEvents, dbRegistrations);

    const seoBase = Math.max(organicAiSessions.size, sourceCounts.organic_search + sourceCounts.ai_search);
    const seoStages = [
      {
        key: 'organic_ai_sessions',
        label: 'Organic & AI Search Landings',
        count: seoBase,
        conversion_from_top_pct: seoBase > 0 ? 100 : 0,
      },
      {
        key: 'organic_ai_cta',
        label: 'Engaged CTA Clicks',
        count: organicAiCtaSessions.size,
        conversion_from_top_pct: pct(organicAiCtaSessions.size, seoBase),
      },
      {
        key: 'organic_ai_form',
        label: 'Inquiry / Form Submissions',
        count: organicAiFormSessions.size,
        conversion_from_top_pct: pct(organicAiFormSessions.size, seoBase),
      },
      {
        key: 'organic_ai_reg',
        label: 'Event Registrations',
        count: organicAiRegSessions.size,
        conversion_from_top_pct: pct(organicAiRegSessions.size, seoBase),
      },
    ];

    const ctaTopBase = Math.max(pageViews, ctaClicks, effectiveRegistrations, 1);
    const ctaStages = [
      { key: 'page_view', label: 'Page Views', count: pageViews, conversion_pct: pageViews > 0 ? 100 : 0 },
      { key: 'cta_click', label: 'CTA Clicks', count: ctaClicks, conversion_pct: pct(ctaClicks, ctaTopBase) },
      { key: 'form_open', label: 'Form / Modal Opens', count: Math.max(formOpens, regStarted), conversion_pct: pct(Math.max(formOpens, regStarted), ctaTopBase) },
      { key: 'form_submit', label: 'Form Submissions', count: effectiveFormSubmits, conversion_pct: pct(effectiveFormSubmits, ctaTopBase) },
      { key: 'registered', label: 'Event Registrations', count: effectiveRegistrations, conversion_pct: pct(effectiveRegistrations, ctaTopBase) },
      { key: 'paid', label: 'Paid / Confirmed', count: dbPaidRegistrations, conversion_pct: pct(dbPaidRegistrations, Math.max(effectiveRegistrations, 1)) },
      { key: 'checked_in', label: 'Delegates Checked In', count: dbCheckedIn, conversion_pct: pct(dbCheckedIn, Math.max(attendees.length, 1)) },
    ];

    const topLandingPages = [...landingMap.values()]
      .sort((a, b) => b.page_views - a.page_views)
      .slice(0, 10)
      .map((lp) => ({
        ...lp,
        ctr_pct: pct(lp.cta_clicks, lp.page_views),
      }));

    const topCtas = [...ctaMap.values()]
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 12)
      .map((c) => ({
        cta_id: c.cta_id,
        cta_label: c.cta_label,
        clicks: c.clicks,
        share_pct: pct(c.clicks, ctaClicks),
        sample_path: [...c.paths][0] ?? '/',
      }));

    sendJson(res, 200, {
      ok: true,
      range,
      days,
      since: sinceIso,
      generated_at: new Date().toISOString(),
      db_storage: dbStorage,
      seo,
      performance,
      funnels: {
        total_events: eventRows.length,
        seo_discovery_funnel: {
          traffic_sources: trafficSources,
          stages: seoStages,
          top_landing_pages: topLandingPages,
        },
        cta_registration_funnel: {
          stages: ctaStages,
          top_ctas: topCtas,
          db_totals: {
            registrations: dbRegistrations,
            paid_or_waived: dbPaidRegistrations,
            attendees_total: attendees.length,
            attendees_checked_in: dbCheckedIn,
            inquiries: inquiries.length,
          },
        },
      },
    });
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Monitoring aggregation error.',
    });
  }
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import { applyCors, getAdminSupabase, sendJson } from './_lib/supabase';

/**
 * Lightweight unauthenticated operational health probe (`GET /api/health`).
 * Performs fast single-row reads on `site_settings` and `email_anti_abuse_settings`,
 * measures PostgreSQL round-trip latency, and never exposes secrets or stack traces.
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (applyCors(req, res, { methods: 'GET, HEAD, OPTIONS' })) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or HEAD.' }, 'no-store');
    return;
  }

  const startedAt = Date.now();
  const timestamp = new Date().toISOString();

  try {
    const supabase = getAdminSupabase();
    const [siteRes, antiAbuseRes] = await Promise.all([
      supabase
        .from('site_settings')
        .select('maintenance_mode')
        .eq('singleton_key', 'default')
        .maybeSingle(),
      supabase
        .from('email_anti_abuse_settings')
        .select('outbound_email_enabled')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const dbLatencyMs = Math.max(0, Date.now() - startedAt);

    if (siteRes.error && antiAbuseRes.error) {
      void dispatchOpsAlert(null, 'health_degraded', {
        title: 'Health Check Degraded (503)',
        summary: 'GET /api/health could not read site_settings or email_anti_abuse_settings.',
        severity: 'critical',
        fields: { LatencyMs: dbLatencyMs, Timestamp: timestamp },
      });
      sendJson(
        res,
        503,
        {
          ok: false,
          status: 'degraded',
          db_latency_ms: dbLatencyMs,
          maintenance_mode: null,
          outbound_email_enabled: null,
          timestamp,
        },
        'no-store'
      );
      return;
    }

    const maintenanceMode = Boolean(siteRes.data?.maintenance_mode);
    const outboundEmailEnabled = Boolean(antiAbuseRes.data?.outbound_email_enabled);
    const hasPartialError = Boolean(siteRes.error || antiAbuseRes.error);
    const status: 'ok' | 'degraded' =
      hasPartialError || maintenanceMode ? 'degraded' : 'ok';

    if (hasPartialError) {
      void dispatchOpsAlert(supabase, 'health_degraded', {
        title: 'Health Check Partial DB Failure',
        summary: 'GET /api/health reported a partial PostgreSQL read failure.',
        severity: 'warning',
        fields: { LatencyMs: dbLatencyMs, Timestamp: timestamp },
      });
    }

    sendJson(
      res,
      200,
      {
        ok: true,
        status,
        db_latency_ms: dbLatencyMs,
        maintenance_mode: maintenanceMode,
        outbound_email_enabled: outboundEmailEnabled,
        timestamp,
      },
      'no-store'
    );
  } catch {
    const dbLatencyMs = Math.max(0, Date.now() - startedAt);
    void dispatchOpsAlert(null, 'health_degraded', {
      title: 'Health Check Unreachable (503)',
      summary: 'GET /api/health encountered an unexpected PostgreSQL connectivity error.',
      severity: 'critical',
      fields: { LatencyMs: dbLatencyMs, Timestamp: timestamp },
    });
    sendJson(
      res,
      503,
      {
        ok: false,
        status: 'degraded',
        db_latency_ms: dbLatencyMs,
        maintenance_mode: null,
        outbound_email_enabled: null,
        timestamp,
      },
      'no-store'
    );
  }
}

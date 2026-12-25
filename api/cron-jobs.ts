import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Json } from '../src/lib/database.types';
import { dispatchOpsAlert } from './_lib/opsAlerts';
import { createUnsubscribeToken } from './_lib/unsubscribeToken';
import {
  applyCors,
  escapeHtml,
  formatMoney,
  getAdminSupabase,
  getSiteUrl,
  logAuditEvent,
  sendJson,
  verifyAdminRequest,
} from './_lib/supabase';
import { parseOffsiteBackupConfig, runOffsiteBackupPush } from './backup-restore';
import { syncLiveFxRate } from './finance';
import {
  executeMarketingCampaignBatch,
  loadActiveDefaultTemplate,
  renderNotificationTemplate,
  sendGuardedSystemEmail,
  sendSystemSms,
} from './notifications';
import { dispatchNewsletterIssueChunk } from './newsletters';

function verifyCronSecret(req: VercelRequest): boolean {
  const configured = (process.env.CRON_SECRET || '').trim();
  if (!configured) return false;

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) return false;
  const provided = authHeader.slice(7).trim();
  if (!provided) return false;

  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function claimJobKey(
  jobKey: string,
  jobType: string,
  entityId: string | null,
  details: Record<string, unknown> = {}
): Promise<boolean> {
  const supabase = getAdminSupabase();
  const { error } = await supabase.from('scheduled_notification_runs').insert({
    job_key: jobKey,
    job_type: jobType,
    entity_id: entityId,
    status: 'processing',
    details: details as Json,
  });
  if (error) {
    // Unique constraint violation (23505) means this job already executed
    return false;
  }
  return true;
}

async function finalizeJobKey(
  jobKey: string,
  status: string,
  details: Record<string, unknown>
): Promise<void> {
  const supabase = getAdminSupabase();
  await supabase
    .from('scheduled_notification_runs')
    .update({ status, details: details as Json, executed_at: new Date().toISOString() })
    .eq('job_key', jobKey);
}

async function runEventReminders(budgetDeadlineMs: number): Promise<{
  checked_events: number;
  sent_email: number;
  sent_sms: number;
  skipped: number;
  blocked: number;
}> {
  const supabase = getAdminSupabase();
  const siteUrl = getSiteUrl();
  const nowMs = Date.now();
  const horizonIso = new Date(nowMs + 7.5 * 86_400_000).toISOString();
  const nowIso = new Date(nowMs).toISOString();

  const { data: upcomingEvents } = await supabase
    .from('events')
    .select('id, slug, title, start_date, end_date, location_name, delivery_mode, status')
    .in('status', ['registration_open', 'published', 'sold_out'])
    .gte('start_date', nowIso)
    .lte('start_date', horizonIso)
    .order('start_date', { ascending: true })
    .limit(25);

  const events = upcomingEvents ?? [];
  const [emailTpl, smsTpl] = await Promise.all([
    loadActiveDefaultTemplate('event_reminder', 'email'),
    loadActiveDefaultTemplate(['event_broadcast', 'event_broadcast_sms'], 'sms'),
  ]);

  let sentEmail = 0;
  let sentSms = 0;
  let skipped = 0;
  let blocked = 0;

  for (const ev of events) {
    if (Date.now() >= budgetDeadlineMs) break;
    const hoursUntil = (Date.parse(ev.start_date) - nowMs) / 3_600_000;
    let windowTag: '24h' | '7d' | null = null;
    if (hoursUntil > 0 && hoursUntil <= 30) {
      windowTag = '24h';
    } else if (hoursUntil >= 132 && hoursUntil <= 180) {
      // 5.5 to 7.5 days prior
      windowTag = '7d';
    }
    if (!windowTag) continue;

    const { data: regs } = await supabase
      .from('event_registrations')
      .select(
        'id, registration_code, primary_contact_name, primary_contact_email, primary_contact_phone, sms_opt_in, marketing_opt_in, payment_status, status'
      )
      .eq('event_id', ev.id)
      .eq('status', 'confirmed')
      .in('payment_status', ['paid', 'waived'])
      .limit(200);

    if (!regs || regs.length === 0) continue;

    // Load opt-out status from contacts in one query
    const regEmails = Array.from(
      new Set(regs.map((r) => r.primary_contact_email.trim().toLowerCase()).filter(Boolean))
    );
    const { data: contactRows } =
      regEmails.length > 0
        ? await supabase
            .from('contacts')
            .select('email, email_opt_in, sms_opt_in')
            .in('email', regEmails)
        : { data: [] };

    const optMap = new Map<string, { email_opt_in: boolean; sms_opt_in: boolean }>();
    for (const c of contactRows ?? []) {
      if (c.email) {
        optMap.set(c.email.trim().toLowerCase(), {
          email_opt_in: c.email_opt_in,
          sms_opt_in: c.sms_opt_in,
        });
      }
    }

    const regIds = regs.map((r) => r.id);
    const { data: attendeeRows } = await supabase
      .from('registration_attendees')
      .select('registration_id, checkin_pin')
      .in('registration_id', regIds);

    const pinByReg = new Map<string, string>();
    for (const a of attendeeRows ?? []) {
      if (!pinByReg.has(a.registration_id) && a.checkin_pin) {
        pinByReg.set(a.registration_id, a.checkin_pin);
      }
    }

    const eventDateText = new Date(ev.start_date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Africa/Accra',
    });
    const eventLocation =
      ev.location_name || (ev.delivery_mode === 'virtual' ? 'Online' : 'Accra, Ghana');

    for (const reg of regs) {
      if (Date.now() >= budgetDeadlineMs) break;

      const jobKey = `event_reminder_${windowTag}:${ev.id}:${reg.id}`;
      const claimed = await claimJobKey(jobKey, `event_reminder_${windowTag}`, reg.id, {
        event_id: ev.id,
        registration_code: reg.registration_code,
      });
      if (!claimed) {
        skipped += 1;
        continue;
      }

      const lowerEmail = reg.primary_contact_email.trim().toLowerCase();
      const prefs = optMap.get(lowerEmail);
      const emailAllowedByUser = prefs ? prefs.email_opt_in : true;
      const smsAllowedByUser = reg.sms_opt_in && (prefs ? prefs.sms_opt_in : true);

      const unsubToken = createUnsubscribeToken({
        email: reg.primary_contact_email,
        phone: reg.primary_contact_phone,
      });
      const unsubscribeUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
      const vars: Record<string, string> = {
        participant_name: reg.primary_contact_name,
        full_name: reg.primary_contact_name,
        event_title: ev.title,
        event_date: eventDateText,
        event_location: eventLocation,
        registration_code: reg.registration_code,
        checkin_pin: pinByReg.get(reg.id) || '',
        unsubscribe_url: unsubscribeUrl,
      };

      let didEmail = false;
      let didSms = false;
      let wasBlocked = false;

      if (emailAllowedByUser && reg.primary_contact_email) {
        const rendered = emailTpl
          ? renderNotificationTemplate(emailTpl, vars)
          : {
              subject: `Reminder (${windowTag === '24h' ? 'Tomorrow' : '7 Days'}): ${ev.title}`,
              body_text: `Dear ${reg.primary_contact_name},\n\nThis is a reminder that ${ev.title} takes place on ${eventDateText} at ${eventLocation}.\nRegistration Code: ${reg.registration_code}\nCheck-In PIN: ${vars.checkin_pin || 'On Pass'}\nManage pass: ${siteUrl}/my-pass\n\nUnsubscribe: ${unsubscribeUrl}`,
              body_html: `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6"><p>Dear <strong>${escapeHtml(reg.primary_contact_name)}</strong>,</p><p>Reminder: <strong>${escapeHtml(ev.title)}</strong> takes place on <strong>${escapeHtml(eventDateText)}</strong> at ${escapeHtml(eventLocation)}.</p><p>Registration Code: <code>${escapeHtml(reg.registration_code)}</code> · Check-In PIN: <strong><code>${escapeHtml(vars.checkin_pin || 'See Pass')}</code></strong></p><p><a href="${escapeHtml(siteUrl)}/my-pass" style="color:#0C6460;font-weight:600">Open My Pass Portal</a></p></div>`,
            };

        const emailRes = await sendGuardedSystemEmail({
          to: reg.primary_contact_email,
          toName: reg.primary_contact_name,
          subject: rendered.subject || `Reminder: ${ev.title}`,
          html: rendered.body_html,
          text: rendered.body_text,
          context: jobKey,
          isAdminAction: true,
          isVerifiedPaidTransaction: reg.payment_status === 'paid',
          listUnsubscribeUrl: `${siteUrl}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
        });

        if (emailRes.ok) {
          didEmail = true;
          sentEmail += 1;
        } else if (emailRes.blocked) {
          wasBlocked = true;
          blocked += 1;
        }
      }

      if (smsAllowedByUser && reg.primary_contact_phone) {
        const smsText = smsTpl
          ? renderNotificationTemplate(smsTpl, vars).body_text.trim()
          : `TSL Reminder: ${ev.title} on ${eventDateText} (${eventLocation}). Code: ${reg.registration_code}${vars.checkin_pin ? ` | PIN: ${vars.checkin_pin}` : ''}.`;
        const smsRes = await sendSystemSms({
          to: reg.primary_contact_phone,
          message: smsText,
        });
        if (smsRes.ok) {
          didSms = true;
          sentSms += 1;
        }
      }

      await finalizeJobKey(
        jobKey,
        didEmail || didSms ? 'sent' : wasBlocked ? 'blocked' : 'skipped',
        {
          event_id: ev.id,
          window: windowTag,
          email_sent: didEmail,
          sms_sent: didSms,
          blocked: wasBlocked,
        }
      );
    }
  }

  return {
    checked_events: events.length,
    sent_email: sentEmail,
    sent_sms: sentSms,
    skipped,
    blocked,
  };
}

async function runOverdueInvoiceChecks(budgetDeadlineMs: number): Promise<{
  transitioned_to_overdue: number;
  reminders_sent: number;
  reminders_blocked: number;
  reminders_skipped: number;
}> {
  const supabase = getAdminSupabase();
  const untyped = supabase as unknown as SupabaseClient;
  const siteUrl = getSiteUrl();
  const todayYmd = new Date().toISOString().slice(0, 10);

  const { data: pastDue } = await untyped
    .from('invoices')
    .select(
      'id, invoice_number, bill_to_name, bill_to_email, currency, total_amount, amount_paid, due_date, status'
    )
    .in('status', ['issued', 'partially_paid'])
    .not('due_date', 'is', null)
    .lt('due_date', todayYmd)
    .limit(100);

  const rows = (pastDue ?? []) as {
    id: string;
    invoice_number: string;
    bill_to_name: string;
    bill_to_email: string | null;
    currency: string;
    total_amount: number | string;
    amount_paid: number | string;
    due_date: string;
    status: string;
  }[];

  let transitioned = 0;
  let sent = 0;
  let blocked = 0;
  let skipped = 0;

  for (const inv of rows) {
    if (Date.now() >= budgetDeadlineMs) break;

    const { error: updErr } = await untyped
      .from('invoices')
      .update({ status: 'overdue' })
      .eq('id', inv.id)
      .in('status', ['issued', 'partially_paid']);

    if (!updErr) transitioned += 1;

    if (!inv.bill_to_email) {
      skipped += 1;
      continue;
    }

    const jobKey = `invoice_overdue_reminder:${inv.id}`;
    const claimed = await claimJobKey(jobKey, 'invoice_overdue_reminder', inv.id, {
      invoice_number: inv.invoice_number,
      due_date: inv.due_date,
    });
    if (!claimed) {
      skipped += 1;
      continue;
    }

    const balance = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
    const balanceText = formatMoney(balance, inv.currency);
    const subject = `Friendly Payment Reminder: Invoice ${inv.invoice_number} (${balanceText} Balance Due)`;
    const text = [
      `Dear ${inv.bill_to_name},`,
      '',
      `This is a polite reminder from TSL Sustainability Finance Desk that Invoice ${inv.invoice_number} (due ${inv.due_date}) currently shows an outstanding balance of ${balanceText}.`,
      '',
      `If you have already completed payment via bank transfer, MoMo, or Paystack, please submit your payment reference at ${siteUrl}/my-pass?tab=dispute or reply with proof of remittance so our team can reconcile your seat immediately.`,
      '',
      'Warm regards,',
      'TSL Sustainability Finance Desk',
    ].join('\n');

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6">
        <div style="background:#0C6460;color:#ffffff;padding:20px 24px;border-radius:8px 8px 0 0">
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0">TSL Sustainability Finance Desk</div>
          <h1 style="margin:6px 0 0;font-size:19px">Invoice Payment Reminder</h1>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:0;padding:22px 24px;border-radius:0 0 8px 8px">
          <p>Dear <strong>${escapeHtml(inv.bill_to_name)}</strong>,</p>
          <p>This is a polite reminder that Invoice <strong>${escapeHtml(inv.invoice_number)}</strong> (due <strong>${escapeHtml(inv.due_date)}</strong>) currently has an outstanding balance of <strong>${escapeHtml(balanceText)}</strong>.</p>
          <p>If payment has already been remitted via bank transfer, MoMo, or Paystack, please submit your reference on our <a href="${escapeHtml(siteUrl)}/my-pass?tab=dispute" style="color:#0C6460;font-weight:600">Payment Support Portal</a> so our Finance Desk can reconcile it promptly.</p>
        </div>
      </div>`;

    const mailRes = await sendGuardedSystemEmail({
      to: inv.bill_to_email,
      toName: inv.bill_to_name,
      subject,
      html,
      text,
      context: jobKey,
      isAdminAction: true,
      isVerifiedPaidTransaction: false,
    });

    if (mailRes.ok) {
      sent += 1;
      await finalizeJobKey(jobKey, 'sent', {
        invoice_number: inv.invoice_number,
        balance,
        provider_key: mailRes.providerKey,
      });
    } else if (mailRes.blocked) {
      blocked += 1;
      await finalizeJobKey(jobKey, 'blocked', {
        invoice_number: inv.invoice_number,
        reason: mailRes.error,
      });
    } else {
      await finalizeJobKey(jobKey, 'failed', {
        invoice_number: inv.invoice_number,
        error: mailRes.error,
      });
    }
  }

  return {
    transitioned_to_overdue: transitioned,
    reminders_sent: sent,
    reminders_blocked: blocked,
    reminders_skipped: skipped,
  };
}

async function runScheduledCampaigns(
  budgetDeadlineMs: number,
  actor: { id: string | null; email: string }
): Promise<{
  processed_campaigns: number;
  completed: number;
  resumed_in_progress: number;
  details: { campaign_id: string; status: string; batch_delivered: number; timed_out_early: boolean }[];
}> {
  const supabase = getAdminSupabase();
  const nowIso = new Date().toISOString();

  // Pick up scheduled campaigns whose scheduled_at has arrived OR paused campaigns with resume_cursor
  const { data: candidates } = await supabase
    .from('marketing_campaigns')
    .select('id, title, status, scheduled_at, resume_cursor')
    .eq('status', 'scheduled')
    .order('created_at', { ascending: true })
    .limit(10);

  const dueCampaigns = (candidates ?? []).filter(
    (c) =>
      Boolean(c.resume_cursor) ||
      !c.scheduled_at ||
      Date.parse(c.scheduled_at) <= Date.parse(nowIso)
  );

  let completed = 0;
  let resumedInProgress = 0;
  const details: {
    campaign_id: string;
    status: string;
    batch_delivered: number;
    timed_out_early: boolean;
  }[] = [];

  for (const camp of dueCampaigns) {
    const remainingMs = budgetDeadlineMs - Date.now();
    if (remainingMs < 3000) break;

    const batchRes = await executeMarketingCampaignBatch(camp.id, {
      actorId: actor.id,
      actorEmail: actor.email,
      budgetMs: Math.min(12_000, remainingMs - 1000),
    });

    if (batchRes.status === 'sent') completed += 1;
    else if (batchRes.timed_out_early) resumedInProgress += 1;

    details.push({
      campaign_id: camp.id,
      status: batchRes.status,
      batch_delivered: batchRes.batch_delivered,
      timed_out_early: batchRes.timed_out_early,
    });
  }

  return {
    processed_campaigns: details.length,
    completed,
    resumed_in_progress: resumedInProgress,
    details,
  };
}

async function runLapsedEventsAndAdsMaintenance(): Promise<{
  completed_events: number;
  deactivated_ads: number;
}> {
  const supabase = getAdminSupabase();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // 1. Transition any open/published events whose end_date (or start_date) has lapsed
  const { data: openEvents } = await supabase
    .from('events')
    .select('id, start_date, end_date, status')
    .in('status', ['registration_open', 'published'])
    .limit(200);

  const lapsedEventIds = (openEvents ?? [])
    .filter((ev) => {
      const cutoffIso = ev.end_date || ev.start_date;
      const cutoffMs = cutoffIso ? Date.parse(cutoffIso) : NaN;
      return Number.isFinite(cutoffMs) && cutoffMs < nowMs;
    })
    .map((ev) => ev.id);

  let completedEvents = 0;
  if (lapsedEventIds.length > 0) {
    const { data: updatedEvents } = await supabase
      .from('events')
      .update({ status: 'completed' })
      .in('id', lapsedEventIds)
      .in('status', ['registration_open', 'published'])
      .select('id');
    completedEvents = (updatedEvents ?? []).length;
  }

  // 2. Deactivate active ad_campaigns whose ends_at timestamp has passed
  const { data: deactivatedAdsRows } = await supabase
    .from('ad_campaigns')
    .update({ is_active: false })
    .eq('is_active', true)
    .not('ends_at', 'is', null)
    .lt('ends_at', nowIso)
    .select('id');

  return {
    completed_events: completedEvents,
    deactivated_ads: (deactivatedAdsRows ?? []).length,
  };
}

async function runScheduledNewsletters(
  budgetDeadlineMs: number,
  actor: { id: string | null; email: string }
): Promise<{
  processed_issues: number;
  completed_issues: number;
  details: {
    issue_id: string;
    status: string;
    batch_sent: number;
    done: boolean;
  }[];
}> {
  const supabase = getAdminSupabase();
  const nowMs = Date.now();

  const { data: candidates } = await supabase
    .from('newsletter_issues')
    .select('id, issue_number, status, scheduled_for')
    .in('status', ['scheduled', 'sending'])
    .order('created_at', { ascending: true })
    .limit(10);

  const dueIssues = (candidates ?? []).filter((item) => {
    if (item.status === 'sending') return true;
    if (!item.scheduled_for) return true;
    const schedMs = Date.parse(item.scheduled_for);
    return Number.isFinite(schedMs) && schedMs <= nowMs;
  });

  let completedIssues = 0;
  const details: {
    issue_id: string;
    status: string;
    batch_sent: number;
    done: boolean;
  }[] = [];

  for (const item of dueIssues) {
    if (budgetDeadlineMs - Date.now() < 2500) break;
    const res = await dispatchNewsletterIssueChunk(item.id, {
      batchSize: 25,
      actorId: actor.id,
      actorEmail: actor.email,
    });
    if (res.done && res.status === 'sent') completedIssues += 1;
    details.push({
      issue_id: item.id,
      status: res.status,
      batch_sent: res.batch_sent,
      done: res.done,
    });
  }

  return {
    processed_issues: details.length,
    completed_issues: completedIssues,
    details,
  };
}

function getIsoWeekKey(date: Date): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

async function runDailyFxAutoSync(actor: { id: string | null; email: string }): Promise<{
  attempted: boolean;
  synced: boolean;
  skipped?: boolean;
  fx_usd_rate?: number;
  reason?: string;
}> {
  const supabase = getAdminSupabase();
  const { data: site } = await supabase
    .from('site_settings')
    .select('fx_auto_sync_enabled, fx_locked_manual, fx_usd_rate')
    .eq('singleton_key', 'default')
    .maybeSingle();

  if (!site?.fx_auto_sync_enabled || site?.fx_locked_manual) {
    return {
      attempted: false,
      synced: false,
      skipped: true,
      fx_usd_rate: Number(site?.fx_usd_rate) || undefined,
      reason: site?.fx_locked_manual ? 'fx_locked_manual' : 'fx_auto_sync_disabled',
    };
  }

  const todayKey = `fx_sync:${new Date().toISOString().slice(0, 10)}`;
  const claimed = await claimJobKey(todayKey, 'fx_auto_sync', null, { date: todayKey });
  if (!claimed) {
    return {
      attempted: false,
      synced: false,
      skipped: true,
      fx_usd_rate: Number(site?.fx_usd_rate) || undefined,
      reason: 'already_synced_today',
    };
  }

  const res = await syncLiveFxRate({
    force: false,
    actorId: actor.id,
    actorEmail: actor.email,
  });

  await finalizeJobKey(todayKey, res.synced ? 'sent' : 'failed', {
    fx_usd_rate: res.fx_usd_rate,
    reason: res.reason ?? null,
  });

  return {
    attempted: true,
    synced: res.synced,
    skipped: res.skipped,
    fx_usd_rate: res.fx_usd_rate,
    reason: res.reason,
  };
}

async function runScheduledOffsiteBackup(actor: { id: string | null; email: string }): Promise<{
  attempted: boolean;
  uploaded: boolean;
  skipped?: boolean;
  object_key?: string;
  reason?: string;
}> {
  const supabase = getAdminSupabase();
  const { data: site } = await supabase
    .from('site_settings')
    .select('offsite_backup_config')
    .eq('singleton_key', 'default')
    .maybeSingle();

  const cfg = parseOffsiteBackupConfig(site?.offsite_backup_config);
  if (!cfg.enabled || cfg.schedule === 'manual') {
    return { attempted: false, uploaded: false, skipped: true, reason: 'offsite_schedule_disabled' };
  }

  const now = new Date();
  const minElapsedMs = cfg.schedule === 'daily' ? 23 * 3_600_000 : 6.9 * 86_400_000;
  if (cfg.last_pushed_at) {
    const lastMs = Date.parse(cfg.last_pushed_at);
    if (Number.isFinite(lastMs) && now.getTime() - lastMs < minElapsedMs) {
      return {
        attempted: false,
        uploaded: false,
        skipped: true,
        reason: `not_due_yet (${cfg.schedule})`,
      };
    }
  }

  const periodTag =
    cfg.schedule === 'daily' ? now.toISOString().slice(0, 10) : getIsoWeekKey(now);
  const jobKey = `offsite_backup:${cfg.schedule}:${periodTag}`;
  const claimed = await claimJobKey(jobKey, 'offsite_backup', null, { schedule: cfg.schedule });
  if (!claimed) {
    return { attempted: false, uploaded: false, skipped: true, reason: 'already_ran_for_period' };
  }

  const pushRes = await runOffsiteBackupPush(actor, { source: 'cron' });
  await finalizeJobKey(jobKey, pushRes.ok ? 'sent' : 'failed', {
    object_key: pushRes.object_key ?? null,
    error: pushRes.error ?? null,
  });

  return {
    attempted: true,
    uploaded: pushRes.ok,
    object_key: pushRes.object_key,
    reason: pushRes.error,
  };
}

async function runCronHealthCheck(): Promise<{
  status: 'ok' | 'degraded';
  db_latency_ms: number;
  alerted: boolean;
}> {
  const supabase = getAdminSupabase();
  const started = Date.now();
  const [siteRes, abRes] = await Promise.all([
    supabase.from('site_settings').select('maintenance_mode').eq('singleton_key', 'default').maybeSingle(),
    supabase.from('email_anti_abuse_settings').select('outbound_email_enabled').eq('id', 1).maybeSingle(),
  ]);
  const dbLatencyMs = Math.max(0, Date.now() - started);
  const degraded = Boolean(siteRes.error || abRes.error || dbLatencyMs > 3000);

  let alerted = false;
  if (degraded) {
    const alertRes = await dispatchOpsAlert(supabase, 'health_degraded', {
      title: 'Scheduled Health Probe Degraded',
      summary: `Cron health check detected DB error or elevated latency (${dbLatencyMs}ms).`,
      severity: siteRes.error || abRes.error ? 'critical' : 'warning',
      fields: {
        LatencyMs: dbLatencyMs,
        SiteError: siteRes.error?.message || 'None',
        AntiAbuseError: abRes.error?.message || 'None',
      },
    });
    alerted = alertRes.dispatched;
  }

  return { status: degraded ? 'degraded' : 'ok', db_latency_ms: dbLatencyMs, alerted };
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

  let actor: { mode: 'cron_secret' | 'super_admin'; id: string | null; email: string } | null = null;

  if (verifyCronSecret(req)) {
    actor = {
      mode: 'cron_secret',
      id: null,
      email: 'cron@tslsustainability.com',
    };
  } else {
    const adminAuth = await verifyAdminRequest(req, ['super_admin']);
    if (!adminAuth.ok) {
      sendJson(res, adminAuth.status, {
        ok: false,
        error: 'Unauthorized. Provide a valid CRON_SECRET Bearer token or super_admin JWT.',
      });
      return;
    }
    actor = {
      mode: 'super_admin',
      id: adminAuth.user.id,
      email: adminAuth.user.email,
    };
  }

  const startedAt = Date.now();
  const budgetDeadlineMs = startedAt + 24_000;

  try {
    const healthCheck = await runCronHealthCheck();
    const maintenance = await runLapsedEventsAndAdsMaintenance();
    const fxSync = await runDailyFxAutoSync({ id: actor.id, email: actor.email });
    const reminders = await runEventReminders(startedAt + 6_500);
    const overdueInvoices = await runOverdueInvoiceChecks(startedAt + 12_000);
    const newsletters = await runScheduledNewsletters(startedAt + 17_000, {
      id: actor.id,
      email: actor.email,
    });
    const campaigns = await runScheduledCampaigns(startedAt + 20_500, {
      id: actor.id,
      email: actor.email,
    });
    const offsiteBackup =
      Date.now() < budgetDeadlineMs - 2_000
        ? await runScheduledOffsiteBackup({ id: actor.id, email: actor.email })
        : { attempted: false, uploaded: false, skipped: true, reason: 'time_budget_deferred' };

    const executedAt = new Date().toISOString();
    const durationMs = Date.now() - startedAt;

    await logAuditEvent({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'cron_jobs.executed',
      entityType: 'scheduled_notification_runs',
      entityId: null,
      summary: `Cron automation run (${actor.mode}): ${maintenance.completed_events} lapsed events closed, ${maintenance.deactivated_ads} expired ads paused, fx_synced=${fxSync.synced}, offsite_backup=${offsiteBackup.uploaded}, ${reminders.sent_email} reminder emails, ${overdueInvoices.transitioned_to_overdue} overdue invoices, ${newsletters.processed_issues} newsletters, ${campaigns.processed_campaigns} campaigns (${durationMs}ms)`,
      metadata: {
        mode: actor.mode,
        duration_ms: durationMs,
        health_check: healthCheck,
        maintenance,
        fx_sync: fxSync,
        offsite_backup: offsiteBackup,
        reminders,
        overdue_invoices: overdueInvoices,
        newsletters,
        campaigns,
      },
    });

    sendJson(res, 200, {
      ok: true,
      mode: actor.mode,
      executed_at: executedAt,
      duration_ms: durationMs,
      health_check: healthCheck,
      maintenance,
      fx_sync: fxSync,
      offsite_backup: offsiteBackup,
      reminders,
      overdue_invoices: overdueInvoices,
      newsletters,
      campaigns,
    });
  } catch (err) {
    sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Scheduled automation run failed.',
    });
  }
}

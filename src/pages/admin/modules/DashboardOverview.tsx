import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Accessibility,
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  CalendarSync,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Inbox,
  Mail,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { TableRow } from '../../../lib/database.types';
import { useAdmin, useAdminRealtimeSync } from '../../../components/admin/AdminContext';
import {
  AdminEmptyState,
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
} from '../../../components/admin/AdminPrimitives';
import {
  fetchAdminNotificationProviders,
  fetchAdminPaymentProviders,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  type AdminNotificationProviderViewRow,
  type AdminPaymentProviderViewRow,
} from '../../../components/admin/adminUtils';

interface OverviewMetrics {
  totalEvents: number;
  openEvents: number;
  totalRegistrations: number;
  paidRegistrations: number;
  pendingRegistrations: number;
  waivedRegistrations: number;
  otherRegistrations: number;
  totalAttendees: number;
  checkedInAttendees: number;
  paidRevenueGhs: number;
  activeAds: number;
  adImpressions: number;
  adClicks: number;
  totalContacts: number;
  emailOptInContacts: number;
  smsOptInContacts: number;
  pendingInquiries: number;
  issuedCertificates: number;
  openAccessibilityFeedback: number;
}

const INITIAL_METRICS: OverviewMetrics = {
  totalEvents: 0,
  openEvents: 0,
  totalRegistrations: 0,
  paidRegistrations: 0,
  pendingRegistrations: 0,
  waivedRegistrations: 0,
  otherRegistrations: 0,
  totalAttendees: 0,
  checkedInAttendees: 0,
  paidRevenueGhs: 0,
  activeAds: 0,
  adImpressions: 0,
  adClicks: 0,
  totalContacts: 0,
  emailOptInContacts: 0,
  smsOptInContacts: 0,
  pendingInquiries: 0,
  issuedCertificates: 0,
  openAccessibilityFeedback: 0,
};

export function DashboardOverview() {
  const { notify } = useAdmin();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<OverviewMetrics>(INITIAL_METRICS);
  const [upcomingEvents, setUpcomingEvents] = useState<TableRow<'events'>[]>([]);
  const [paymentProviders, setPaymentProviders] = useState<AdminPaymentProviderViewRow[]>([]);
  const [notifProviders, setNotifProviders] = useState<AdminNotificationProviderViewRow[]>([]);
  const [recentAudits, setRecentAudits] = useState<TableRow<'audit_logs'>[]>([]);
  const [copiedFeed, setCopiedFeed] = useState<'https' | 'webcal' | null>(null);

  const loadOverview = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [
        eventsRes,
        regsRes,
        attendeesRes,
        adsRes,
        contactsRes,
        inquiriesRes,
        certsRes,
        a11yRes,
        auditsRes,
        payProvRes,
        notifProvRes,
      ] = await Promise.all([
        supabase.from('events').select('*').order('start_date', { ascending: true }),
        supabase
          .from('event_registrations')
          .select('id, total_amount, currency, payment_status, status'),
        supabase.from('registration_attendees').select('id, checked_in'),
        supabase
          .from('ad_campaigns')
          .select('id, is_active, impressions_count, clicks_count'),
        supabase.from('contacts').select('id, email_opt_in, sms_opt_in'),
        supabase
          .from('inquiries')
          .select('id, status')
          .in('status', ['new', 'in_progress']),
        supabase
          .from('issued_certificates')
          .select('id, status')
          .eq('status', 'valid'),
        supabase
          .from('accessibility_feedback')
          .select('id, status')
          .in('status', ['new', 'in_progress']),
        supabase
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10),
        fetchAdminPaymentProviders(),
        fetchAdminNotificationProviders(),
      ]);

      const events = eventsRes.data ?? [];
      const regs = regsRes.data ?? [];
      const attendees = attendeesRes.data ?? [];
      const ads = adsRes.data ?? [];
      const contacts = contactsRes.data ?? [];

      const paidRevenueGhs = regs
        .filter((r) => r.payment_status === 'paid' && (r.currency ?? 'GHS').toUpperCase() === 'GHS')
        .reduce((sum, r) => sum + Number(r.total_amount ?? 0), 0);

      const adImpressions = ads.reduce((sum, a) => sum + Number(a.impressions_count ?? 0), 0);
      const adClicks = ads.reduce((sum, a) => sum + Number(a.clicks_count ?? 0), 0);

      setMetrics({
        totalEvents: events.length,
        openEvents: events.filter((e) => e.status === 'registration_open').length,
        totalRegistrations: regs.length,
        paidRegistrations: regs.filter((r) => r.payment_status === 'paid').length,
        pendingRegistrations: regs.filter((r) => r.payment_status === 'pending').length,
        waivedRegistrations: regs.filter((r) => r.payment_status === 'waived').length,
        otherRegistrations: regs.filter(
          (r) =>
            r.payment_status !== 'paid' &&
            r.payment_status !== 'pending' &&
            r.payment_status !== 'waived'
        ).length,
        totalAttendees: attendees.length,
        checkedInAttendees: attendees.filter((a) => a.checked_in).length,
        paidRevenueGhs,
        activeAds: ads.filter((a) => a.is_active).length,
        adImpressions,
        adClicks,
        totalContacts: contacts.length,
        emailOptInContacts: contacts.filter((c) => c.email_opt_in).length,
        smsOptInContacts: contacts.filter((c) => c.sms_opt_in).length,
        pendingInquiries: (inquiriesRes.data ?? []).length,
        issuedCertificates: (certsRes.data ?? []).length,
        openAccessibilityFeedback: (a11yRes.data ?? []).length,
      });

      const nowIso = new Date().toISOString();
      const upcoming = events
        .filter(
          (e) =>
            e.status === 'registration_open' ||
            e.status === 'published' ||
            e.end_date >= nowIso
        )
        .slice(0, 6);
      setUpcomingEvents(upcoming);
      setPaymentProviders(payProvRes.data);
      setNotifProviders(notifProvRes.data);
      setRecentAudits(auditsRes.data ?? []);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useAdminRealtimeSync(
    'admin-dashboard-overview-live',
    [
      'event_registrations',
      'invoices',
      'payment_challenges',
      'payment_receipts',
      'inquiries',
      'events',
      'issued_certificates',
      'registration_attendees',
    ],
    () => loadOverview({ silent: true }),
    { debounceMs: 400 }
  );

  const defaultPayment =
    paymentProviders.find((p) => p.is_default) ?? paymentProviders.find((p) => p.is_active);
  const defaultEmail =
    notifProviders.find((p) => p.channel === 'email' && p.is_default) ??
    notifProviders.find((p) => p.channel === 'email' && p.is_active);
  const defaultSms =
    notifProviders.find((p) => p.channel === 'sms' && p.is_default) ??
    notifProviders.find((p) => p.channel === 'sms' && p.is_active);

  const siteOrigin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://tslsustainability.com';
  const calendarHttpUrl = `${siteOrigin}/calendar.ics`;
  const calendarWebcalUrl = calendarHttpUrl.replace(/^https?:/i, 'webcal:');

  const copyFeedUrl = async (kind: 'https' | 'webcal') => {
    const target = kind === 'https' ? calendarHttpUrl : calendarWebcalUrl;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedFeed(kind);
      notify('success', `Copied ${kind === 'https' ? 'HTTPS' : 'webcal'} calendar feed URL.`);
      setTimeout(() => setCopiedFeed(null), 2000);
    } catch {
      notify('info', target);
    }
  };

  const paidPct =
    metrics.totalRegistrations > 0
      ? Math.round((metrics.paidRegistrations / metrics.totalRegistrations) * 100)
      : 0;
  const pendingPct =
    metrics.totalRegistrations > 0
      ? Math.round((metrics.pendingRegistrations / metrics.totalRegistrations) * 100)
      : 0;
  const waivedPct =
    metrics.totalRegistrations > 0
      ? Math.round((metrics.waivedRegistrations / metrics.totalRegistrations) * 100)
      : 0;
  const otherPct =
    metrics.totalRegistrations > 0
      ? Math.max(0, 100 - paidPct - pendingPct - waivedPct)
      : 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        breadcrumbs={[{ label: 'Admin Console' }, { label: 'Operations Overview' }]}
        title="Operations Overview"
        description="Live operational metrics queried directly from TSL Sustainability and TSL Academy records."
        actions={
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {loading ? 'Refreshing…' : 'Refresh Metrics'}
          </button>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          {error}
        </div>
      )}

      {/* 8 Live KPI Cards */}
      <AdminKpiGrid columns={4} ariaLabel="Executive operational metrics">
        <AdminKpiCard
          label="Paid Revenue (GHS)"
          value={formatCurrency(metrics.paidRevenueGhs, 'GHS')}
          hint={`${formatNumber(metrics.totalRegistrations)} total registrations`}
          icon={<Wallet className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="forest"
          to="/admin/events?tab=registrations"
          loading={loading}
        />
        <AdminKpiCard
          label="Events & Workshops"
          value={formatNumber(metrics.totalEvents)}
          hint={`${formatNumber(metrics.openEvents)} open for registration`}
          icon={<Calendar className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          to="/admin/events"
          loading={loading}
        />
        <AdminKpiCard
          label="Registered Delegates"
          value={formatNumber(metrics.totalAttendees)}
          hint={`${formatNumber(metrics.checkedInAttendees)} checked in on-site`}
          icon={<Users className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="sky"
          to="/admin/events?tab=checkin"
          loading={loading}
        />
        <AdminKpiCard
          label="Active Ad Campaigns"
          value={formatNumber(metrics.activeAds)}
          hint={`${formatNumber(metrics.adImpressions)} impr · ${formatNumber(metrics.adClicks)} clicks (${formatPercent(metrics.adClicks, metrics.adImpressions)})`}
          icon={<Megaphone className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="amber"
          to="/admin/ads"
          loading={loading}
        />
        <AdminKpiCard
          label="CRM Contacts"
          value={formatNumber(metrics.totalContacts)}
          hint={`${formatNumber(metrics.emailOptInContacts)} email · ${formatNumber(metrics.smsOptInContacts)} SMS opt-in`}
          icon={<Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="teal"
          to="/admin/marketing"
          loading={loading}
        />
        <AdminKpiCard
          label="Pending Inquiries"
          value={formatNumber(metrics.pendingInquiries)}
          hint="New or in-progress RFPs"
          icon={<Inbox className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone={metrics.pendingInquiries > 0 ? 'amber' : 'slate'}
          to="/admin/content?tab=inquiries"
          loading={loading}
        />
        <AdminKpiCard
          label="Valid Certificates"
          value={formatNumber(metrics.issuedCertificates)}
          hint="Publicly verifiable via /verify"
          icon={<Award className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone="emerald"
          to="/admin/certificates?tab=issued"
          loading={loading}
        />
        <AdminKpiCard
          label="Accessibility Feedback"
          value={formatNumber(metrics.openAccessibilityFeedback)}
          hint="Open WCAG & access reports"
          icon={<Accessibility className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          tone={metrics.openAccessibilityFeedback > 0 ? 'amber' : 'slate'}
          to="/admin/compliance"
          loading={loading}
        />
      </AdminKpiGrid>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Seat Utilization + Payment Distribution */}
        <div className="xl:col-span-8 space-y-6">
          <AdminSectionCard
            title="Upcoming Event Seat Utilization"
            description="Registered seats against configured venue capacity."
            actions={
              <Link
                to="/admin/events"
                className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-2"
              >
                Manage Events
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            }
          >
            {loading ? (
              <p className="text-sm text-slate-500">Loading events…</p>
            ) : upcomingEvents.length === 0 ? (
              <AdminEmptyState
                title="No upcoming events scheduled"
                description="Create or open a cohort in Events Operations to track seat fill rates."
              />
            ) : (
              <div className="space-y-4">
                {upcomingEvents.map((ev) => {
                  const cap = ev.capacity ?? 0;
                  const reg = ev.registered_count ?? 0;
                  const pct = cap > 0 ? Math.min(100, Math.round((reg / cap) * 100)) : 0;
                  return (
                    <div key={ev.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{ev.title}</p>
                          <p className="text-xs text-slate-500">
                            {formatDate(ev.start_date)} · {ev.location_name || ev.delivery_mode} ·{' '}
                            <span className="capitalize">{ev.status.replace(/_/g, ' ')}</span>
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                          {formatNumber(reg)} / {cap > 0 ? formatNumber(cap) : 'Unlimited'} (
                          {cap > 0 ? `${pct}%` : 'Open'})
                        </span>
                      </div>
                      <div
                        className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${ev.title} seat utilization`}
                      >
                        <div
                          className="h-full bg-[#0C6460] rounded-full transition-[width] duration-300"
                          style={{ width: `${cap > 0 ? Math.max(pct, reg > 0 ? 4 : 0) : 12}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </AdminSectionCard>

          {/* Real Registration Payment Distribution Bar */}
          <AdminSectionCard
            title="Registration Settlement Distribution"
            description="Breakdown of recorded registrations by payment status."
            actions={
              <Link
                to="/admin/events?tab=registrations"
                className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-2"
              >
                View Registrations
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            }
          >
            {metrics.totalRegistrations === 0 ? (
              <p className="text-xs text-slate-500">
                No event registrations recorded yet. Distribution updates automatically as delegates register.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  {paidPct > 0 && (
                    <div
                      className="h-full bg-[#024526]"
                      style={{ width: `${paidPct}%` }}
                      title={`Paid: ${metrics.paidRegistrations}`}
                    />
                  )}
                  {pendingPct > 0 && (
                    <div
                      className="h-full bg-[#B45309]"
                      style={{ width: `${pendingPct}%` }}
                      title={`Pending: ${metrics.pendingRegistrations}`}
                    />
                  )}
                  {waivedPct > 0 && (
                    <div
                      className="h-full bg-slate-400"
                      style={{ width: `${waivedPct}%` }}
                      title={`Waived: ${metrics.waivedRegistrations}`}
                    />
                  )}
                  {metrics.otherRegistrations > 0 && otherPct > 0 && (
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${otherPct}%` }}
                      title={`Failed / Refunded: ${metrics.otherRegistrations}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-700 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#024526]" aria-hidden="true" />
                    Paid: <strong>{formatNumber(metrics.paidRegistrations)}</strong> ({paidPct}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" aria-hidden="true" />
                    Pending: <strong>{formatNumber(metrics.pendingRegistrations)}</strong> ({pendingPct}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400" aria-hidden="true" />
                    Waived: <strong>{formatNumber(metrics.waivedRegistrations)}</strong> ({waivedPct}%)
                  </span>
                  {metrics.otherRegistrations > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" aria-hidden="true" />
                      Failed / Refunded: <strong>{formatNumber(metrics.otherRegistrations)}</strong> (
                      {otherPct}%)
                    </span>
                  )}
                </div>
              </div>
            )}
          </AdminSectionCard>
        </div>

        {/* Right Column: Integration Health + Live Calendar Sync Feed */}
        <div className="xl:col-span-4 space-y-6">
          <AdminSectionCard
            title="Integration Health"
            description="Active default payment, email, and SMS providers."
            actions={
              <Link
                to="/admin/system"
                className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-2"
              >
                Configure
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            }
          >
            <div className="space-y-3">
              {[
                {
                  label: 'Payment Gateway',
                  icon: CreditCard,
                  provider: defaultPayment
                    ? `${defaultPayment.display_name} (${defaultPayment.mode})`
                    : 'None active',
                  status: defaultPayment?.last_test_status ?? 'untested',
                  testedAt: defaultPayment?.last_tested_at ?? null,
                  to: '/admin/system?tab=payments',
                },
                {
                  label: 'Email Relay & Invites',
                  icon: Mail,
                  provider: defaultEmail ? defaultEmail.display_name : 'None active',
                  status: defaultEmail?.last_test_status ?? 'untested',
                  testedAt: defaultEmail?.last_tested_at ?? null,
                  to: '/admin/system?tab=email',
                },
                {
                  label: 'SMS Gateway',
                  icon: MessageSquare,
                  provider: defaultSms ? defaultSms.display_name : 'None active',
                  status: defaultSms?.last_test_status ?? 'untested',
                  testedAt: defaultSms?.last_tested_at ?? null,
                  to: '/admin/system?tab=sms',
                },
              ].map((item) => {
                const Icon = item.icon;
                const isPassed = item.status === 'passed';
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:border-[#0C6460]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-slate-100 text-slate-700 shrink-0">
                      <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                        {item.label}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.provider}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs">
                        {isPassed ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#024526] shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="w-3.5 h-3.5 text-[#B45309] shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            isPassed ? 'text-[#024526] font-semibold' : 'text-[#92400E] font-medium'
                          }
                        >
                          {item.status.replace(/_/g, ' ')}
                        </span>
                        {item.testedAt && (
                          <span className="text-slate-500 tabular-nums">
                            · {formatDate(item.testedAt, true)}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </AdminSectionCard>

          {/* Live Calendar Sync Feed Quick-Copy Widget */}
          <AdminSectionCard
            title="Live Calendar Sync Feed"
            description="Subscribable RFC 5545 .ics calendar feed for Google Calendar, Outlook, and Apple Calendar."
            icon={<CalendarSync className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
          >
            <div className="space-y-3">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 break-all">
                {calendarHttpUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyFeedUrl('https')}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {copiedFeed === 'https' ? (
                    <Check className="w-3.5 h-3.5 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  Copy HTTPS Feed
                </button>
                <button
                  type="button"
                  onClick={() => void copyFeedUrl('webcal')}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  {copiedFeed === 'webcal' ? (
                    <Check className="w-3.5 h-3.5 text-[#024526]" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  Copy webcal://
                </button>
              </div>
              <a
                href="/calendar.ics"
                download="tsl-sustainability-events.ics"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                Download Live .ics Feed
              </a>
            </div>
          </AdminSectionCard>
        </div>
      </div>

      {/* Latest Audit Logs */}
      <AdminSectionCard
        title="Latest Audit Activity"
        description="Immutable log of administrative sign-ins, content updates, and system configuration events."
        icon={<Activity className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />}
        padding="none"
        actions={
          <Link
            to="/admin/system?tab=audit"
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-2"
          >
            Full Audit Log
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        }
      >
        {loading ? (
          <p className="p-5 text-sm text-slate-500">Loading audit events…</p>
        ) : recentAudits.length === 0 ? (
          <AdminEmptyState
            title="No audit events available"
            description="No administrative events have been recorded yet, or your current role does not include audit log read access."
          />
        ) : (
          <ul role="list" className="divide-y divide-slate-100">
            {recentAudits.map((log) => (
              <li
                key={log.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <AdminStatusPill label={log.action} tone="slate" />
                  <span className="text-slate-900 font-medium">
                    {log.summary || log.entity_type}
                  </span>
                </div>
                <div className="text-xs text-slate-500 tabular-nums shrink-0">
                  {log.actor_email || 'System'} · {formatDate(log.created_at, true)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionCard>
    </div>
  );
}

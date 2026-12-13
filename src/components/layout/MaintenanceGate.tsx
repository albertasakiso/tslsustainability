import { useEffect } from 'react';
import { Clock, Mail, Phone, Wrench } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { formatDate, normalizePhoneHref } from '../../lib/format';

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const { settings, settingsReady } = useCms();

  useEffect(() => {
    if (!settings.maintenance_mode) return;
    const title = settings.maintenance_title || 'Scheduled Platform Maintenance';
    const org = settings.org_name || 'TSL Sustainability';
    document.title = `${title} | ${org}`;
  }, [settings.maintenance_mode, settings.maintenance_title, settings.org_name]);

  // If live or cached settings indicate Maintenance Mode is active, render the
  // maintenance screen immediately on frame 0 so the public frontend never flashes.
  if (!settings.maintenance_mode) {
    // Hold public frontend rendering until the fast single-row site_settings check
    // resolves so cold visits or post-activation refreshes never flash live content.
    if (!settingsReady) {
      return (
        <div
          role="status"
          aria-live="polite"
          aria-label="Checking platform availability"
          className="flex min-h-dvh items-center justify-center bg-[#FAFBF9]"
        >
          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <div className="h-7 w-7 rounded-full border-2 border-[#0C6460] border-t-transparent motion-safe:animate-spin" />
            <span className="sr-only">Loading TSL Sustainability…</span>
          </div>
        </div>
      );
    }
    return <>{children}</>;
  }

  const startLabel = settings.maintenance_scheduled_start
    ? formatDate(settings.maintenance_scheduled_start, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const endLabel = settings.maintenance_scheduled_end
    ? formatDate(settings.maintenance_scheduled_end, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="flex min-h-dvh flex-col bg-[#024526] text-white">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-3">
            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt={`${settings.org_name} logo`}
                width={44}
                height={44}
                className="h-11 w-11 rounded-full border border-white/20 bg-white object-cover"
              />
            ) : null}
            <div>
              <p className="text-base font-bold tracking-tight" translate="no">
                {settings.org_name}
              </p>
              {settings.tagline ? (
                <p className="text-xs text-emerald-200">{settings.tagline}</p>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-1 flex-col justify-center px-6 py-16">
        <div className="rounded-3xl border border-white/15 bg-[#022c22]/85 p-8 shadow-2xl sm:p-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-amber-500/15 px-3.5 py-1 text-xs font-semibold tracking-wider text-amber-200 uppercase">
            <Wrench className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Platform Maintenance Active
          </div>

          <h1 id="main-content" tabIndex={-1} className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
            {settings.maintenance_title || 'Scheduled Platform Maintenance'}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-emerald-100/90 sm:text-lg">
            {settings.maintenance_message ||
              'TSL Sustainability is performing scheduled platform upgrades. Public access will resume shortly.'}
          </p>

          {(startLabel || endLabel) ? (
            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-emerald-100">
              <Clock className="h-4 w-4 shrink-0 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
              <span className="tabular-nums">
                {startLabel ? `Started: ${startLabel} GMT` : ''}
                {startLabel && endLabel ? ' · ' : ''}
                {endLabel ? `Estimated resumption: ${endLabel} GMT` : ''}
              </span>
            </div>
          ) : null}

          <div className="mt-8 border-t border-white/15 pt-6">
            <p className="text-xs font-semibold tracking-wider text-emerald-200 uppercase">
              Direct Office Contacts
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {settings.primary_email ? (
                <a
                  href={`mailto:${settings.primary_email}`}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                >
                  <Mail className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{settings.primary_email}</span>
                </a>
              ) : null}
              {settings.support_phone ? (
                <a
                  href={normalizePhoneHref(settings.support_phone)}
                  className="flex min-h-11 items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                >
                  <Phone className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  <span className="tabular-nums">{settings.support_phone}</span>
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

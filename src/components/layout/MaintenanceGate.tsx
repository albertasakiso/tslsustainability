import { useEffect } from 'react';
import { Clock, Mail, MapPin, Phone, Wrench } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { formatDate, normalizePhoneHref } from '../../lib/format';
import { normalizeGhanaPostGps } from '../../lib/ghanaPostGps';

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const { settings, contactVisibility, settingsReady } = useCms();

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

  const brandLogoUrl = settings.dark_logo_url || settings.logo_url;
  const visibleEmail = contactVisibility.show_email ? settings.primary_email?.trim() || '' : '';
  const visiblePhones = Array.from(
    new Set(
      [
        contactVisibility.show_support_phone ? settings.support_phone?.trim() : '',
        contactVisibility.show_secondary_phone ? settings.secondary_phone?.trim() : '',
        contactVisibility.show_tertiary_phone ? settings.tertiary_phone?.trim() : '',
      ].filter((p): p is string => Boolean(p))
    )
  );
  const visibleAddress = contactVisibility.show_address ? settings.address?.trim() || '' : '';
  const visibleGhanaPostGps = contactVisibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(settings.ghana_post_gps)
    : '';
  const hasVisibleContacts = Boolean(
    visibleEmail || visiblePhones.length > 0 || visibleAddress || visibleGhanaPostGps
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[#024526] text-white">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-3">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={`${settings.org_name} logo`}
                width={44}
                height={44}
                className="h-11 w-auto max-w-[10.5rem] rounded-lg border border-white/15 bg-white object-contain p-1"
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

          {hasVisibleContacts ? (
            <div className="mt-8 border-t border-white/15 pt-6">
              <p className="text-xs font-semibold tracking-wider text-emerald-200 uppercase">
                Direct Office Contacts
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {visibleEmail ? (
                  <a
                    href={`mailto:${visibleEmail}`}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{visibleEmail}</span>
                  </a>
                ) : null}
                {visiblePhones.map((phone) => (
                  <a
                    key={phone}
                    href={normalizePhoneHref(phone)}
                    className="flex min-h-11 items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-white/15"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                    <span className="tabular-nums">{phone}</span>
                  </a>
                ))}
                {visibleAddress ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-emerald-100 sm:col-span-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 break-words">{visibleAddress}</span>
                  </div>
                ) : null}
                {visibleGhanaPostGps ? (
                  <div className="flex items-center gap-2.5 rounded-xl border border-amber-300/25 bg-white/5 px-4 py-3 text-sm text-emerald-100 sm:col-span-2">
                    <MapPin className="h-4 w-4 shrink-0 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-semibold tracking-wider text-emerald-200 uppercase">
                      GhanaPostGPS:
                    </span>
                    <code
                      translate="no"
                      className="rounded-md border border-amber-300/35 bg-white/10 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-amber-200 tabular-nums"
                    >
                      {visibleGhanaPostGps}
                    </code>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

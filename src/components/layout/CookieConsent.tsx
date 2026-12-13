import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  CONSENT_EVENTS,
  getConsent,
  saveConsent,
  subscribeConsent,
  type ConsentRecord,
} from '../../lib/consent';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { Button } from '../ui';

export function CookieConsent() {
  const [record, setRecord] = useState<ConsentRecord>(() => getConsent());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(record.categories.analytics);
  const [marketing, setMarketing] = useState(record.categories.marketing);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const analyticsId = useId();
  const marketingId = useId();

  useModalDialog(dialogRef, prefsOpen, () => setPrefsOpen(false), { lightDismiss: true });

  useEffect(() => {
    const unsub = subscribeConsent((next) => {
      setRecord(next);
      setAnalytics(next.categories.analytics);
      setMarketing(next.categories.marketing);
    });
    const onOpenPrefs = () => {
      const latest = getConsent();
      setAnalytics(latest.categories.analytics);
      setMarketing(latest.categories.marketing);
      setPrefsOpen(true);
    };
    window.addEventListener(CONSENT_EVENTS.OPEN_PREFERENCES, onOpenPrefs);
    return () => {
      unsub();
      window.removeEventListener(CONSENT_EVENTS.OPEN_PREFERENCES, onOpenPrefs);
    };
  }, []);

  function handleAcceptAll() {
    const saved = saveConsent({ analytics: true, marketing: true });
    setRecord(saved);
    setPrefsOpen(false);
  }

  function handleEssentialOnly() {
    const saved = saveConsent({ analytics: false, marketing: false });
    setRecord(saved);
    setPrefsOpen(false);
  }

  function handleSaveCustom(e: React.FormEvent) {
    e.preventDefault();
    const saved = saveConsent({ analytics, marketing });
    setRecord(saved);
    setPrefsOpen(false);
  }

  return (
    <>
      {/* Bottom Consent Notice (shown only until user makes an explicit choice) */}
      {!record.decided && !prefsOpen ? (
        <aside
          aria-label="Cookie and storage preferences"
          className="no-print fixed inset-x-0 bottom-0 z-[var(--z-banner)] border-t border-slate-200 bg-white/98 shadow-[var(--shadow-lg)] backdrop-blur-md"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFFDFC] text-[#0C6460]">
                <Cookie className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">
                  Cookie and Storage Preferences (Ghana Act&nbsp;843)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  TSL Sustainability uses strictly necessary storage for security, form sessions,
                  and accessibility settings. With your permission, we also measure workshop
                  campaign performance and support embedded third-party content. Review our{' '}
                  <Link
                    to="/cookies"
                    className="font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                  >
                    Cookie Policy
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/privacy"
                    className="font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                  >
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleEssentialOnly}>
                Essential Only
              </Button>
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => setPrefsOpen(true)}
              >
                Manage Preferences
              </Button>
              <Button variant="primary" size="sm" onClick={handleAcceptAll}>
                Accept All
              </Button>
            </div>
          </div>
        </aside>
      ) : null}

      {/* Native <dialog> Granular Preferences Modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        className="w-full max-w-xl p-0"
        {...getClosedByProps('any')}
      >
        <div className="flex max-h-[90dvh] flex-col bg-white">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] text-emerald-200 uppercase">
                Data Protection Act, 2012 (Act 843)
              </p>
              <h1 id={headingId} className="mt-1 text-lg font-bold">
                Cookie &amp; Storage Preferences
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setPrefsOpen(false)}
              aria-label="Close cookie preferences"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSaveCustom} className="flex-1 space-y-4 overflow-y-auto p-6">
            <p className="text-sm leading-relaxed text-slate-600">
              Choose which categories of optional cookies and browser storage you permit on{' '}
              <span translate="no">tslsustainability.com</span>. You can change or withdraw your
              selection at any time from the footer Cookie Settings link.
            </p>

            {/* Category 1: Necessary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Strictly Necessary Storage
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Required for security, Supabase authentication sessions, accessibility display
                    preferences, and preserving your consent choices. Cannot be disabled.
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#024526]">
                  Always Active
                </span>
              </div>
            </div>

            {/* Category 2: Analytics */}
            <label
              htmlFor={analyticsId}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#0C6460]/40"
            >
              <div>
                <span className="block text-sm font-bold text-slate-900">
                  Campaign &amp; Platform Analytics
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  Allows aggregate, non-personal measurement of TSL Academy workshop campaign
                  impressions and clicks so our team can evaluate outreach effectiveness.
                </span>
              </div>
              <input
                id={analyticsId}
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0"
              />
            </label>

            {/* Category 3: Marketing / Optional Embeds */}
            <label
              htmlFor={marketingId}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#0C6460]/40"
            >
              <div>
                <span className="block text-sm font-bold text-slate-900">
                  Promotional Offers &amp; Third-Party Embeds
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  Enables optional third-party embedded media (such as interactive office maps) and
                  promotional cohort offers tailored to current TSL Academy deadlines.
                </span>
              </div>
              <input
                id={marketingId}
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <Link
                to="/cookies"
                onClick={() => setPrefsOpen(false)}
                className="text-xs font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
              >
                Read Full Cookie Policy
              </Link>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={handleEssentialOnly}>
                  Reject Optional
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Save Preferences
                </Button>
              </div>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}

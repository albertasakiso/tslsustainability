import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, ShieldAlert, ShieldCheck, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  CONSENT_EVENTS,
  getConsent,
  saveConsent,
  subscribeConsent,
  withdrawNonEssentialConsent,
  type ConsentRecord,
} from '../../lib/consent';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { formatDate } from '../../lib/format';
import { Button } from '../ui';

export function CookieConsent() {
  const [record, setRecord] = useState<ConsentRecord>(() => getConsent());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [preferences, setPreferences] = useState(record.categories.preferences);
  const [analytics, setAnalytics] = useState(record.categories.analytics);
  const [externalMedia, setExternalMedia] = useState(record.categories.external_media);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const preferencesId = useId();
  const analyticsId = useId();
  const externalMediaId = useId();

  useModalDialog(dialogRef, prefsOpen, () => setPrefsOpen(false), { lightDismiss: true });

  useEffect(() => {
    const unsub = subscribeConsent((next) => {
      setRecord(next);
      setPreferences(next.categories.preferences);
      setAnalytics(next.categories.analytics);
      setExternalMedia(next.categories.external_media);
    });
    const onOpenPrefs = () => {
      const latest = getConsent();
      setRecord(latest);
      setPreferences(latest.categories.preferences);
      setAnalytics(latest.categories.analytics);
      setExternalMedia(latest.categories.external_media);
      setPrefsOpen(true);
    };
    window.addEventListener(CONSENT_EVENTS.OPEN_PREFERENCES, onOpenPrefs);
    return () => {
      unsub();
      window.removeEventListener(CONSENT_EVENTS.OPEN_PREFERENCES, onOpenPrefs);
    };
  }, []);

  function handleAcceptAll() {
    const saved = saveConsent({
      preferences: true,
      analytics: true,
      external_media: true,
      marketing: true,
    });
    setRecord(saved);
    setPrefsOpen(false);
  }

  function handleEssentialOnly() {
    const saved = saveConsent({
      preferences: false,
      analytics: false,
      external_media: false,
      marketing: false,
    });
    setRecord(saved);
    setPrefsOpen(false);
  }

  function handleWithdraw() {
    const saved = withdrawNonEssentialConsent();
    setRecord(saved);
    setPreferences(false);
    setAnalytics(false);
    setExternalMedia(false);
    setPrefsOpen(false);
  }

  function handleSaveCustom(e: React.FormEvent) {
    e.preventDefault();
    const saved = saveConsent({
      preferences,
      analytics,
      external_media: externalMedia,
      marketing: externalMedia,
    });
    setRecord(saved);
    setPrefsOpen(false);
  }

  const hasOptionalActive =
    record.decided &&
    (record.categories.preferences ||
      record.categories.analytics ||
      record.categories.external_media);

  return (
    <>
      {/* Bottom Consent Notice (shown only until user makes an explicit choice) */}
      {!record.decided && !prefsOpen ? (
        <aside
          aria-label="Cookie and storage preferences"
          className="no-print fixed inset-x-0 bottom-0 z-[var(--z-banner)] border-t border-slate-200 bg-white/98 shadow-[var(--shadow-lg)] backdrop-blur-md [contain:layout_style]"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFFDFC] text-[#0C6460]">
                <Cookie className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 text-sm text-slate-700">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-slate-900">
                    Cookie and Storage Preferences (Ghana Act&nbsp;843)
                  </p>
                  {record.gpcDetected ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#0C6460]/30 bg-[#EFFDFC] px-2 py-0.5 text-[11px] font-semibold text-[#024526]">
                      <ShieldCheck className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                      GPC Honored
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  TSL Sustainability uses strictly necessary first-party storage for security,
                  accessibility settings, and consent receipts. Optional preferences, campaign
                  analytics, and external media remain off until you grant permission. Review our{' '}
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
                Data Protection Act, 2012 (Act 843) · Policy {record.policyVersion}
              </p>
              <h2 id={headingId} className="mt-1 text-lg font-bold">
                Cookie &amp; Storage Preferences
              </h2>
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
            {record.gpcDetected ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC] px-4 py-3 text-xs text-[#024526]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="font-bold">Browser Privacy Signal Detected (GPC / Do Not Track)</p>
                  <p className="mt-0.5 leading-relaxed text-slate-700">
                    Your browser signals opt-out of optional tracking. Non-essential categories are
                    defaulted OFF unless you explicitly enable them below.
                  </p>
                </div>
              </div>
            ) : null}

            <p className="text-sm leading-relaxed text-slate-600">
              Choose which categories of optional cookies and browser storage you permit on{' '}
              <span translate="no">tslsustainability.com</span>. Your selection is saved in a
              first-party <code className="font-mono text-xs text-slate-800">tsl_consent</code>{' '}
              cookie and can be revised or withdrawn at any time.
            </p>

            {/* Category 1: Strictly Necessary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    1. Strictly Necessary Storage
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Required for security, anti-abuse protection, authentication sessions,
                    accessibility display settings, and storing your consent receipt. Cannot be
                    disabled.
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#024526]">
                  Always Active
                </span>
              </div>
            </div>

            {/* Category 2: Preferences */}
            <label
              htmlFor={preferencesId}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#0C6460]/40"
            >
              <div>
                <span className="block text-sm font-bold text-slate-900">
                  2. Interface Preferences
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  Remembers optional interface convenience states such as dismissed notice banners
                  and preferred browsing filters across sessions.
                </span>
              </div>
              <input
                id={preferencesId}
                type="checkbox"
                checked={preferences}
                onChange={(e) => setPreferences(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#0C6460]"
              />
            </label>

            {/* Category 3: Analytics */}
            <label
              htmlFor={analyticsId}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#0C6460]/40"
            >
              <div>
                <span className="block text-sm font-bold text-slate-900">
                  3. Campaign &amp; Platform Analytics
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  Allows aggregate, non-personal measurement of TSL Academy workshop campaign
                  impressions and clicks to evaluate institutional outreach effectiveness.
                </span>
              </div>
              <input
                id={analyticsId}
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#0C6460]"
              />
            </label>

            {/* Category 4: External Media */}
            <label
              htmlFor={externalMediaId}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#0C6460]/40"
            >
              <div>
                <span className="block text-sm font-bold text-slate-900">
                  4. External Media &amp; Interactive Maps
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                  Enables optional third-party embedded media (interactive OpenStreetMap office
                  maps, summit videos) and promotional cohort offers.
                </span>
              </div>
              <input
                id={externalMediaId}
                type="checkbox"
                checked={externalMedia}
                onChange={(e) => setExternalMedia(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#0C6460]"
              />
            </label>

            {/* Verifiable Consent Receipt */}
            {record.decided && record.receiptId ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">Verifiable Act 843 Consent Receipt</p>
                <p className="font-mono text-[11px] break-all text-[#024526]">
                  Receipt ID: {record.receiptId}
                </p>
                {record.decidedAt ? (
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    Recorded: {formatDate(record.decidedAt)} · Policy {record.policyVersion}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/cookies"
                  onClick={() => setPrefsOpen(false)}
                  className="inline-flex min-h-11 items-center text-xs font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                >
                  Read Cookie Policy
                </Link>
                {hasOptionalActive ? (
                  <button
                    type="button"
                    onClick={handleWithdraw}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Withdraw Non-Essential
                  </button>
                ) : null}
              </div>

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

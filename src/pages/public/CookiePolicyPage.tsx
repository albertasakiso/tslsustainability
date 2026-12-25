import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Container,
  PageHero,
  Prose,
  Section,
} from '../../components/ui';
import {
  getConsent,
  openCookiePreferences,
  subscribeConsent,
  withdrawNonEssentialConsent,
  type ConsentRecord,
} from '../../lib/consent';
import { formatDate } from '../../lib/format';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

const STORAGE_INVENTORY = [
  {
    key: 'tsl_consent',
    mechanism: 'First-Party Cookie (SameSite=Lax; Secure)',
    category: 'Strictly Necessary',
    retention: '180 days (Max-Age=15552000)',
    purpose:
      'Stores your Act 843 cookie consent choices, policy version, Global Privacy Control flag, and verifiable Consent Receipt ID in an HTTP-safe first-party cookie.',
  },
  {
    key: 'tsl_cookie_consent_v1',
    mechanism: 'Local Storage',
    category: 'Strictly Necessary',
    retention: 'Persistent until cleared or updated',
    purpose:
      'Mirrors your chosen cookie and browser storage consent categories, receipt UUID, policy version, and anonymous audit reference required under Ghana Act 843.',
  },
  {
    key: 'sb-wkrgdrzqiwspcmsaodcm-auth-token',
    mechanism: 'Local Storage',
    category: 'Strictly Necessary',
    retention: 'Until sign-out or token expiry',
    purpose:
      'Maintains authenticated Supabase sessions exclusively for authorised TSL Sustainability staff accessing the staff administration console.',
  },
  {
    key: 'tsl_a11y_prefs_v1',
    mechanism: 'Local Storage',
    category: 'Strictly Necessary',
    retention: 'Persistent until reset',
    purpose:
      'Remembers display adjustments selected in the Accessibility Panel, including text scaling, high contrast, link underlines, text spacing, and reduced motion.',
  },
  {
    key: 'tsl_dismissed_ads',
    mechanism: 'Session Storage',
    category: 'Preferences (Opt-In / Session)',
    retention: 'Current browser tab session (purged on withdrawal)',
    purpose:
      'Prevents dismissed announcement bars or campaign cards from reappearing during the same browsing session.',
  },
  {
    key: 'track_ad_event (RPC telemetry)',
    mechanism: 'First-Party Request',
    category: 'Analytics (Opt-In)',
    retention: 'Aggregate counters only',
    purpose:
      'Records aggregate, non-personal impression and click totals on active TSL Academy workshop campaigns only after Analytics consent is granted.',
  },
  {
    key: 'Embedded Office Map / Third-Party Media',
    mechanism: 'Third-Party Embed',
    category: 'External Media (Opt-In)',
    retention: 'Subject to third-party provider',
    purpose:
      'Loads optional interactive location maps (OpenStreetMap) and embedded summit videos only when External Media consent is granted or explicitly clicked.',
  },
];

export function CookiePolicyPage() {
  const [consent, setConsent] = useState<ConsentRecord>(() => getConsent());

  useEffect(() => subscribeConsent((next) => setConsent(next)), []);

  usePageSeo({
    title: 'Cookie and Browser Storage Policy',
    description:
      'Complete inventory of first-party cookies, local storage keys, session storage, Global Privacy Control handling, and optional consent categories used by TSL Sustainability and TSL Academy.',
    path: '/cookies',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'Cookie and Browser Storage Policy',
        description:
          'First-party cookies, browser storage keys, and Act 843 consent preferences on tslsustainability.com.',
        path: '/cookies',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Cookie Policy', path: '/cookies' },
      ]),
    ],
  });

  const hasOptionalActive =
    consent.decided &&
    (consent.categories.preferences ||
      consent.categories.analytics ||
      consent.categories.external_media);

  return (
    <>
      <PageHero
        eyebrow="Transparency and Consent"
        title="Cookie and Browser Storage Policy"
        lede="A complete record of the first-party cookies, browser storage keys, and optional measurement mechanisms used on tslsustainability.com, together with direct controls to update or withdraw your preferences."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Cookie Policy' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="space-y-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            {/* Live Current Consent Status Card */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] p-5 sm:flex-row sm:items-start">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                    Your Current Selection
                  </p>
                  {consent.gpcDetected ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#0C6460]/30 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#024526]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={2} aria-hidden="true" />
                      GPC / DNT Signal Honored
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge label="Necessary: Active" tone="emerald" />
                  <Badge
                    label={`Preferences: ${consent.decided && consent.categories.preferences ? 'Enabled' : 'Disabled'}`}
                    tone={consent.decided && consent.categories.preferences ? 'teal' : 'slate'}
                  />
                  <Badge
                    label={`Analytics: ${consent.decided && consent.categories.analytics ? 'Enabled' : 'Disabled'}`}
                    tone={consent.decided && consent.categories.analytics ? 'teal' : 'slate'}
                  />
                  <Badge
                    label={`External Media: ${consent.decided && consent.categories.external_media ? 'Enabled' : 'Disabled'}`}
                    tone={consent.decided && consent.categories.external_media ? 'teal' : 'slate'}
                  />
                </div>

                {consent.decided && consent.receiptId ? (
                  <div className="pt-1 text-xs text-slate-700 space-y-0.5">
                    <p className="font-mono text-[11px] break-all text-[#024526]">
                      Consent Receipt ID: <strong>{consent.receiptId}</strong>
                    </p>
                    <p className="text-slate-600 tabular-nums">
                      Recorded {consent.decidedAt ? `on ${formatDate(consent.decidedAt)} ` : ''}(Policy{' '}
                      {consent.policyVersion})
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    No optional categories are active until you confirm your preference.
                  </p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  iconLeft={<SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  onClick={openCookiePreferences}
                >
                  Update Preferences
                </Button>
                {hasOptionalActive ? (
                  <Button
                    variant="secondary"
                    size="md"
                    iconLeft={<Trash2 className="h-4 w-4 text-rose-700" strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => setConsent(withdrawNonEssentialConsent())}
                  >
                    Withdraw Optional
                  </Button>
                ) : null}
              </div>
            </div>

            <Prose>
              <h2 id="how-we-use-storage">1. How TSL Sustainability Uses Cookies &amp; Storage</h2>
              <p>
                TSL Sustainability avoids intrusive third-party advertising trackers and cross-site
                behavioural profiling. We rely primarily on a single first-party preference cookie (
                <code>tsl_consent</code>) and first-party browser storage strictly necessary to keep
                staff authentication secure, preserve accessibility adjustments, and record
                verifiable consent receipts under the Ghana Data Protection Act, 2012 (Act 843).
              </p>
              <p>
                We automatically honor browser-level <strong>Global Privacy Control (GPC)</strong>{' '}
                and <strong>Do Not Track (DNT)</strong> signals by defaulting all non-essential
                categories (Preferences, Analytics, and External Media) off. When you save or
                withdraw a selection, a unique Consent Receipt ID, policy version, and timestamp are
                logged for compliance auditing.
              </p>

              <h2 id="storage-inventory">2. Inventory of Cookies and Storage Keys</h2>
            </Prose>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="cookie-inventory-caption"
              data-stack-mobile="true"
              className="table-wrapper"
            >
              <table>
                <caption
                  id="cookie-inventory-caption"
                  className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs font-bold tracking-wider text-slate-700 uppercase"
                >
                  Exact Cookies, Storage Keys, and Telemetry Categories Used on This Platform
                </caption>
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-600 uppercase">
                    <th scope="col" className="px-4 py-3">
                      Key / Mechanism
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Category
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Retention
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Purpose
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                  {STORAGE_INVENTORY.map((row) => (
                    <tr key={row.key} className="bg-white">
                      <th scope="row" className="px-4 py-3.5 text-left align-top">
                        <code className="block font-mono text-xs font-semibold break-words text-[#024526]">
                          {row.key}
                        </code>
                        <span className="mt-0.5 block text-[11px] font-normal text-slate-600">
                          {row.mechanism}
                        </span>
                      </th>
                      <td data-label="Category" className="px-4 py-3.5 align-top font-medium text-slate-900">
                        {row.category}
                      </td>
                      <td data-label="Retention" className="px-4 py-3.5 align-top text-slate-700">
                        {row.retention}
                      </td>
                      <td data-label="Purpose" className="px-4 py-3.5 align-top leading-relaxed text-slate-700">
                        {row.purpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Prose>
              <h2 id="managing-cookies">3. Managing or Withdrawing Browser Consent</h2>
              <p>
                You may revise or withdraw non-essential consent at any time using the Cookie
                Settings control in the site footer or the buttons above. Withdrawing non-essential
                consent immediately purges optional session caches, updates the{' '}
                <code>tsl_consent</code> cookie, and generates a new compliance receipt. To manage
                Email or SMS communication preferences separately, visit our{' '}
                <Link to="/unsubscribe">Subscription &amp; Opt-Out Centre</Link>.
              </p>
            </Prose>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-sm font-semibold text-[#0C6460]">
              <Link to="/privacy" className="hover:underline">
                Read Privacy Policy
              </Link>
              <Link to="/unsubscribe" className="hover:underline">
                Manage Email &amp; SMS Subscriptions
              </Link>
              <Link to="/contact" className="hover:underline">
                Contact Our Office
              </Link>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}

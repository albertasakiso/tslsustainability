import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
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
  type ConsentRecord,
} from '../../lib/consent';
import { formatDate } from '../../lib/format';
import { usePageSeo } from '../../lib/seo';

const STORAGE_INVENTORY = [
  {
    key: 'sb-wkrgdrzqiwspcmsaodcm-auth-token',
    mechanism: 'Local Storage',
    category: 'Strictly Necessary',
    retention: 'Until sign-out or token expiry',
    purpose:
      'Maintains authenticated Supabase sessions exclusively for authorised TSL Sustainability staff accessing the staff administration console.',
  },
  {
    key: 'tsl_cookie_consent_v1',
    mechanism: 'Local Storage',
    category: 'Strictly Necessary',
    retention: 'Persistent until cleared or updated',
    purpose:
      'Stores your chosen cookie and browser storage consent categories, policy version, and anonymous audit reference required under Act 843.',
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
    category: 'Strictly Necessary',
    retention: 'Current browser tab session',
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
    category: 'Marketing (Opt-In)',
    retention: 'Subject to third-party provider',
    purpose:
      'Loads optional interactive location maps on the Contact page only when Marketing consent is granted or the visitor explicitly clicks to load the map.',
  },
];

export function CookiePolicyPage() {
  const [consent, setConsent] = useState<ConsentRecord>(() => getConsent());

  useEffect(() => subscribeConsent((next) => setConsent(next)), []);

  usePageSeo({
    title: 'Cookie and Browser Storage Policy',
    description:
      'Complete inventory of cookies, local storage keys, session storage, and optional consent categories used by TSL Sustainability and TSL Academy.',
    path: '/cookies',
  });

  return (
    <>
      <PageHero
        eyebrow="Transparency and Consent"
        title="Cookie and Browser Storage Policy"
        lede="A complete record of the browser storage keys and optional measurement mechanisms used on tslsustainability.com, together with direct controls to update your preferences."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Cookie Policy' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="space-y-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            {/* Live Current Consent Status Card */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] p-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                  Your Current Selection
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge label="Necessary: Active" tone="emerald" />
                  <Badge
                    label={`Analytics: ${consent.decided && consent.categories.analytics ? 'Enabled' : 'Disabled'}`}
                    tone={consent.decided && consent.categories.analytics ? 'teal' : 'slate'}
                  />
                  <Badge
                    label={`Marketing: ${consent.decided && consent.categories.marketing ? 'Enabled' : 'Disabled'}`}
                    tone={consent.decided && consent.categories.marketing ? 'teal' : 'slate'}
                  />
                </div>
                {consent.updatedAt ? (
                  <p className="mt-2 text-xs text-slate-600 tabular-nums">
                    Recorded on {formatDate(consent.updatedAt)} (Policy {consent.policyVersion})
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-600">
                    No optional categories are active until you confirm your preference.
                  </p>
                )}
              </div>

              <Button
                variant="primary"
                size="md"
                iconLeft={<SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                onClick={openCookiePreferences}
              >
                Update Preferences
              </Button>
            </div>

            <Prose>
              <h2 id="how-we-use-storage">1. How TSL Sustainability Uses Browser Storage</h2>
              <p>
                TSL Sustainability avoids intrusive third-party advertising trackers and cross-site
                behavioural profiling. We rely primarily on first-party browser storage strictly
                necessary to keep staff authentication secure, preserve accessibility adjustments,
                and remember consent selections under the Ghana Data Protection Act, 2012 (Act 843).
              </p>
              <p>
                Optional campaign analytics and third-party embedded media remain disabled by
                default until you actively grant permission through the preference panel. When you
                save a choice, an anonymous consent record containing your selected categories,
                policy version, and timestamp is logged for compliance auditing.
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
                  Exact Storage Keys and Telemetry Categories Used on This Platform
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
              <h2 id="managing-cookies">3. Managing or Clearing Browser Storage</h2>
              <p>
                You may revise or withdraw consent at any time using the Cookie Settings control in
                the site footer or the button above. Most browsers also allow you to clear local
                storage and cookies directly in privacy settings; doing so will sign out any active
                administrator session and reset display preferences to defaults.
              </p>
            </Prose>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-sm font-semibold text-[#0C6460]">
              <Link to="/privacy" className="hover:underline">
                Read Privacy Policy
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

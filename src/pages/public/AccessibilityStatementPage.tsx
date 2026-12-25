import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Accessibility, CheckCircle2, Mail, Send } from 'lucide-react';
import {
  Button,
  Container,
  PageHero,
  Prose,
  PublicFormGuard,
  Section,
  submitPublicForm,
  usePublicFormGuard,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { normalizePhoneHref } from '../../lib/format';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

export function AccessibilityStatementPage() {
  const { settings, contactVisibility } = useCms();

  const pageUrlId = useId();
  const messageId = useId();
  const assistiveId = useId();
  const contactId = useId();

  const [pageUrl, setPageUrl] = useState(
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'https://tslsustainability.com/'
  );
  const [message, setMessage] = useState('');
  const [assistiveTech, setAssistiveTech] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ pageUrl?: string; message?: string }>({});
  const [submitted, setSubmitted] = useState(false);

  const formGuard = usePublicFormGuard({ active: !submitted });

  usePageSeo({
    title: 'Accessibility Statement',
    description:
      'TSL Sustainability commitment to WCAG 2.2 Level AA accessibility, built-in display settings, keyboard and screen-reader support, and barrier reporting.',
    path: '/accessibility',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'Accessibility Statement (WCAG 2.2 AA)',
        description:
          'WCAG 2.2 Level AA accessibility commitment, display settings, and barrier reporting for tslsustainability.com.',
        path: '/accessibility',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Accessibility Statement', path: '/accessibility' },
      ]),
    ],
  });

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

  async function handleFeedbackSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setGuardError(null);
    const nextErrors: { pageUrl?: string; message?: string } = {};
    if (!pageUrl.trim()) {
      nextErrors.pageUrl = 'Enter the web address of the page where you encountered the issue.';
    }
    if (message.trim().length < 5) {
      nextErrors.message = 'Describe the accessibility barrier in at least 5 characters.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstId = nextErrors.pageUrl ? pageUrlId : messageId;
      document.getElementById(firstId)?.focus();
      return;
    }

    const captchaErr = formGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitPublicForm(
        'accessibility_feedback',
        {
          page_url: pageUrl.trim(),
          message: message.trim(),
          assistive_tech: assistiveTech.trim() || null,
          contact: contact.trim() || null,
        },
        formGuard.getGuardPayload()
      );
      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void formGuard.resetChallenge(true);
        } else {
          setError(
            result.error ||
              (visibleEmail
                ? `Unable to submit feedback right now. Please email ${visibleEmail}.`
                : 'Unable to submit feedback right now. Please try again shortly or use our Contact Desk.')
          );
          if (result.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
        }
        return;
      }
      setSubmitted(true);
      setMessage('');
      setAssistiveTech('');
      setContact('');
      setGuardError(null);
      void formGuard.resetChallenge(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Digital Inclusion"
        title="Accessibility Statement"
        lede="TSL Sustainability Ltd is committed to ensuring our advisory platform, TSL Academy registration workflows, and technical documents remain accessible to all visitors, targeting WCAG 2.2 Level AA."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Accessibility Statement' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="space-y-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            <Prose>
              <h2 id="conformance-target">1. Conformance Target</h2>
              <p>
                This platform is designed and tested against the Web Content Accessibility
                Guidelines (WCAG) 2.2 Level AA. Our goal is to enable delegates, executives,
                auditors, and researchers using keyboards, screen readers, screen magnifiers, or
                mobile assistive technologies to browse content, register for workshops, and verify
                certificates independently.
              </p>

              <h2 id="measures-implemented">2. Accessibility Measures Implemented</h2>
              <p>
                Every public page provides a skip-to-content link, a single main landmark, a
                structured heading hierarchy, visible high-contrast focus indicators, minimum
                44-pixel interactive touch targets, and contrast ratios meeting or exceeding 4.5:1
                for normal text and 3:1 for large text and interface controls.
              </p>
              <p>
                Interactive modals and drawers use native HTML dialog elements with keyboard Escape
                dismissal and automatic focus return. Accordions rely on native disclosure elements,
                tabbed filters support keyboard arrow navigation, data tables stack cleanly within
                narrow viewports, and motion respects both operating-system reduced-motion
                preferences and the in-page Accessibility Settings control.
              </p>

              <h2 id="display-controls">3. Built-In Accessibility Display Controls</h2>
              <p>
                Visitors can adjust text scaling (100%, 112%, or 125%), activate High Contrast Mode,
                force link underlines, enable WCAG 1.4.12 readable text spacing, or reduce motion at
                any time using the Accessibility button pinned to the bottom-left corner of every
                page. Preferences are stored locally in your browser without requiring cookies or an
                account.
              </p>

              <h2 id="known-limitations">4. Third-Party Content and Ongoing Review</h2>
              <p>
                Certain external payment checkout pages hosted by third-party payment providers and
                embedded event videos hosted on YouTube operate under their respective providers’
                interfaces. Whenever a visitor encounters difficulty registering online, our Accra
                coordination desk provides direct assistance
                {visiblePhones.length > 0 ? (
                  <>
                    {' '}
                    by telephone on{' '}
                    {visiblePhones.map((p, idx) => (
                      <span key={p}>
                        {idx > 0 ? (idx === visiblePhones.length - 1 ? ' or ' : ', ') : ''}
                        <a href={normalizePhoneHref(p)} className="tabular-nums">
                          {p}
                        </a>
                      </span>
                    ))}
                  </>
                ) : null}
                {visibleEmail ? (
                  <>
                    {visiblePhones.length > 0 ? ' or by email at ' : ' by email at '}
                    <a href={`mailto:${visibleEmail}`}>{visibleEmail}</a>
                  </>
                ) : null}
                {visiblePhones.length === 0 && !visibleEmail ? (
                  <>
                    {' '}
                    via our <Link to="/contact">Contact Desk</Link>
                  </>
                ) : null}
                .
              </p>
            </Prose>

            {/* Interactive Accessibility Barrier Report Form -> POST /api/consent */}
            <div className="rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/60 p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0C6460] shadow-[var(--shadow-xs)]">
                  <Accessibility className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="report-barrier" className="text-lg font-bold text-slate-900">
                    Report an Accessibility Barrier
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Let our engineering team know if any page, form, document, or workshop
                    registration step is difficult to access.
                  </p>
                </div>
              </div>

              {submitted ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-sm text-[#024526]"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Accessibility report recorded.</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Thank you for notifying us. Our technical team reviews every report promptly.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleFeedbackSubmit} noValidate className="mt-5 space-y-4">
                  {error ? (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                    >
                      {error}
                    </p>
                  ) : null}

                  <div>
                    <label htmlFor={pageUrlId} className="block text-sm font-semibold text-slate-800">
                      Page URL <span className="text-rose-700">*</span>
                    </label>
                    <input
                      id={pageUrlId}
                      name="page_url"
                      type="url"
                      autoComplete="url"
                      required
                      spellCheck={false}
                      aria-invalid={fieldErrors.pageUrl ? 'true' : 'false'}
                      aria-describedby={fieldErrors.pageUrl ? `${pageUrlId}-err` : undefined}
                      value={pageUrl}
                      onChange={(e) => {
                        setPageUrl(e.target.value);
                        if (fieldErrors.pageUrl) setFieldErrors((p) => ({ ...p, pageUrl: undefined }));
                      }}
                      placeholder="https://tslsustainability.com/…"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                    {fieldErrors.pageUrl ? (
                      <p id={`${pageUrlId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                        {fieldErrors.pageUrl}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label htmlFor={messageId} className="block text-sm font-semibold text-slate-800">
                      Description of Barrier <span className="text-rose-700">*</span>
                    </label>
                    <textarea
                      id={messageId}
                      name="message"
                      autoComplete="off"
                      rows={4}
                      required
                      aria-invalid={fieldErrors.message ? 'true' : 'false'}
                      aria-describedby={fieldErrors.message ? `${messageId}-err` : undefined}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (fieldErrors.message) setFieldErrors((p) => ({ ...p, message: undefined }));
                      }}
                      placeholder="Describe what you were trying to do and what blocked access…"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                    {fieldErrors.message ? (
                      <p id={`${messageId}-err`} className="mt-1 text-xs font-medium text-rose-700">
                        {fieldErrors.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor={assistiveId} className="block text-sm font-semibold text-slate-800">
                        Browser or Assistive Technology (Optional)
                      </label>
                      <input
                        id={assistiveId}
                        name="assistive_tech"
                        type="text"
                        autoComplete="off"
                        value={assistiveTech}
                        onChange={(e) => setAssistiveTech(e.target.value)}
                        placeholder="NVDA, VoiceOver, keyboard only…"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor={contactId} className="block text-sm font-semibold text-slate-800">
                        Email or Phone for Follow-Up (Optional)
                      </label>
                      <input
                        id={contactId}
                        name="contact"
                        type="text"
                        autoComplete="email"
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="name@organization.com…"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <PublicFormGuard guard={formGuard} error={guardError} />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {visibleEmail ? (
                      <a
                        href={`mailto:${visibleEmail}?subject=Accessibility%20Feedback`}
                        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#0C6460] hover:underline"
                      >
                        <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Or email {visibleEmail}
                      </a>
                    ) : (
                      <Link
                        to="/contact"
                        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#0C6460] hover:underline"
                      >
                        <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        Visit Contact Desk
                      </Link>
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      loading={submitting}
                      loadingText="Submitting…"
                      iconLeft={<Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Submit Accessibility Report
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-sm font-semibold text-[#0C6460]">
              <Link to="/privacy" className="inline-flex min-h-11 items-center hover:underline">
                Privacy Policy
              </Link>
              <Link to="/cookies" className="inline-flex min-h-11 items-center hover:underline">
                Cookie Policy
              </Link>
              <Link to="/contact" className="inline-flex min-h-11 items-center hover:underline">
                Contact Desk
              </Link>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}

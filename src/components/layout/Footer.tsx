import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  PlayCircle,
  QrCode,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { isExternalCmsHref, safeCmsHref } from '../../lib/cmsSafety';
import { openCookiePreferences } from '../../lib/consent';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { normalizePhoneHref } from '../../lib/format';
import { normalizeGhanaPostGps } from '../../lib/ghanaPostGps';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import {
  PublicFormGuard,
  submitPublicForm,
  usePublicFormGuard,
} from '../ui';

interface SocialLinkEntry {
  key: string;
  label: string;
  href: string;
}

function extractSocialLinks(raw: unknown): SocialLinkEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const rec = raw as Record<string, unknown>;
  const map: { key: string; label: string }[] = [
    { key: 'youtube', label: 'YouTube' },
    { key: 'linkedin', label: 'LinkedIn' },
    { key: 'twitter', label: 'X' },
    { key: 'x', label: 'X' },
    { key: 'facebook', label: 'Facebook' },
    { key: 'instagram', label: 'Instagram' },
  ];

  const seen = new Set<string>();
  const out: SocialLinkEntry[] = [];
  for (const item of map) {
    const val = rec[item.key];
    if (typeof val === 'string' && /^https?:\/\//i.test(val.trim()) && !seen.has(item.label)) {
      seen.add(item.label);
      out.push({ key: item.key, label: item.label, href: val.trim() });
    }
  }
  return out;
}

export function Footer() {
  const { settings, contactVisibility, footerColumns } = useCms();
  const emailInputId = useId();
  const feedbackId = useId();
  const verifyHeadingId = useId();
  const verifyDialogRef = useRef<HTMLDialogElement>(null);
  const verifyInputRef = useRef<HTMLInputElement>(null);

  const [nlEmail, setNlEmail] = useState('');
  const [nlVerifyOpen, setNlVerifyOpen] = useState(false);
  const [nlGuardError, setNlGuardError] = useState<string | null>(null);
  const [nlSubmitting, setNlSubmitting] = useState(false);
  const [nlState, setNlState] = useState<'idle' | 'success' | 'error'>('idle');
  const [nlFeedback, setNlFeedback] = useState('');

  const nlGuard = usePublicFormGuard({ active: nlVerifyOpen });
  useModalDialog(verifyDialogRef, nlVerifyOpen, () => setNlVerifyOpen(false), {
    lightDismiss: !nlSubmitting,
    preventClose: nlSubmitting,
  });

  const socials = extractSocialLinks(settings.social_links);
  const currentYear = new Date().getFullYear();
  const publicFooterColumns = footerColumns
    .map((col) => ({
      ...col,
      links: col.links
        .map((link) => {
          const safePath = safeCmsHref(link.path, null);
          return safePath ? { ...link, path: safePath } : null;
        })
        .filter(
          (link): link is NonNullable<typeof link> =>
            Boolean(link) &&
            !link!.path.toLowerCase().startsWith('/admin') &&
            !link!.label.trim().toLowerCase().includes('admin portal')
        ),
    }))
    .filter((col) => col.links.length > 0);

  const footerGridColsClass =
    publicFooterColumns.length <= 1
      ? 'sm:grid-cols-1 max-w-sm'
      : publicFooterColumns.length === 2
        ? 'sm:grid-cols-2'
        : publicFooterColumns.length === 3
          ? 'sm:grid-cols-3'
          : 'sm:grid-cols-2 xl:grid-cols-4';

  const academyEmail =
    settings.social_links &&
    typeof settings.social_links === 'object' &&
    typeof (settings.social_links as Record<string, unknown>).academy_contact_email === 'string'
      ? String((settings.social_links as Record<string, unknown>).academy_contact_email).trim()
      : 'u.abiba@tslsustainability.com';

  const visibleAddress = contactVisibility.show_address ? settings.address?.trim() || '' : '';
  const visibleGhanaPostGps = contactVisibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(settings.ghana_post_gps)
    : '';
  const visiblePhones = Array.from(
    new Set(
      [
        contactVisibility.show_support_phone ? settings.support_phone?.trim() : '',
        contactVisibility.show_secondary_phone ? settings.secondary_phone?.trim() : '',
        contactVisibility.show_tertiary_phone ? settings.tertiary_phone?.trim() : '',
      ].filter((p): p is string => Boolean(p))
    )
  );
  const visibleEmail = contactVisibility.show_email ? settings.primary_email?.trim() || '' : '';
  const visibleAcademyEmail =
    contactVisibility.show_email &&
    academyEmail &&
    academyEmail.toLowerCase() !== visibleEmail.toLowerCase()
      ? academyEmail
      : '';
  const hasVisibleContacts = Boolean(
    visibleAddress ||
      visibleGhanaPostGps ||
      visiblePhones.length > 0 ||
      visibleEmail ||
      visibleAcademyEmail
  );

  function handleNewsletterSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = nlEmail.trim().toLowerCase();
    if (!cleaned || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleaned)) {
      setNlState('error');
      setNlFeedback('Enter a valid work email address.');
      return;
    }
    setNlState('idle');
    setNlFeedback('');
    setNlGuardError(null);
    setNlVerifyOpen(true);
    window.setTimeout(() => verifyInputRef.current?.focus(), 120);
  }

  async function handleConfirmNewsletter(e: React.FormEvent) {
    e.preventDefault();
    if (nlSubmitting) return;
    const cleaned = nlEmail.trim().toLowerCase();
    if (!cleaned || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleaned)) {
      setNlVerifyOpen(false);
      setNlState('error');
      setNlFeedback('Enter a valid work email address.');
      return;
    }

    const captchaErr = nlGuard.validateBeforeSubmit();
    if (captchaErr) {
      setNlGuardError(captchaErr);
      verifyInputRef.current?.focus();
      return;
    }

    setNlSubmitting(true);
    setNlGuardError(null);
    try {
      const result = await submitPublicForm(
        'newsletter_subscribe',
        {
          email: cleaned,
          full_name: null,
        },
        nlGuard.getGuardPayload()
      );
      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setNlGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void nlGuard.resetChallenge(true);
        } else {
          setNlGuardError(
            result.error || 'Unable to subscribe right now. Please try again shortly.'
          );
          if (result.code !== 'rate_limited') {
            void nlGuard.resetChallenge(true);
          }
        }
        return;
      }

      setNlVerifyOpen(false);
      setNlState('success');
      setNlFeedback('Subscribed to TSL Sustainability technical briefings and cohort notices.');
      setNlEmail('');
      setNlGuardError(null);
      void nlGuard.resetChallenge(false);
    } finally {
      setNlSubmitting(false);
    }
  }

  return (
    <footer
      data-theme="dark"
      className="no-print border-t border-emerald-950/30 bg-[#022c22] text-emerald-50"
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        {/* Top Newsletter & Briefing Row */}
        <div className="mb-12 rounded-2xl border border-white/12 bg-white/[0.04] p-6 sm:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-6">
              <p className="text-xs font-semibold tracking-[0.14em] text-amber-200 uppercase">
                Technical Briefings &amp; Cohort Notices
              </p>
              <h2 className="mt-1.5 font-display text-xl font-bold text-white sm:text-2xl">
                Receive Ghana IFRS&nbsp;S1 &amp; S2 Regulatory Updates
              </h2>
              <p className="mt-1.5 text-sm text-emerald-100/85">
                Occasional technical memos from <span translate="no">TSL Sustainability</span> and
                cohort schedules from <span translate="no">TSL Academy</span>.{' '}
                <Link
                  to="/newsletters"
                  className="font-semibold text-amber-200 underline underline-offset-4 transition-colors hover:text-white"
                >
                  Browse Newsletter Archive
                </Link>
              </p>
            </div>

            <form
              onSubmit={handleNewsletterSubmit}
              noValidate
              className="min-w-0 lg:col-span-6"
            >
              <label htmlFor={emailInputId} className="visually-hidden">
                Work email address for technical briefings
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id={emailInputId}
                  name="newsletter_email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  spellCheck={false}
                  aria-invalid={nlState === 'error' ? 'true' : 'false'}
                  aria-describedby={nlState === 'error' ? feedbackId : undefined}
                  value={nlEmail}
                  onChange={(e) => {
                    setNlEmail(e.target.value);
                    if (nlState === 'error') {
                      setNlState('idle');
                      setNlFeedback('');
                    }
                  }}
                  placeholder="Work email address…"
                  className="min-w-0 flex-1 rounded-xl border border-white/25 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={nlSubmitting}
                  aria-busy={nlSubmitting}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#B45309] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#92400E] disabled:opacity-60"
                >
                  {nlSubmitting ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  ) : null}
                  {nlSubmitting ? 'Subscribing…' : 'Subscribe'}
                </button>
              </div>
              <div aria-live="polite" className="mt-2 min-h-5">
                {nlState === 'success' ? (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{nlFeedback}</span>
                  </p>
                ) : null}
                {nlState === 'error' ? (
                  <p id={feedbackId} className="text-xs text-rose-200">
                    {nlFeedback}
                  </p>
                ) : null}
              </div>
            </form>
          </div>
        </div>

        {/* Main Brand, Contact & CMS Columns */}
        <div className="grid gap-10 lg:grid-cols-12">
          <div
            className={`min-w-0 ${publicFooterColumns.length > 0 ? 'lg:col-span-4' : 'lg:col-span-12 max-w-2xl'}`}
          >
            <Link to="/" className="inline-flex max-w-full items-center gap-3">
              <img
                src={settings.dark_logo_url || settings.logo_url || TSL_DEFAULT_LOGO_URL}
                alt={`${settings.org_name} logo`}
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                className="h-12 w-auto max-w-[11rem] shrink-0 rounded-lg border border-white/15 bg-white object-contain p-1"
              />
              <div className="min-w-0">
                <p
                  className="font-display text-lg font-bold tracking-tight text-white break-words [overflow-wrap:anywhere]"
                  translate="no"
                >
                  {settings.org_name}
                </p>
                {settings.tagline ? (
                  <p className="text-xs font-medium text-emerald-200 break-words [overflow-wrap:anywhere]">
                    {settings.tagline}
                  </p>
                ) : null}
              </div>
            </Link>

            <p className="mt-4 text-sm leading-relaxed text-emerald-100/85">
              ESG advisory, IFRS&nbsp;S1 &amp; S2 sustainability disclosure readiness, Scope&nbsp;1
              &amp; 2 greenhouse gas accounting, limited assurance preparation, and executive
              education through <span translate="no">TSL Academy</span> (ISSB Training Partner).
            </p>

            {hasVisibleContacts ? (
              <ul role="list" className="mt-6 space-y-3 text-sm text-emerald-100">
                {visibleAddress ? (
                  <li className="flex items-start gap-2.5">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">{visibleAddress}</span>
                  </li>
                ) : null}
                {visibleGhanaPostGps ? (
                  <li className="flex items-center gap-2.5">
                    <MapPin
                      className="h-4 w-4 shrink-0 text-amber-300"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="inline-flex flex-wrap items-center gap-2 text-xs text-emerald-200">
                      <span className="font-semibold tracking-wide uppercase">GhanaPostGPS:</span>
                      <code
                        translate="no"
                        className="rounded-md border border-amber-300/35 bg-white/10 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-amber-200 tabular-nums"
                      >
                        {visibleGhanaPostGps}
                      </code>
                    </span>
                  </li>
                ) : null}
                {visiblePhones.length > 0 ? (
                  <li className="flex items-start gap-2.5">
                    <Phone
                      className="mt-2 h-4 w-4 shrink-0 text-emerald-300"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                      {visiblePhones.map((phone) => (
                        <a
                          key={phone}
                          href={normalizePhoneHref(phone)}
                          className="inline-flex min-h-[28px] items-center py-1 transition-colors hover:text-white hover:underline"
                        >
                          {phone}
                        </a>
                      ))}
                    </div>
                  </li>
                ) : null}
                {visibleEmail || visibleAcademyEmail ? (
                  <li className="flex min-w-0 items-start gap-2.5">
                    <Mail
                      className="mt-2 h-4 w-4 shrink-0 text-emerald-300"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="flex min-w-0 flex-col items-start space-y-1">
                      {visibleEmail ? (
                        <a
                          href={`mailto:${visibleEmail}`}
                          className="inline-flex min-h-[28px] items-center py-1.5 break-all transition-colors hover:text-white hover:underline"
                        >
                          {visibleEmail}
                        </a>
                      ) : null}
                      {visibleAcademyEmail ? (
                        <a
                          href={`mailto:${visibleAcademyEmail}`}
                          className="inline-flex min-h-[28px] items-center py-1.5 text-xs text-emerald-200/90 break-all transition-colors hover:text-white hover:underline"
                        >
                          Academy Desk: {visibleAcademyEmail}
                        </a>
                      ) : null}
                    </div>
                  </li>
                ) : null}
              </ul>
            ) : null}

            {/* Configured Social Links + Verify Certificate */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {socials.map((s) => (
                <a
                  key={s.key}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                >
                  {s.key === 'youtube' ? (
                    <PlayCircle className="h-4 w-4 text-rose-300" strokeWidth={1.75} aria-hidden="true" />
                  ) : s.key === 'linkedin' ? (
                    <Share2 className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Globe className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{s.label}</span>
                </a>
              ))}
              <Link
                to="/my-pass"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-emerald-50 transition-colors hover:bg-white/20"
              >
                <QrCode className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                My Pass &amp; Receipts
              </Link>
              <Link
                to="/verify"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-[#0C6460]/60 px-3.5 py-2 text-xs font-semibold text-emerald-50 transition-colors hover:bg-[#0C6460]"
              >
                <ShieldCheck className="h-4 w-4 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
                Verify Certificate
              </Link>
            </div>
          </div>

          {/* CMS-Driven Navigation Columns (collapses cleanly when 0 columns configured) */}
          {publicFooterColumns.length > 0 ? (
            <div className={`grid min-w-0 gap-8 lg:col-span-8 ${footerGridColsClass}`}>
              {publicFooterColumns.map((col, colIdx) => (
                <div key={`${col.title}-${colIdx}`} className="min-w-0">
                  <h2 className="text-xs font-semibold tracking-[0.14em] text-emerald-300 uppercase break-words [overflow-wrap:anywhere]">
                    {col.title}
                  </h2>
                  <ul role="list" className="mt-4 space-y-2.5">
                    {col.links.map((link, linkIdx) => (
                      <li key={`${col.title}-${link.path}-${linkIdx}`} className="min-w-0">
                        {link.external || isExternalCmsHref(link.path) ? (
                          <a
                            href={link.path}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block max-w-full text-sm text-emerald-100/90 break-words [overflow-wrap:anywhere] transition-colors hover:text-white hover:underline"
                          >
                            {link.label}
                          </a>
                        ) : (
                          <Link
                            to={link.path}
                            className="inline-block max-w-full text-sm text-emerald-100/90 break-words [overflow-wrap:anywhere] transition-colors hover:text-white hover:underline"
                          >
                            {link.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Bottom Governance, Legal & Platform Credit Row */}
        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/15 pt-8 text-xs text-emerald-200/90 lg:flex-row lg:items-center">
          <p>
            © {currentYear} <span translate="no">{settings.org_name} Ltd</span>. All rights
            reserved. Ghana Data Protection Act, 2012 (Act&nbsp;843).
          </p>

          <nav
            aria-label="Legal and governance links"
            className="flex flex-wrap items-center gap-x-5 gap-y-1"
          >
            <Link
              to="/privacy"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Privacy Policy
            </Link>
            <Link
              to="/cookies"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Cookie Policy
            </Link>
            <button
              type="button"
              onClick={openCookiePreferences}
              className="inline-flex min-h-11 cursor-pointer items-center bg-transparent py-2 text-xs text-emerald-200/90 underline-offset-4 transition-colors hover:text-white hover:underline"
            >
              Cookie Settings
            </button>
            <Link
              to="/terms"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Terms of Use
            </Link>
            <Link
              to="/accessibility"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Accessibility
            </Link>
            <Link
              to="/my-pass?tab=dispute"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Refund Policy &amp; Payment Support
            </Link>
            <Link
              to="/unsubscribe"
              className="inline-flex min-h-11 items-center py-2 transition-colors hover:text-white hover:underline"
            >
              Manage Subscriptions / Opt Out
            </Link>
            <a
              href="https://www.sectorfusionenterprise.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 py-2 text-emerald-200/75 transition-colors hover:text-white"
            >
              <span>Engineered by</span>
              <span translate="no">SectorFusion Enterprise</span>
            </a>
          </nav>
        </div>
      </div>

      {/* Native <dialog> Security Verification for Footer Newsletter */}
      <dialog
        ref={verifyDialogRef}
        aria-labelledby={verifyHeadingId}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
        {...getClosedByProps(nlSubmitting ? 'none' : 'any')}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#024526] px-5 py-4 text-white">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wider text-emerald-200 uppercase">
              Technical Briefings
            </p>
            <h2 id={verifyHeadingId} className="mt-0.5 text-base font-bold text-white">
              Verify Subscription
            </h2>
          </div>
          <button
            type="button"
            disabled={nlSubmitting}
            onClick={() => setNlVerifyOpen(false)}
            aria-label="Close subscription verification dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleConfirmNewsletter(e)} noValidate className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Confirming briefings subscription for{' '}
            <strong className="font-semibold text-slate-900 break-all">{nlEmail.trim().toLowerCase()}</strong>.
          </p>

          <PublicFormGuard
            guard={nlGuard}
            compact
            error={nlGuardError}
            inputRef={verifyInputRef}
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={nlSubmitting}
              onClick={() => setNlVerifyOpen(false)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={nlSubmitting}
              aria-busy={nlSubmitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0C6460] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#024526] disabled:opacity-60"
            >
              {nlSubmitting ? (
                <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : null}
              {nlSubmitting ? 'Subscribing…' : 'Confirm Subscription'}
            </button>
          </div>
        </form>
      </dialog>
    </footer>
  );
}

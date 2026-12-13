import { useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BellOff,
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import {
  Badge,
  Button,
  Container,
  PageHero,
  PublicFormGuard,
  Section,
  usePublicFormGuard,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { usePageSeo } from '../../lib/seo';

type ChannelOption = 'email' | 'sms' | 'both';
type PreferenceAction = 'opt_out' | 'opt_in';

interface TokenState {
  loading: boolean;
  valid: boolean;
  error: string | null;
  maskedEmail: string | null;
  maskedPhone: string | null;
  emailOptIn: boolean;
  smsOptIn: boolean;
}

export function UnsubscribePage() {
  const { getSection } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const token = (searchParams.get('token') ?? '').trim();
  const heroSection = getSection('unsubscribe', 'hero');

  const identifierId = useId();

  // Signed-token state
  const [tokenState, setTokenState] = useState<TokenState>({
    loading: Boolean(token),
    valid: false,
    error: null,
    maskedEmail: null,
    maskedPhone: null,
    emailOptIn: true,
    smsOptIn: true,
  });
  const [updatingToken, setUpdatingToken] = useState<string | null>(null);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);

  // Direct self-service state (no token)
  const [identifier, setIdentifier] = useState('');
  const [channel, setChannel] = useState<ChannelOption>('both');
  const [action, setAction] = useState<PreferenceAction>('opt_out');
  const [submittingDirect, setSubmittingDirect] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [directSuccess, setDirectSuccess] = useState<string | null>(null);

  const showDirectForm = !token || (!tokenState.loading && !tokenState.valid);
  const formGuard = usePublicFormGuard({ active: showDirectForm && !directSuccess });

  usePageSeo({
    title: 'Manage Email & SMS Subscriptions',
    description:
      'One-click unsubscribe and communication preference management for TSL Sustainability and TSL Academy email briefings and SMS alerts under Ghana Act 843.',
    path: '/unsubscribe',
    noIndex: true,
  });

  useEffect(() => {
    if (!token) {
      setTokenState((prev) => ({ ...prev, loading: false, valid: false, error: null }));
      return;
    }

    let cancelled = false;
    setTokenState((prev) => ({ ...prev, loading: true, error: null }));
    setTokenMessage(null);

    void fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          masked_email?: string | null;
          masked_phone?: string | null;
          email_opt_in?: boolean;
          sms_opt_in?: boolean;
        };
        if (cancelled) return;
        if (!res.ok || body.ok === false) {
          setTokenState({
            loading: false,
            valid: false,
            error:
              body.error ||
              'This opt-out link has expired or is invalid. You can still unsubscribe directly below.',
            maskedEmail: null,
            maskedPhone: null,
            emailOptIn: true,
            smsOptIn: true,
          });
          return;
        }
        setTokenState({
          loading: false,
          valid: true,
          error: null,
          maskedEmail: body.masked_email ?? null,
          maskedPhone: body.masked_phone ?? null,
          emailOptIn: body.email_opt_in ?? true,
          smsOptIn: body.sms_opt_in ?? true,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setTokenState({
          loading: false,
          valid: false,
          error: 'Could not verify this link right now. Use the self-service opt-out form below.',
          maskedEmail: null,
          maskedPhone: null,
          emailOptIn: true,
          smsOptIn: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSignedUpdate(targetChannel: ChannelOption, targetAction: PreferenceAction) {
    if (!token || updatingToken) return;
    setUpdatingToken(`${targetChannel}:${targetAction}`);
    setTokenMessage(null);
    setTokenState((prev) => ({ ...prev, error: null }));

    try {
      const res = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          channel: targetChannel,
          action: targetAction,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        email_opt_in?: boolean;
        sms_opt_in?: boolean;
      };
      if (!res.ok || body.ok === false) {
        setTokenState((prev) => ({
          ...prev,
          error: body.error || 'Unable to update communication preferences right now.',
        }));
        return;
      }
      setTokenState((prev) => ({
        ...prev,
        emailOptIn: body.email_opt_in ?? prev.emailOptIn,
        smsOptIn: body.sms_opt_in ?? prev.smsOptIn,
      }));
      setTokenMessage(
        body.message ||
          (targetAction === 'opt_out'
            ? 'Your communication preference has been updated.'
            : 'Your subscription preference has been restored.')
      );
    } catch {
      setTokenState((prev) => ({
        ...prev,
        error: 'Network issue while updating your preference. Please retry.',
      }));
    } finally {
      setUpdatingToken(null);
    }
  }

  async function handleDirectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingDirect) return;
    setDirectError(null);
    setGuardError(null);

    const trimmed = identifier.trim();
    const isEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed);
    const isPhone = /^\+?[\d\s()-]{7,20}$/.test(trimmed);
    if (!isEmail && !isPhone) {
      setDirectError('Enter a valid email address or telephone number (for example, +233 535 065 476).');
      return;
    }

    const captchaErr = formGuard.validateBeforeSubmit();
    if (captchaErr) {
      setGuardError(captchaErr);
      return;
    }

    setSubmittingDirect(true);
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: trimmed,
          channel,
          action,
          guard: formGuard.getGuardPayload(),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok || body.ok === false) {
        if (body.code === 'captcha_failed') {
          setGuardError(body.error || 'Verification failed. Solve the new challenge and try again.');
          void formGuard.resetChallenge(true);
        } else {
          setDirectError(body.error || 'Unable to process your request right now.');
          if (body.code !== 'rate_limited') {
            void formGuard.resetChallenge(true);
          }
        }
        return;
      }

      setDirectSuccess(
        body.message ||
          'Your communication preference request has been processed immediately.'
      );
      setIdentifier('');
      setGuardError(null);
      void formGuard.resetChallenge(false);
    } catch {
      setDirectError('Network error while updating preferences. Please try again.');
    } finally {
      setSubmittingDirect(false);
    }
  }

  return (
    <>
      <PageHero
        eyebrow={heroSection?.eyebrow || 'Communication Preferences · Ghana Act 843'}
        title={heroSection?.title || 'Manage Email & SMS Subscriptions'}
        lede={
          heroSection?.subtitle ||
          'Unsubscribe from TSL Sustainability technical briefings, workshop announcements, or SMS alerts with one click — no account or password required.'
        }
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Subscriptions & Opt-Out' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            {/* Signed Token One-Click Mode */}
            {token && tokenState.loading ? (
              <div className="flex flex-col items-center justify-center py-10 text-center" role="status">
                <Loader2
                  className="h-7 w-7 text-[#0C6460] motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  Verifying your secure subscription link…
                </p>
              </div>
            ) : null}

            {token && !tokenState.loading && tokenState.valid ? (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                      Verified Recipient Record
                    </p>
                    <Badge label="One-Click Ready" tone="emerald" />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-800">
                    {tokenState.maskedEmail ? (
                      <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[#024526]">
                        <Mail className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        {tokenState.maskedEmail}
                      </span>
                    ) : null}
                    {tokenState.maskedPhone ? (
                      <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[#024526]">
                        <MessageSquare className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        {tokenState.maskedPhone}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge
                      label={`Email Updates: ${tokenState.emailOptIn ? 'Subscribed' : 'Unsubscribed'}`}
                      tone={tokenState.emailOptIn ? 'teal' : 'slate'}
                    />
                    <Badge
                      label={`SMS Alerts: ${tokenState.smsOptIn ? 'Subscribed' : 'Unsubscribed'}`}
                      tone={tokenState.smsOptIn ? 'teal' : 'slate'}
                    />
                  </div>
                </div>

                {tokenMessage ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-[#024526]"
                  >
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <p className="font-medium">{tokenMessage}</p>
                  </div>
                ) : null}

                {tokenState.error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" strokeWidth={1.75} aria-hidden="true" />
                    <p>{tokenState.error}</p>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Button
                    variant={tokenState.emailOptIn ? 'secondary' : 'primary'}
                    size="md"
                    loading={updatingToken === `email:${tokenState.emailOptIn ? 'opt_out' : 'opt_in'}`}
                    loadingText="Updating…"
                    disabled={Boolean(updatingToken)}
                    onClick={() =>
                      void handleSignedUpdate('email', tokenState.emailOptIn ? 'opt_out' : 'opt_in')
                    }
                    iconLeft={<Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {tokenState.emailOptIn ? 'Unsubscribe from Emails' : 'Re-Subscribe to Emails'}
                  </Button>

                  <Button
                    variant={tokenState.smsOptIn ? 'secondary' : 'primary'}
                    size="md"
                    loading={updatingToken === `sms:${tokenState.smsOptIn ? 'opt_out' : 'opt_in'}`}
                    loadingText="Updating…"
                    disabled={Boolean(updatingToken)}
                    onClick={() =>
                      void handleSignedUpdate('sms', tokenState.smsOptIn ? 'opt_out' : 'opt_in')
                    }
                    iconLeft={<MessageSquare className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {tokenState.smsOptIn ? 'Unsubscribe from SMS' : 'Re-Subscribe to SMS'}
                  </Button>
                </div>

                {(tokenState.emailOptIn || tokenState.smsOptIn) ? (
                  <div className="border-t border-slate-200 pt-4">
                    <Button
                      variant="primary"
                      size="lg"
                      className="w-full"
                      loading={updatingToken === 'both:opt_out'}
                      loadingText="Unsubscribing…"
                      disabled={Boolean(updatingToken)}
                      onClick={() => void handleSignedUpdate('both', 'opt_out')}
                      iconLeft={<BellOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Unsubscribe from All (Email &amp; SMS)
                    </Button>
                  </div>
                ) : null}

                <p className="text-xs leading-relaxed text-slate-600">
                  Need to update a different email address or mobile number?{' '}
                  <button
                    type="button"
                    onClick={() => setSearchParams({}, { replace: true })}
                    className="font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
                  >
                    Use the self-service form instead
                  </button>
                  .
                </p>
              </div>
            ) : null}

            {/* Direct Self-Service Opt-Out Form (SMS / Footer / Expired Token Fallback) */}
            {showDirectForm ? (
              <div className="space-y-5">
                {token && tokenState.error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                    <p>{tokenState.error}</p>
                  </div>
                ) : null}

                {directSuccess ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center"
                  >
                    <CheckCircle2
                      className="mx-auto h-10 w-10 text-[#024526]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="mt-3 text-lg font-bold text-[#024526]">
                      Preference Request Processed
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-700">
                      {directSuccess}
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                      <Button variant="secondary" onClick={() => setDirectSuccess(null)}>
                        Update Another Contact
                      </Button>
                      <Link
                        to="/"
                        className="inline-flex min-h-11 items-center rounded-xl bg-[#0C6460] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
                      >
                        Return to Homepage
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleDirectSubmit(e)} noValidate className="space-y-5">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFFDFC] text-[#0C6460]">
                        <ShieldCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          Self-Service Email &amp; SMS Opt-Out
                        </h2>
                        <p className="mt-1 text-sm text-slate-600">
                          Enter the email address or mobile number where you received our message.
                          Requests take effect immediately for all marketing emails and SMS alerts.
                        </p>
                      </div>
                    </div>

                    {directError ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" strokeWidth={1.75} aria-hidden="true" />
                        <p>{directError}</p>
                      </div>
                    ) : null}

                    <div>
                      <label
                        htmlFor={identifierId}
                        className="block text-sm font-semibold text-slate-900"
                      >
                        Email Address or Mobile Number <span className="text-rose-700">*</span>
                      </label>
                      <input
                        id={identifierId}
                        name="identifier"
                        type="text"
                        required
                        autoComplete="email"
                        spellCheck={false}
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          if (directError) setDirectError(null);
                        }}
                        placeholder="name@organization.com or +233 535 065 476…"
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                    </div>

                    <fieldset>
                      <legend className="text-sm font-semibold text-slate-900">
                        Communication Channel
                      </legend>
                      <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                        {(
                          [
                            { value: 'both', label: 'Both Email & SMS' },
                            { value: 'email', label: 'Email Only' },
                            { value: 'sms', label: 'SMS Only' },
                          ] as const
                        ).map((opt) => (
                          <label
                            key={opt.value}
                            className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                              channel === opt.value
                                ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="channel"
                              value={opt.value}
                              checked={channel === opt.value}
                              onChange={() => setChannel(opt.value)}
                              className="h-4 w-4 accent-[#0C6460]"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <fieldset>
                      <legend className="text-sm font-semibold text-slate-900">Action</legend>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {(
                          [
                            { value: 'opt_out', label: 'Unsubscribe (Opt Out)' },
                            { value: 'opt_in', label: 'Re-Subscribe (Opt In)' },
                          ] as const
                        ).map((opt) => (
                          <label
                            key={opt.value}
                            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                              action === opt.value
                                ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="action"
                              value={opt.value}
                              checked={action === opt.value}
                              onChange={() => setAction(opt.value)}
                              className="h-4 w-4 accent-[#0C6460]"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <PublicFormGuard guard={formGuard} error={guardError} />

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                      <p className="text-xs text-slate-600">
                        Transactional receipts for verified workshop payments are unaffected.
                      </p>
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={submittingDirect}
                        loadingText="Updating…"
                        iconLeft={<BellOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        {action === 'opt_out' ? 'Confirm Unsubscribe' : 'Confirm Re-Subscribe'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-sm font-semibold text-[#0C6460]">
              <Link to="/privacy" className="inline-flex min-h-11 items-center hover:underline">
                Privacy Policy
              </Link>
              <Link to="/cookies" className="inline-flex min-h-11 items-center hover:underline">
                Cookie Preferences
              </Link>
              <Link to="/contact" className="inline-flex min-h-11 items-center hover:underline">
                Contact Accra Office
              </Link>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Clock,
  GraduationCap,
  MapPin,
  QrCode,
} from 'lucide-react';
import {
  Badge,
  ButtonLink,
  Card,
  PageHero,
  Section,
  type BadgeTone,
} from '../../components/ui';
import { formatDate, formatDateRange, formatDeliveryMode } from '../../lib/format';
import { isValidShortCode } from '../../lib/qrLinks';
import { usePageSeo } from '../../lib/seo';

interface QrTargetInfo {
  id?: string;
  slug?: string | null;
  title?: string | null;
  subtitle?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_deadline?: string | null;
  location_name?: string | null;
  delivery_mode?: string | null;
  category?: string | null;
  status?: string | null;
  is_sold_out?: boolean;
}

interface AlternativeEvent {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  location_name?: string | null;
  delivery_mode?: string | null;
  category?: string | null;
}

interface AlternativeProgram {
  id: string;
  slug: string;
  title: string;
  category?: string | null;
  duration_label?: string | null;
  cpd_credits?: string | null;
  summary?: string | null;
}

type QrResolveState =
  | 'active'
  | 'expired'
  | 'revoked'
  | 'closed'
  | 'unpublished'
  | 'not_found'
  | 'error';

interface QrResolveResponse {
  ok?: boolean;
  state?: QrResolveState;
  reason?: string;
  error?: string;
  short_code?: string;
  short_url?: string;
  target_type?: 'event' | 'academy_program';
  redirect_path?: string;
  effective_expires_at?: string | null;
  label?: string | null;
  target?: QrTargetInfo | null;
  upcoming_events?: AlternativeEvent[];
  featured_programs?: AlternativeProgram[];
}

function getStateMeta(state: QrResolveState): {
  badgeLabel: string;
  badgeTone: BadgeTone;
  heading: string;
  fallbackReason: string;
} {
  switch (state) {
    case 'expired':
      return {
        badgeLabel: 'QR Link Expired',
        badgeTone: 'amber',
        heading: 'This Registration QR Link Has Expired',
        fallbackReason:
          'The registration window for this printed QR link has closed. Explore upcoming TSL Sustainability sessions and TSL Academy programmes below.',
      };
    case 'closed':
      return {
        badgeLabel: 'Registration Window Closed',
        badgeTone: 'amber',
        heading: 'Registration Window Closed',
        fallbackReason:
          'This convening has concluded or closed registration. Browse upcoming cohorts and executive workshops below.',
      };
    case 'revoked':
      return {
        badgeLabel: 'Link Deactivated',
        badgeTone: 'slate',
        heading: 'This Registration Link Is No Longer Active',
        fallbackReason:
          'This registration QR code was deactivated by TSL Sustainability. Use our active schedule below to register for an open cohort.',
      };
    case 'unpublished':
      return {
        badgeLabel: 'Programme Unavailable',
        badgeTone: 'slate',
        heading: 'Programme Enrolment Currently Unavailable',
        fallbackReason:
          'This TSL Academy programme is not currently open for public enrolment. Explore active programmes or request a corporate cohort notice below.',
      };
    case 'not_found':
      return {
        badgeLabel: 'Link Not Found',
        badgeTone: 'rose',
        heading: 'Registration QR Link Not Found',
        fallbackReason:
          'We could not match this QR code to an active event or TSL Academy programme. Browse our current events and training schedule below.',
      };
    default:
      return {
        badgeLabel: 'Unable to Open Link',
        badgeTone: 'amber',
        heading: 'We Could Not Open This Registration Link Right Now',
        fallbackReason:
          'Please try scanning again shortly, or browse our upcoming workshops and TSL Academy programmes directly below.',
      };
  }
}

export function QrLinkLandingPage() {
  const { code: rawCodeParam } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const redirectedRef = useRef(false);

  const cleanCode = (rawCodeParam || '').trim().toUpperCase();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<QrResolveResponse | null>(null);

  usePageSeo({
    title:
      result?.state && result.state !== 'active'
        ? `${getStateMeta(result.state).badgeLabel} | TSL Sustainability`
        : 'Opening TSL Registration…',
    description:
      'Direct registration and enrolment link for TSL Sustainability and TSL Academy workshops, summits, and executive programmes.',
    path: cleanCode ? `/q/${encodeURIComponent(cleanCode)}` : '/q',
    noIndex: true,
  });

  useEffect(() => {
    redirectedRef.current = false;

    if (!cleanCode || !isValidShortCode(cleanCode)) {
      setResult({
        ok: false,
        state: 'not_found',
        short_code: cleanCode,
        reason: 'This registration QR code format is not recognized.',
      });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setResult(null);

    async function resolveQrLink() {
      try {
        const res = await fetch(
          `/api/qr-links?action=resolve&code=${encodeURIComponent(cleanCode)}`,
          {
            method: 'GET',
            cache: 'no-store',
          }
        );
        const json = (await res.json().catch(() => null)) as QrResolveResponse | null;
        if (cancelled) return;

        if (!json) {
          setResult({
            ok: false,
            state: res.status === 404 ? 'not_found' : 'error',
            short_code: cleanCode,
          });
          return;
        }

        if (json.state === 'active' && json.redirect_path) {
          setResult(json);
          if (!redirectedRef.current) {
            redirectedRef.current = true;
            navigate(json.redirect_path, { replace: true });
          }
          return;
        }

        setResult({
          ...json,
          state: json.state || (res.status === 404 ? 'not_found' : 'error'),
        });
      } catch {
        if (!cancelled) {
          setResult({
            ok: false,
            state: 'error',
            short_code: cleanCode,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void resolveQrLink();
    return () => {
      cancelled = true;
    };
  }, [cleanCode, navigate]);

  const upcomingEvents = result?.upcoming_events ?? [];
  const featuredPrograms = result?.featured_programs ?? [];

  if (loading || (result?.state === 'active' && result.redirect_path)) {
    return (
      <Section tone="plain" padding="lg" container="default" containerClassName="max-w-xl">
        <Card tone="plain" padding="lg" className="text-center">
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center py-6"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC] text-[#0C6460]">
              <QrCode className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-5 h-7 w-7 rounded-full border-2 border-[#0C6460] border-t-transparent motion-safe:animate-spin" />
            <h1 className="mt-4 font-display text-xl font-bold text-[#024526]">
              Opening TSL Sustainability registration…
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {result?.target?.title
                ? `Directing you to ${result.target.title}.`
                : 'Checking link status and preparing your registration page.'}
            </p>
            {result?.state === 'active' && result.redirect_path ? (
              <div className="mt-6">
                <ButtonLink
                  to={result.redirect_path}
                  variant="primary"
                  size="md"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Continue to Registration
                </ButtonLink>
              </div>
            ) : null}
          </div>
        </Card>
      </Section>
    );
  }

  const resolvedState: QrResolveState = result?.state ?? 'not_found';
  const meta = getStateMeta(resolvedState);
  const reasonText = result?.reason || result?.error || meta.fallbackReason;
  const targetTitle = result?.target?.title?.trim() || null;
  const expiryFormatted = result?.effective_expires_at
    ? formatDate(result.effective_expires_at)
    : null;

  return (
    <>
      <PageHero
        compact
        eyebrow="TSL Sustainability & TSL Academy"
        title={meta.heading}
        lede={reasonText}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Registration Link' }]}
      />

      <Section tone="plain" padding="md" container="default" containerClassName="max-w-5xl">
        {/* Primary Institutional Status Card */}
        <Card tone="plain" padding="lg">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge label={meta.badgeLabel} tone={meta.badgeTone} size="md" />
                {cleanCode ? (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
                    Code: {cleanCode}
                  </span>
                ) : null}
              </div>

              {targetTitle ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                  <p className="text-[11px] font-bold tracking-[0.12em] text-[#0C6460] uppercase">
                    {result?.target_type === 'academy_program'
                      ? 'Scanned TSL Academy Programme'
                      : 'Scanned Event / Convening'}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">{targetTitle}</h2>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 tabular-nums">
                    {result?.target?.start_date ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {formatDateRange(
                            result.target.start_date,
                            result.target.end_date || result.target.start_date
                          )}
                        </span>
                      </span>
                    ) : null}
                    {result?.target?.location_name ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        <span>{result.target.location_name}</span>
                      </span>
                    ) : null}
                    {expiryFormatted ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
                        <Clock className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.75} aria-hidden="true" />
                        <span>Closed / Expired {expiryFormatted}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p>{reasonText}</p>
              </div>
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
            <ButtonLink
              to="/events"
              variant="primary"
              size="md"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              View Upcoming Events
            </ButtonLink>
            <ButtonLink
              to="/academy"
              variant="secondary"
              size="md"
              iconLeft={<GraduationCap className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
            >
              Explore TSL Academy
            </ButtonLink>
            <ButtonLink to="/contact?tab=academy" variant="ghost" size="md">
              Request Next Cohort Notice
            </ButtonLink>
          </div>
        </Card>

        {/* Warm Alternatives: Upcoming Open Events */}
        {upcomingEvents.length > 0 ? (
          <div className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                  Currently Open For Registration
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#024526] sm:text-2xl">
                  Upcoming Events &amp; Executive Workshops
                </h2>
              </div>
              <ButtonLink to="/events" variant="ghost" size="sm">
                View All Events
              </ButtonLink>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-3">
              {upcomingEvents.map((ev) => (
                <Card
                  key={ev.id}
                  hoverable
                  padding="md"
                  footer={
                    <ButtonLink
                      to={`/events/${encodeURIComponent(ev.slug)}`}
                      variant="primary"
                      size="sm"
                      className="w-full justify-center"
                      iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      View Event &amp; Register
                    </ButtonLink>
                  }
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ev.delivery_mode ? (
                      <Badge label={formatDeliveryMode(ev.delivery_mode)} tone="teal" />
                    ) : null}
                    {ev.category ? <Badge label={ev.category} tone="slate" /> : null}
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-slate-900">{ev.title}</h3>
                  <div className="mt-2.5 space-y-1 text-xs text-slate-600 tabular-nums">
                    {ev.start_date ? (
                      <p className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {formatDateRange(ev.start_date, ev.end_date || ev.start_date)}
                        </span>
                      </p>
                    ) : null}
                    {ev.location_name ? (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{ev.location_name}</span>
                      </p>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ) : null}

        {/* Warm Alternatives: Featured TSL Academy Programmes */}
        {featuredPrograms.length > 0 ? (
          <div className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                  Executive Capacity Building
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#024526] sm:text-2xl">
                  TSL Academy Programmes
                </h2>
              </div>
              <ButtonLink to="/academy" variant="ghost" size="sm">
                View Full Catalogue
              </ButtonLink>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-3">
              {featuredPrograms.map((prog) => (
                <Card
                  key={prog.id}
                  hoverable
                  padding="md"
                  footer={
                    <ButtonLink
                      to={`/academy/${encodeURIComponent(prog.slug)}`}
                      variant="secondary"
                      size="sm"
                      className="w-full justify-center"
                      iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Explore Programme
                    </ButtonLink>
                  }
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {prog.category ? <Badge label={prog.category} tone="emerald" /> : null}
                    {prog.cpd_credits ? <Badge label={prog.cpd_credits} tone="amber" /> : null}
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-slate-900">{prog.title}</h3>
                  {prog.duration_label ? (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#0C6460]">
                      <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>{prog.duration_label}</span>
                    </p>
                  ) : null}
                  {prog.summary ? (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {prog.summary}
                    </p>
                  ) : null}
                </Card>
              ))}
            </div>
          </div>
        ) : null}
      </Section>
    </>
  );
}
